const {
  User, Book, Review, UserBook, Genre, ReviewLike, EmailChangeRequest,
  ForumTopic, ForumPost, ForumPostLike, ForumSubscription, ForumPostModeration,
  BookDiscussion, BookDiscussionLike, Club, ClubMember, ClubPost,
  DirectMessage, UserBlock, UserReport, SupportTicket, Notification, PasswordReset, LoginAttempt
} = require('../models');
const { Op } = require('sequelize');
const bcrypt = require('bcrypt');
const sharp = require('sharp');
const uploadService = require('../services/uploadService');
const { validatePersonName, validatePassword, validatePlainText, validateEmail } = require('../utils/validators');
const { getAvatarUrl, getCoverUrl } = require('../utils/imageUrls');
const achievementsService = require('../services/achievementsService');

const SALT_ROUNDS = 10;
const AVATAR_MIN_SIZE = 200;

// DATEONLY на pg-драйвере приходит как Date — приводим к строке 'YYYY-MM-DD'
const toDateOnly = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  return value.toISOString().slice(0, 10);
};

exports.getProfile = async (req, res) => {
  try {
    const userId = req.session.user.id;

    const user = await User.findByPk(userId, {
      attributes: { exclude: ['password_hash'] }
    });

    const [booksRead, booksWantToRead, booksReading, booksDropped, reviewsCount] = await Promise.all([
      UserBook.count({ where: { user_id: userId, status: 'read' } }),
      UserBook.count({ where: { user_id: userId, status: 'want_to_read' } }),
      UserBook.count({ where: { user_id: userId, status: 'reading' } }),
      UserBook.count({ where: { user_id: userId, status: 'dropped' } }),
      Review.count({ where: { user_id: userId, is_moderated: true } })
    ]);

    const stats = { booksRead, booksWantToRead, booksReading, booksDropped, reviewsCount };

    // Книжный год: сколько книг прочитано в каждом месяце текущего года
    const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
    const finishedEntries = await UserBook.findAll({
      where: {
        user_id: userId,
        status: 'read',
        finished_at: { [Op.ne]: null, [Op.gte]: yearStart.toISOString().slice(0, 10) }
      },
      attributes: ['finished_at']
    });

    const MONTH_NAMES = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
    const yearChart = MONTH_NAMES.map((label) => ({ label, count: 0 }));
    for (const entry of finishedEntries) {
      const finishedStr = toDateOnly(entry.finished_at);
      const month = new Date(`${finishedStr}T00:00:00Z`).getUTCMonth();
      if (yearChart[month]) yearChart[month].count += 1;
    }
    const booksThisYear = yearChart.reduce((sum, m) => sum + m.count, 0);

    // Стрик: сколько дней подряд (включая сегодня или вчера) была активность
    const activityDates = new Set(
      (await UserBook.findAll({
        where: { user_id: userId },
        attributes: ['updatedAt', 'finished_at']
      })).flatMap((entry) => {
        const dates = [entry.updatedAt.toISOString().slice(0, 10)];
        const finished = toDateOnly(entry.finished_at);
        if (finished) dates.push(finished);
        return dates;
      })
    );
    (await Review.findAll({
      where: { user_id: userId },
      attributes: ['updatedAt']
    })).forEach((r) => activityDates.add(r.updatedAt.toISOString().slice(0, 10)));

    let streak = 0;
    const dayCursor = new Date();
    // Допускаем начало стрика с вчера (сегодня могло ещё не быть активности)
    if (!activityDates.has(dayCursor.toISOString().slice(0, 10))) {
      dayCursor.setUTCDate(dayCursor.getUTCDate() - 1);
    }
    while (activityDates.has(dayCursor.toISOString().slice(0, 10))) {
      streak += 1;
      dayCursor.setUTCDate(dayCursor.getUTCDate() - 1);
    }

    // Любимые жанры: топ-3 по числу книг на полке
    const favoriteGenres = (await UserBook.findAll({
      where: { user_id: userId },
      include: [{ model: Book, as: 'book', include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }] }],
      attributes: ['book_id']
    })).reduce((acc, entry) => {
      if (entry.book && entry.book.genre) {
        const { id, name } = entry.book.genre;
        acc[id] = acc[id] || { name, count: 0 };
        acc[id].count += 1;
      }
      return acc;
    }, {});

    const topGenres = Object.values(favoriteGenres)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const recentReviews = await Review.findAll({
      where: { user_id: userId },
      include: [{ model: Book, as: 'book', attributes: ['id', 'title', 'author', 'cover_image', 'cover_public_id'] }],
      order: [['createdAt', 'DESC']],
      limit: 3
    });

    const recentBooks = await UserBook.findAll({
      where: { user_id: userId },
      include: [{
        model: Book,
        as: 'book',
        include: [{ model: Genre, as: 'genre' }]
      }],
      order: [['updatedAt', 'DESC']],
      limit: 6
    });

    const recentReviewsWithUrls = recentReviews.map((review) => ({
      ...review.toJSON(),
      book: {
        ...review.book.toJSON(),
        coverUrl: getCoverUrl(review.book.cover_image, review.book.cover_public_id)
      }
    }));

    const recentBooksWithUrls = recentBooks.map((item) => ({
      ...item.toJSON(),
      book: {
        ...item.book.toJSON(),
        coverUrl: getCoverUrl(item.book.cover_image, item.book.cover_public_id)
      }
    }));

    // Добавляем корректный URL аватарки в объект user
    const userWithAvatarUrl = {
      ...user.toJSON(),
      avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
    };

    // Витрина достижений (Фаза E)
    const achievements = await achievementsService.computeForUser(userId);
    const achievementSummary = achievementsService.summarize(achievements);

    res.render('profile/index', {
      title: 'Мой профиль',
      user: userWithAvatarUrl,
      stats,
      yearChart,
      booksThisYear,
      streak,
      topGenres,
      recentReviews: recentReviewsWithUrls,
      recentBooks: recentBooksWithUrls,
      achievementSummary,
      TIER_LABELS: achievementsService.TIER_LABELS
    });

  } catch (error) {
    console.error('Ошибка при загрузке профиля:', error);
    req.flash('error', 'Произошла ошибка при загрузке профиля');
    res.redirect('/');
  }
};

