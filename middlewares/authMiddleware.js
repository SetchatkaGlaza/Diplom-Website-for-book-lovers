const { User } = require('../models');

/**
 * Проверяет, не заблокирован ли пользователь из сессии (свежие данные из БД).
 * Если заблокирован — уничтожает сессию и отправляет на вход.
 */
async function checkNotBlocked(req, res, next) {
  if (!req.session.user) return next();
  try {
    const fresh = await User.findByPk(req.session.user.id, {
      attributes: ['id', 'isBlocked', 'blocked_until']
    });
    if (!fresh) {
      req.session.destroy(() => res.redirect('/auth/login'));
      return;
    }
    if (fresh.isBlocked) {
      if (fresh.blocked_until && fresh.blocked_until <= new Date()) {
        await fresh.update({ isBlocked: false, blocked_until: null });
        return next();
      }
      req.session.destroy(() => {
        // ВАЖНО: после destroy() req.session === undefined, req.flash() здесь уронит процесс.
        // Сообщение о блокировке передаём через query-параметр.
        res.redirect('/auth/login?blocked=1');
      });
      return;
    }
    return next();
  } catch (error) {
    console.error('Ошибка проверки блокировки:', error);
    return next();
  }
}

/**
 * Проверяет, авторизован ли пользователь
 */
exports.requireAuth = (req, res, next) => {
  if (req.session.user) {
    return checkNotBlocked(req, res, next);
  }
  req.flash('error', 'Пожалуйста, войдите в систему');
  res.redirect('/auth/login');
};

/**
 * Проверяет, является ли пользователь гостем (не авторизован)
 */
exports.requireGuest = (req, res, next) => {
  if (!req.session.user) {
    return next();
  }
  res.redirect('/');
};

/**
 * Проверяет, является ли пользователь администратором
 */
exports.requireAdmin = (req, res, next) => {
  if (req.session.user && (req.session.user.role === 'admin' || req.session.user.role === 'moderator')) {
    return checkNotBlocked(req, res, next);
  }
  req.flash('error', 'Доступ запрещён. Требуются права администратора');
  res.redirect('/');
};

/**
 * Проверяет, является ли пользователь супер-администратором (только admin)
 */
exports.requireSuperAdmin = (req, res, next) => {
  if (req.session.user && req.session.user.role === 'admin') {
    return checkNotBlocked(req, res, next);
  }
  req.flash('error', 'Доступ запрещён. Требуются права супер-администратора');
  res.redirect('/admin');
};

exports.checkNotBlocked = checkNotBlocked;
