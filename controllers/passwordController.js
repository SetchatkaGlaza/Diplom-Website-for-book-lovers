const { User, PasswordReset, LoginAttempt } = require('../models');
const { Op, fn, col, where: sequelizeWhere } = require('sequelize');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { validatePassword, validateEmail } = require('../utils/validators');
const emailService = require('../config/email');

const SALT_ROUNDS = 10;
const RESET_TTL_MS = 60 * 60 * 1000; // 1 час

function createSessionUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    avatar_public_id: user.avatar_public_id || null
  };
}

function persistRecoverySession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        return reject(error);
      }
      req.session.user = createSessionUser(user);
      resolve();
    });
  });
}

function normalizeEmail(email = '') {
  return String(email || '').trim().toLowerCase();
}

function renderForgotForm(res, data = {}) {
  return res.render('auth/forgot-password', {
    title: 'Восстановление пароля',
    email: data.email || '',
    errors: data.errors || [],
    sent: Boolean(data.sent),
    layout: 'layouts/main'
  });
}

async function clearPasswordRecoveryLoginState(req, user) {
  await LoginAttempt.destroy({
    where: {
      [Op.or]: [
        { email: normalizeEmail(user.email) },
        { email: user.email },
        { user_id: user.id }
      ]
    }
  });
  req.session.showCaptcha = false;
  delete req.session.captcha;
  delete req.session.captchaExpires;
}

async function findUserByEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return User.findOne({
    where: sequelizeWhere(fn('LOWER', col('email')), normalized)
  });
}

exports.getForgotPassword = (req, res) => {
  if (req.session.user) {
    return res.redirect('/');
  }
  renderForgotForm(res);
};

exports.postForgotPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email || req.body.identifier || '');
    const captcha = String(req.body.captcha || '').trim().toLowerCase();
    const errors = [];

    const emailCheck = validateEmail(email);
    if (emailCheck.error) {
      errors.push({ msg: emailCheck.error });
    }

    if (!req.session.captcha || !req.session.captchaExpires || req.session.captchaExpires < Date.now()) {
      errors.push({ msg: 'Срок действия проверочного кода истёк. Обновите код и попробуйте снова.' });
    } else if (captcha !== req.session.captcha) {
      errors.push({ msg: 'Неверный код с картинки' });
    }

    if (errors.length > 0) {
      return renderForgotForm(res, { email, errors });
    }

    delete req.session.captcha;
    delete req.session.captchaExpires;

    const user = await findUserByEmail(email);

    // Не раскрываем, существует ли аккаунт: всегда показываем одинаковое сообщение.
    if (user && !user.isBlocked) {
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + RESET_TTL_MS);

      // Инвалидируем предыдущие активные токены этого пользователя.
      await PasswordReset.update(
        { used: true },
        { where: { user_id: user.id, used: false } }
      );

      await PasswordReset.create({
        user_id: user.id,
        token,
        expires_at: expiresAt,
        used: false
      });

      const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
      const resetLink = `${appUrl}/auth/reset-password/${token}`;

      const result = await emailService.sendPasswordResetEmail(user.email, user.name, resetLink);
      if (!result || !result.success) {
        // В dev без SMTP письмо не уйдёт — логируем ссылку, чтобы можно было протестировать.
        if (process.env.NODE_ENV !== 'production') {
          console.log(`[DEV] Ссылка сброса пароля для ${user.email}: ${resetLink}`);
        } else {
          console.error(`Не удалось отправить письмо сброса пароля на ${user.email}`);
        }
      }
    }

    return renderForgotForm(res, {
      email: '',
      sent: true
    });
  } catch (error) {
    console.error('Ошибка при запросе восстановления пароля:', error);
    req.flash('error', 'Произошла ошибка. Попробуйте позже.');
    return res.redirect('/auth/forgot-password');
  }
};

exports.getResetPassword = async (req, res) => {
  try {
    const { token } = req.params;

    const resetRequest = await PasswordReset.findOne({
      where: {
        token,
        used: false,
        expires_at: { [Op.gt]: new Date() }
      },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'email']
        }
      ]
    });

    if (!resetRequest) {
      req.flash('error', 'Ссылка для сброса пароля недействительна или истекла');
      return res.redirect('/auth/login');
    }

    res.render('auth/reset-password', {
      title: 'Новый пароль',
      token,
      errors: [],
      layout: 'layouts/main'
    });
  } catch (error) {
    console.error('Ошибка при загрузке формы сброса:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/auth/login');
  }
};

exports.postResetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password, password_confirm } = req.body;

    const errors = [];

    const passwordError = validatePassword(password).error;
    if (passwordError) {
      errors.push({ msg: passwordError });
    }

    if (password !== password_confirm) {
      errors.push({ msg: 'Пароли не совпадают' });
    }

    if (errors.length > 0) {
      return res.render('auth/reset-password', {
        title: 'Новый пароль',
        token,
        errors,
        layout: 'layouts/main'
      });
    }

    const resetRequest = await PasswordReset.findOne({
      where: {
        token,
        used: false,
        expires_at: { [Op.gt]: new Date() }
      }
    });

    if (!resetRequest) {
      req.flash('error', 'Ссылка для сброса пароля недействительна или истекла');
      return res.redirect('/auth/login');
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    const user = await User.findByPk(resetRequest.user_id);

    if (!user) {
      req.flash('error', 'Пользователь не найден');
      return res.redirect('/auth/login');
    }

    if (user.isBlocked) {
      req.flash('error', 'Аккаунт заблокирован. Обратитесь к администратору.');
      return res.redirect('/auth/login');
    }

    await user.update({ password_hash: hashedPassword });
    await user.reload();

    const passwordSaved = await bcrypt.compare(password, String(user.password_hash || '').trim());

    if (!passwordSaved) {
      req.flash('error', 'Не удалось сохранить новый пароль. Попробуйте ещё раз.');
      return res.redirect(`/auth/reset-password/${token}`);
    }

    await resetRequest.update({ used: true });
    await clearPasswordRecoveryLoginState(req, user);
    // Токен из письма доказывает владение почтой — автологин здесь допустим.
    await persistRecoverySession(req, user);

    req.flash('success', 'Пароль успешно изменён. Вы уже вошли в аккаунт.');
    res.redirect('/');
  } catch (error) {
    console.error('Ошибка при сбросе пароля:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/auth/login');
  }
};