exports.getEditProfile = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const user = await User.findByPk(userId, {
      attributes: { exclude: ['password_hash'] }
    });

    const userWithAvatarUrl = {
      ...user.toJSON(),
      avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
    };

    res.render('profile/edit', {
      title: 'Редактирование профиля',
      user: userWithAvatarUrl,
      errors: []
    });

  } catch (error) {
    console.error('Ошибка при загрузке формы редактирования:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile');
  }
};

exports.postEditProfile = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { name, bio } = req.body;

    const errors = [];

    const nameValidation = validatePersonName(name, 'Имя');
    const bioValidation = validatePlainText(bio, 'Биография', { max: 500 });

    if (nameValidation.error) {
      errors.push({ msg: nameValidation.error });
    }

    if (bioValidation.error) {
      errors.push({ msg: bioValidation.error });
    }

    if (errors.length > 0) {
      const user = await User.findByPk(userId, {
        attributes: { exclude: ['password_hash'] }
      });
      const userWithAvatarUrl = {
        ...user.toJSON(),
        avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
      };
      return res.render('profile/edit', {
        title: 'Редактирование профиля',
        user: userWithAvatarUrl,
        errors,
        name: nameValidation.value,
        bio: bioValidation.value
      });
    }

    const [updated] = await User.update(
      {
        name: nameValidation.value,
        bio: bioValidation.value,
        profile_public: req.body.profile_public === 'on' || req.body.profile_public === 'true'
      },
      {
        where: { id: userId },
        returning: true
      }
    );

    if (updated) {
      const updatedUser = await User.findByPk(userId, {
        attributes: { exclude: ['password_hash'] }
      });

      req.session.user = {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        avatar: updatedUser.avatar,
        avatar_public_id: updatedUser.avatar_public_id || null
      };
    }

    req.flash('success', 'Профиль успешно обновлён');
    res.redirect('/profile');

  } catch (error) {
    console.error('Ошибка при обновлении профиля:', error);
    req.flash('error', 'Произошла ошибка при обновлении профиля');
    res.redirect('/profile/edit');
  }
};

exports.uploadAvatar = async (req, res) => {
  try {
    const userId = req.session.user.id;

    if (!req.file) {
      req.flash('error', 'Пожалуйста, выберите файл');
      return res.redirect('/profile/edit');
    }

    const user = await User.findByPk(userId);

    let metadata;
    try {
      metadata = await sharp(req.file.buffer).metadata();
    } catch (metadataError) {
      console.error('Ошибка чтения аватарки:', metadataError);
      req.flash('error', 'Не удалось прочитать изображение. Файл может быть повреждён или иметь неподдерживаемый формат.');
      return res.redirect('/profile/edit');
    }

    if (!metadata.width || !metadata.height) {
      req.flash('error', 'Не удалось определить размеры изображения. Выберите другую картинку.');
      return res.redirect('/profile/edit');
    }

    if (metadata.width < AVATAR_MIN_SIZE || metadata.height < AVATAR_MIN_SIZE) {
      req.flash('error', `Изображение слишком маленькое. Минимальный размер аватара – ${AVATAR_MIN_SIZE}×${AVATAR_MIN_SIZE}px.`);
      return res.redirect('/profile/edit');
    }

    // Обрабатываем изображение: ресайз и конвертация
    const processedBuffer = await sharp(req.file.buffer)
      .resize(400, 400, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 85 })
      .toBuffer();

    // Загружаем в облако
    const { url, publicId } = await uploadService.uploadAvatar(processedBuffer, userId);

    // Удаляем старый файл из облака (если не дефолтный)
    if (user.avatar_public_id && !user.avatar_public_id.includes('default')) {
      await uploadService.deleteImage(user.avatar_public_id);
    }

    // Обновляем БД
    await User.update(
      {
        avatar: url,
        avatar_public_id: publicId
      },
      { where: { id: userId } }
    );

    // Обновляем сессию
    req.session.user.avatar = url;
    req.session.user.avatar_public_id = publicId;

    req.flash('success', 'Аватарка успешно обновлена');
    res.redirect('/profile/edit');

  } catch (error) {
    console.error('Ошибка при загрузке аватарки:', error);
    req.flash('error', 'Произошла ошибка при загрузке аватарки');
    res.redirect('/profile/edit');
  }
};

exports.postChangePassword = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { current_password, new_password, confirm_password } = req.body;

    const errors = [];

    if (!current_password || !new_password || !confirm_password) {
      errors.push({ msg: 'Пожалуйста, заполните все поля' });
    }

    const passwordError = new_password ? validatePassword(new_password).error : null;
    if (passwordError) {
      errors.push({ msg: passwordError });
    }

    if (new_password !== confirm_password) {
      errors.push({ msg: 'Пароли не совпадают' });
    }

    if (errors.length > 0) {
      const user = await User.findByPk(userId);
      const userWithAvatarUrl = {
        ...user.toJSON(),
        avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
      };
      return res.render('profile/edit', {
        title: 'Редактирование профиля',
        user: userWithAvatarUrl,
        errors
      });
    }

    const user = await User.findByPk(userId);

    const isMatch = await bcrypt.compare(current_password, user.password_hash);

    if (!isMatch) {
      errors.push({ msg: 'Неверный текущий пароль' });
      const userWithAvatarUrl = {
        ...user.toJSON(),
        avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
      };
      return res.render('profile/edit', {
        title: 'Редактирование профиля',
        user: userWithAvatarUrl,
        errors
      });
    }

    const isSameAsCurrentPassword = await bcrypt.compare(new_password, user.password_hash);

    if (isSameAsCurrentPassword) {
      errors.push({ msg: 'Вы не можете установить этот пароль, так как он уже используется в вашем аккаунте' });
      const userWithAvatarUrl = {
        ...user.toJSON(),
        avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
      };
      return res.render('profile/edit', {
        title: 'Редактирование профиля',
        user: userWithAvatarUrl,
        errors
      });
    }

    const hashedPassword = await bcrypt.hash(new_password, SALT_ROUNDS);

    await User.update(
      { password_hash: hashedPassword },
      { where: { id: userId } }
    );

    req.flash('success', 'Пароль успешно изменён');
    res.redirect('/profile/edit');

  } catch (error) {
    console.error('Ошибка при смене пароля:', error);
    req.flash('error', 'Произошла ошибка при смене пароля');
    res.redirect('/profile/edit');
  }
};


exports.getEmailChangeForm = async (req, res) => {
  try {
    const pendingRequest = await EmailChangeRequest.findOne({
      where: { user_id: req.session.user.id, status: 'pending' },
      order: [['createdAt', 'DESC']]
    });

    res.render('profile/email-change', {
      title: 'Запрос на смену email',
      user: req.session.user,
      pendingRequest,
      errors: [],
      formData: { new_email: '', reason: '' }
    });
  } catch (error) {
    console.error('Ошибка загрузки формы запроса email:', error);
    req.flash('error', 'Не удалось открыть форму запроса на смену email');
    res.redirect('/profile/edit');
  }
};

exports.postEmailChangeRequest = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const user = await User.findByPk(userId);
    const emailValidation = validateEmail(req.body.new_email);
    const reasonValidation = validatePlainText(req.body.reason, 'Причина обращения', { min: 20, max: 1000, required: true });
    const errors = [];

    if (emailValidation.error) errors.push({ msg: emailValidation.error });
    if (reasonValidation.error) errors.push({ msg: reasonValidation.error });
    if (emailValidation.value === user.email) errors.push({ msg: 'Новый email должен отличаться от текущего' });

    const pendingRequest = await EmailChangeRequest.findOne({ where: { user_id: userId, status: 'pending' } });
    if (pendingRequest) errors.push({ msg: 'У вас уже есть активный запрос. Дождитесь решения администратора.' });

    const existingEmailOwner = await User.findOne({ where: { email: emailValidation.value } });
    if (existingEmailOwner) errors.push({ msg: 'Этот email уже используется другим аккаунтом' });

    if (errors.length > 0) {
      return res.render('profile/email-change', {
        title: 'Запрос на смену email',
        user: req.session.user,
        pendingRequest,
        errors,
        formData: { new_email: emailValidation.value, reason: reasonValidation.value }
      });
    }

    await EmailChangeRequest.create({
      user_id: userId,
      current_email: user.email,
      new_email: emailValidation.value,
      reason: reasonValidation.value
    });

    req.flash('success', 'Запрос на смену email отправлен администратору');
    res.redirect('/profile/edit');
  } catch (error) {
    console.error('Ошибка создания запроса на смену email:', error);
    req.flash('error', 'Не удалось отправить запрос');
    res.redirect('/profile/email-change');
  }
};

exports.getMyBooks = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const status = req.query.status || 'all';

    const page = parseInt(req.query.page) || 1;
    const limit = 24;
    const offset = (page - 1) * limit;

    const where = { user_id: userId };
    if (['read', 'want_to_read', 'reading', 'dropped'].includes(status)) {
      where.status = status;
    }

    const { count, rows: userBooks } = await UserBook.findAndCountAll({
      where,
      include: [
        {
          model: Book,
          as: 'book',
          include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }]
        }
      ],
      order: [['updatedAt', 'DESC']],
      limit,
      offset
    });

    // Одна выборка рецензий пользователя по книгам страницы вместо запроса на книгу.
    const bookIds = userBooks.map((ub) => ub.book_id);
    const userReviews = bookIds.length > 0
      ? await Review.findAll({ where: { user_id: userId, book_id: bookIds } })
      : [];
    const reviewByBook = Object.fromEntries(userReviews.map((r) => [r.book_id, r]));

    const booksWithDetails = userBooks.map((ub) => ({
      ...ub.toJSON(),
      started_at: toDateOnly(ub.started_at),
      finished_at: toDateOnly(ub.finished_at),
      book: {
        ...ub.book.toJSON(),
        averageRating: parseFloat(Number(ub.book.average_rating || 0).toFixed(1)),
        coverUrl: getCoverUrl(ub.book.cover_image, ub.book.cover_public_id),
        userReview: reviewByBook[ub.book_id]
          ? {
            id: reviewByBook[ub.book_id].id,
            rating: reviewByBook[ub.book_id].rating,
            content: reviewByBook[ub.book_id].content
          }
          : null
      },
      progress: ub.pages_read != null && ub.book.pages
        ? Math.min(100, Math.round((ub.pages_read / ub.book.pages) * 100))
        : null
    }));

    const [countAll, countRead, countWant, countReading, countDropped] = await Promise.all([
      UserBook.count({ where: { user_id: userId } }),
      UserBook.count({ where: { user_id: userId, status: 'read' } }),
      UserBook.count({ where: { user_id: userId, status: 'want_to_read' } }),
      UserBook.count({ where: { user_id: userId, status: 'reading' } }),
      UserBook.count({ where: { user_id: userId, status: 'dropped' } })
    ]);

    res.render('profile/books', {
      title: 'Мои книги',
      books: booksWithDetails,
      counts: {
        all: countAll,
        read: countRead,
        want_to_read: countWant,
        reading: countReading,
        dropped: countDropped
      },
      currentStatus: status,
      currentPage: page,
      totalPages: Math.ceil(count / limit),
      totalBooks: count
    });

  } catch (error) {
    console.error('Ошибка при загрузке моих книг:', error);
    req.flash('error', 'Произошла ошибка при загрузке книг');
    res.redirect('/profile');
  }
};

const ALLOWED_BOOK_STATUSES = ['read', 'want_to_read', 'reading', 'dropped'];

const parseDateInput = (value) => {
  const str = String(value || '').trim();
  if (!str) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return undefined; // некорректный формат
  const date = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return undefined;
  return str;
};

// Собирает поля «полки-памяти» из тела запроса, возвращает { values, errors }
const parseShelfFields = (body, book) => {
  const values = {};
  const errors = [];

  const status = String(body.status || '').trim();
  if (!ALLOWED_BOOK_STATUSES.includes(status)) {
    errors.push('Некорректный статус книги');
  }

  // Даты
  const startedAt = parseDateInput(body.started_at);
  if (startedAt === undefined) errors.push('Дата начала — некорректный формат (нужен ГГГГ-ММ-ДД)');
  const finishedAt = parseDateInput(body.finished_at);
  if (finishedAt === undefined) errors.push('Дата окончания — некорректный формат (нужен ГГГГ-ММ-ДД)');

  if (startedAt && finishedAt && startedAt > finishedAt) {
    errors.push('Дата окончания не может быть раньше даты начала');
  }

  // Автоматические даты: «читаю» — запоминаем начало, «прочитано» — окончание
  const today = new Date().toISOString().slice(0, 10);
  if (!errors.length) {
    if (status === 'reading' && !startedAt) values.started_at = today;
    if (status === 'read' && !finishedAt) values.finished_at = finishedAt || today;
  }

  if (startedAt) values.started_at = startedAt;
  if (finishedAt) values.finished_at = finishedAt;
  if (!body.started_at && body.clear_started === '1') values.started_at = null;
  if (!body.finished_at && body.clear_finished === '1') values.finished_at = null;

  // Прогресс в страницах
  if (body.pages_read !== undefined && String(body.pages_read).trim() !== '') {
    const pages = parseInt(body.pages_read, 10);
    if (!Number.isInteger(pages) || pages < 0) {
      errors.push('Прогресс должен быть неотрицательным числом страниц');
    } else if (book && book.pages && pages > book.pages * 2) {
      errors.push(`Прогресс не может превышать объём книги (${book.pages} стр.) больше чем вдвое`);
    } else {
      values.pages_read = pages;
    }
  }

  // Личная оценка
  if (body.user_rating !== undefined && String(body.user_rating).trim() !== '') {
    const rating = parseInt(body.user_rating, 10);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      errors.push('Личная оценка должна быть от 1 до 5');
    } else {
      values.user_rating = rating;
    }
  }

  // Заметка
  const noteCheck = validatePlainText(body.note, 'Заметка', { required: false, min: 0, max: 2000 });
  if (noteCheck.error) {
    errors.push(noteCheck.error);
  } else {
    values.note = noteCheck.value || null;
  }

  values.status = status;
  return { values, errors };
};

exports.updateBookStatus = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { book_id } = req.body;

    const bookId = Number(book_id);
    if (!Number.isInteger(bookId) || bookId <= 0) {
      return res.status(400).json({ error: 'Некорректный идентификатор книги' });
    }

    const book = await Book.findByPk(bookId);
    if (!book) {
      return res.status(404).json({ error: 'Книга не найдена' });
    }

    const { values, errors } = parseShelfFields(req.body, book);
    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join('. ') });
    }

    const userBook = await UserBook.findOne({
      where: { user_id: userId, book_id: bookId }
    });

    // Повторное нажатие активной кнопки снимает книгу с полки
    if (userBook && userBook.status === values.status && req.body.toggle === 'true') {
      await userBook.destroy();
      return res.json({ success: true, removed: true });
    }

    if (userBook) {
      await userBook.update(values);
    } else {
      await UserBook.create({
        user_id: userId,
        book_id: bookId,
        ...values
      });
    }

    res.json({ success: true, status: values.status });

  } catch (error) {
    console.error('Ошибка при обновлении статуса книги:', error);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
};

// Полная карточка книги на полке: форма редактирования всех полей памяти
exports.getShelfEntryEdit = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const bookId = parseInt(req.params.bookId, 10);

    if (!Number.isInteger(bookId)) {
      req.flash('error', 'Некорректный идентификатор книги');
      return res.redirect('/profile/books');
    }

    const entry = await UserBook.findOne({
      where: { user_id: userId, book_id: bookId },
      include: [{
        model: Book,
        as: 'book',
        include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }]
      }]
    });

    if (!entry) {
      req.flash('error', 'Книга не найдена на вашей полке');
      return res.redirect('/profile/books');
    }

    res.render('profile/shelf-edit', {
      title: `Карточка книги: ${entry.book.title}`,
      entry: {
        ...entry.toJSON(),
        started_at: toDateOnly(entry.started_at),
        finished_at: toDateOnly(entry.finished_at),
        book: {
          ...entry.book.toJSON(),
          coverUrl: getCoverUrl(entry.book.cover_image, entry.book.cover_public_id)
        }
      }
    });
  } catch (error) {
    console.error('Ошибка при открытии карточки книги:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile/books');
  }
};

exports.saveShelfEntry = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const bookId = parseInt(req.params.bookId, 10);

    const entry = await UserBook.findOne({
      where: { user_id: userId, book_id: bookId },
      include: [{ model: Book, as: 'book' }]
    });

    if (!entry) {
      req.flash('error', 'Книга не найдена на вашей полке');
      return res.redirect('/profile/books');
    }

    const { values, errors } = parseShelfFields(req.body, entry.book);
    if (errors.length > 0) {
      req.flash('error', errors.join('. '));
      return res.redirect(`/profile/books/${bookId}/edit`);
    }

    await entry.update(values);
    req.flash('success', 'Карточка книги обновлена');
    res.redirect('/profile/books');

  } catch (error) {
    console.error('Ошибка при сохранении карточки книги:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile/books');
  }
};

// Экспорт полки в CSV (для Excel / Google Sheets)
exports.exportShelfCsv = async (req, res) => {
  try {
    const userId = req.session.user.id;

    const entries = await UserBook.findAll({
      where: { user_id: userId },
      include: [{ model: Book, as: 'book', attributes: ['id', 'title', 'author', 'pages'] }],
      order: [['updatedAt', 'DESC']]
    });

    const STATUS_LABELS = {
      read: 'Прочитано',
      reading: 'Читаю',
      want_to_read: 'Хочу прочитать',
      dropped: 'Бросил'
    };

    const csvEscape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

    const rows = [['Название', 'Автор', 'Статус', 'Начата', 'Закончена', 'Прочитано страниц', 'Всего страниц', 'Моя оценка', 'Заметка', 'Ссылка']];
    for (const entry of entries) {
      rows.push([
        entry.book.title,
        entry.book.author,
        STATUS_LABELS[entry.status] || entry.status,
        toDateOnly(entry.started_at) || '',
        toDateOnly(entry.finished_at) || '',
        entry.pages_read ?? '',
        entry.book.pages ?? '',
        entry.user_rating ?? '',
        entry.note || '',
        `${(process.env.APP_URL || '').replace(/\/+$/, '')}/books/${entry.book.id}`
      ]);
    }

    const csv = '\uFEFF' + rows.map((row) => row.map(csvEscape).join(';')).join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="booklovers-shelf.csv"');
    res.send(csv);
  } catch (error) {
    console.error('Ошибка при экспорте полки:', error);
    req.flash('error', 'Не удалось выполнить экспорт');
    res.redirect('/profile/books');
  }
};

exports.removeBookFromShelf = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const bookId = req.params.bookId;

    await UserBook.destroy({
      where: { user_id: userId, book_id: bookId }
    });

    req.flash('success', 'Книга удалена с полки');
    res.redirect('/profile/books');

  } catch (error) {
    console.error('Ошибка при удалении книги:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile/books');
  }
};

exports.getMyReviews = async (req, res) => {
  try {
    const userId = req.session.user.id;

    const page = parseInt(req.query.page) || 1;
    const limit = 3;
    const offset = (page - 1) * limit;

    const { count, rows: reviews } = await Review.findAndCountAll({
      where: { user_id: userId, is_moderated: true },
      include: [
        {
          model: Book,
          as: 'book',
          attributes: ['id', 'title', 'author', 'cover_image']
        }
      ],
      order: [['createdAt', 'DESC']],
      limit,
      offset
    });

    const reviewsWithStats = reviews.map(review => ({
      ...review.toJSON(),
      helpful_percent: review.likes_count + review.dislikes_count > 0
        ? Math.round((review.likes_count / (review.likes_count + review.dislikes_count)) * 100)
        : 0
    }));

    res.render('profile/reviews', {
      title: 'Мои рецензии',
      reviews: reviewsWithStats,
      currentPage: page,
      totalPages: Math.ceil(count / limit),
      totalReviews: count
    });

  } catch (error) {
    console.error('Ошибка при загрузке рецензий:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile');
  }
};

exports.getEditReview = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const reviewId = req.params.reviewId;

    const review = await Review.findOne({
      where: { id: reviewId, user_id: userId },
      include: [{ model: Book, as: 'book' }]
    });

    if (!review) {
      req.flash('error', 'Рецензия не найдена');
      return res.redirect('/profile/reviews');
    }

    res.render('profile/edit-review', {
      title: 'Редактирование рецензии',
      review
    });

  } catch (error) {
    console.error('Ошибка при загрузке рецензии:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile/reviews');
  }
};

exports.postEditReview = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const reviewId = req.params.reviewId;
    const { rating, content } = req.body;

    const errors = [];

    if (!rating || rating < 1 || rating > 5) {
      errors.push({ msg: 'Оценка должна быть от 1 до 5' });
    }

    if (!content || content.length < 10) {
      errors.push({ msg: 'Рецензия должна содержать минимум 10 символов' });
    }

    if (errors.length > 0) {
      const review = await Review.findByPk(reviewId, {
        include: [{ model: Book, as: 'book' }]
      });
      return res.render('profile/edit-review', {
        title: 'Редактирование рецензии',
        review,
        errors,
        rating,
        content
      });
    }

    await Review.update(
      {
        rating,
        content,
        is_spoiler: req.body.is_spoiler === 'on' || req.body.is_spoiler === 'true'
      },
      { where: { id: reviewId, user_id: userId } }
    );

    req.flash('success', 'Рецензия успешно обновлена');
    res.redirect('/profile/reviews');

  } catch (error) {
    console.error('Ошибка при обновлении рецензии:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/profile/reviews/${req.params.reviewId}/edit`);
  }
};

exports.deleteReview = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const reviewId = req.params.reviewId;

    await Review.destroy({
      where: { id: reviewId, user_id: userId }
    });

    req.flash('success', 'Рецензия удалена');
    res.redirect('/profile/reviews');

  } catch (error) {
    console.error('Ошибка при удалении рецензии:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile/reviews');
  }
};

exports.getPublicProfile = async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    const currentUserId = req.session.user ? req.session.user.id : null;

    if (currentUserId && currentUserId === userId) {
      return res.redirect('/profile');
    }

    const user = await User.findByPk(userId, {
      attributes: ['id', 'name', 'avatar', 'avatar_public_id', 'bio', 'createdAt', 'role', 'profile_public']
    });

    if (!user) {
      req.flash('error', 'Пользователь не найден');
      return res.redirect('/');
    }

    // Приватность: скрытый профиль показывает только ограниченную карточку
    const isAdmin = currentUserId && (req.session.user.role === 'admin' || req.session.user.role === 'moderator');
    const isPrivate = user.profile_public === false && currentUserId !== user.id && !isAdmin;

    if (isPrivate) {
      return res.render('profile/public', {
        title: `Профиль ${user.name}`,
        profileUser: {
          ...user.toJSON(),
          avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
        },
        isPrivate: true,
        stats: null,
        recentReviews: [],
        recentBooks: []
      });
    }

    const [booksRead, booksWantToRead, booksReading, reviewsCount] = await Promise.all([
      UserBook.count({ where: { user_id: userId, status: 'read' } }),
      UserBook.count({ where: { user_id: userId, status: 'want_to_read' } }),
      UserBook.count({ where: { user_id: userId, status: 'reading' } }),
      Review.count({ where: { user_id: userId, is_moderated: true } })
    ]);

    const stats = { booksRead, booksWantToRead, booksReading, reviewsCount };

    const recentReviews = await Review.findAll({
      where: { user_id: userId, is_moderated: true },
      include: [{ model: Book, as: 'book', attributes: ['id', 'title', 'author', 'cover_image', 'cover_public_id'] }],
      order: [['createdAt', 'DESC']],
      limit: 3
    });

    const recentBooks = await UserBook.findAll({
      where: { user_id: userId },
      include: [{
        model: Book,
        as: 'book',
        include: [{ model: Genre, as: 'genre' }]
      }],
      order: [['updatedAt', 'DESC']],
      limit: 12
    });

    const recentReviewsWithUrls = recentReviews.map((review) => ({
      ...review.toJSON(),
      book: {
        ...review.book.toJSON(),
        coverUrl: getCoverUrl(review.book.cover_image, review.book.cover_public_id)
      }
    }));

    const recentBooksWithUrls = recentBooks.map((item) => ({
      ...item.toJSON(),
      book: {
        ...item.book.toJSON(),
        coverUrl: getCoverUrl(item.book.cover_image, item.book.cover_public_id)
      }
    }));

    // Добавляем корректный URL аватарки для публичного профиля
    const profileUserWithAvatarUrl = {
      ...user.toJSON(),
      avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id)
    };

    res.render('profile/public', {
      title: `Профиль ${user.name}`,
      profileUser: profileUserWithAvatarUrl,
      stats,
      recentReviews: recentReviewsWithUrls,
      recentBooks: recentBooksWithUrls
    });

  } catch (error) {
    console.error('Ошибка при загрузке публичного профиля:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/');
  }
};

// ===== Фаза E: удаление аккаунта с данными (152-ФЗ) =====
exports.postDeleteAccount = async (req, res) => {
  const userId = req.session.user.id;
  const { password } = req.body;

  try {
    const user = await User.findByPk(userId);
    if (!user) {
      req.session.destroy(() => res.redirect('/'));
      return;
    }

    const passwordOk = await bcrypt.compare(password || '', user.password_hash);
    if (!passwordOk) {
      req.flash('error', 'Неверный пароль — удаление аккаунта отменено');
      return res.redirect('/profile/edit');
    }

    // Защита: последний админ не может удалить аккаунт
    if (user.role === 'admin') {
      const adminsLeft = await User.count({ where: { role: 'admin' } });
      if (adminsLeft <= 1) {
        req.flash('error', 'Нельзя удалить последний аккаунт администратора');
        return res.redirect('/profile/edit');
      }
    }

    // Собираем книги, чьи рейтинги нужно пересчитать после удаления контента
    const myReviews = await Review.findAll({ where: { user_id: userId }, attributes: ['id', 'book_id'] });
    const affectedBookIds = [...new Set(myReviews.map((r) => r.book_id))];

    const { sequelize: db } = require('../models');

    await db.transaction(async (transaction) => {
      const uid = userId;

      // Лайки на моём контенте (чтобы не остались висеть при удалении контента)
      const myReviewIds = myReviews.map((r) => r.id);
      if (myReviewIds.length > 0) {
        await ReviewLike.destroy({ where: { review_id: { [Op.in]: myReviewIds } }, transaction });
      }
      const myPostIds = (await ForumPost.findAll({ where: { user_id: uid }, attributes: ['id'], transaction })).map((p) => p.id);
      if (myPostIds.length > 0) {
        await ForumPostLike.destroy({ where: { post_id: { [Op.in]: myPostIds } }, transaction });
      }
      const myDiscussionIds = (await BookDiscussion.findAll({ where: { user_id: uid }, attributes: ['id'], transaction })).map((d) => d.id);
      if (myDiscussionIds.length > 0) {
        await BookDiscussionLike.destroy({ where: { message_id: { [Op.in]: myDiscussionIds } }, transaction });
      }
      const myTopicIds = (await ForumTopic.findAll({ where: { user_id: uid }, attributes: ['id'], transaction })).map((tp) => tp.id);
      if (myTopicIds.length > 0) {
        await ForumPostModeration.destroy({ where: { topic_id: { [Op.in]: myTopicIds } }, transaction });
      }

      // Форум: подписки → модерации → посты (мои и в моих темах) → темы
      await ForumSubscription.destroy({ where: { user_id: uid }, transaction });
      await ForumPostModeration.destroy({ where: { user_id: uid }, transaction });
      await ForumPostModeration.destroy({ where: { moderator_id: uid }, transaction });
      if (myTopicIds.length > 0) {
        await ForumPost.destroy({ where: { topic_id: { [Op.in]: myTopicIds } }, transaction });
      }
      await ForumPost.destroy({ where: { user_id: uid }, transaction });
      await ForumTopic.update(
        { last_reply_user_id: null },
        { where: { last_reply_user_id: uid }, transaction }
      );
      await ForumTopic.destroy({ where: { user_id: uid }, transaction });

      // Обсуждения книг
      await BookDiscussion.destroy({ where: { user_id: uid }, transaction });

      // Клубы: сначала удаляем созданные мной клубы (стена, участники), потом своё членство
      const ownedClubs = await Club.findAll({ where: { owner_id: uid }, transaction });
      for (const club of ownedClubs) {
        await ClubPost.destroy({ where: { club_id: club.id }, transaction });
        await ClubMember.destroy({ where: { club_id: club.id }, transaction });
        await club.destroy({ transaction });
      }
      await ClubPost.destroy({ where: { user_id: uid }, transaction });
      await ClubMember.destroy({ where: { user_id: uid }, transaction });

      // Личная переписка, блокировки, жалобы, тикеты
      await DirectMessage.destroy({ where: { [Op.or]: [{ sender_id: uid }, { recipient_id: uid }] }, transaction });
      await UserBlock.destroy({ where: { [Op.or]: [{ blocker_id: uid }, { blocked_id: uid }] }, transaction });
      await UserReport.destroy({ where: { [Op.or]: [{ reporter_id: uid }, { reported_user_id: uid }] }, transaction });
      await SupportTicket.destroy({ where: { user_id: uid }, transaction });

      // Служебные записи
      await Notification.destroy({ where: { user_id: uid }, transaction });
      await EmailChangeRequest.destroy({ where: { user_id: uid }, transaction });
      await PasswordReset.destroy({ where: { user_id: uid }, transaction });
      await LoginAttempt.destroy({ where: { user_id: uid }, transaction });
      await ReviewLike.destroy({ where: { user_id: uid }, transaction });
      await Review.destroy({ where: { user_id: uid }, transaction });
      await UserBook.destroy({ where: { user_id: uid }, transaction });

      await user.destroy({ transaction });
    });

    // Пересчёт рейтингов книг, где были мои рецензии
    if (affectedBookIds.length > 0) {
      const { recalcBookRating } = require('../services/bookStats');
      for (const bookId of affectedBookIds) {
        try { await recalcBookRating(bookId); } catch (e) { console.warn('recalc after delete:', e.message); }
      }
    }

    // ВАЖНО: после session.destroy() flash недоступен (сессия мертва) —
    // передаём флаг в URL, middleware на '/' покажет сообщение.
    req.session.destroy(() => {
      res.redirect('/?deleted=1');
    });
  } catch (error) {
    console.error('Ошибка удаления аккаунта:', error);
    req.flash('error', 'Не удалось удалить аккаунт. Попробуйте позже или напишите в поддержку.');
    res.redirect('/profile/edit');
  }
};
