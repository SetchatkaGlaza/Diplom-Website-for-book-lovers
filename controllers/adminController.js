const { User, Book, Genre, Review, UserBook, ForumPost, EmailChangeRequest, UserReport, SupportTicket, Author, Collection, CollectionBook, sequelize } = require('../models');
const { Op } = require('sequelize');
const bcrypt = require('bcrypt');
const path = require('path');
const fs = require('fs').promises;
const sharp = require('sharp');
const notificationService = require('../services/notificationService');
const uploadService = require('../services/uploadService');
const { validatePersonName, validatePlainText, validateSearchQuery } = require('../utils/validators');

const SALT_ROUNDS = 10;
const ADMIN_POLICY = {
  maxAdmins: User.MAX_ADMINS,
  minAccountAgeDays: 30,
  minApprovedReviews: 3,
  minForumPosts: 5,
  minLibraryBooks: 3,
  minActivityScore: 50,
  maxReasonLength: 500,
  minReasonLength: 20,
  weights: {
    accountAgeMonth: 5,
    approvedReview: 8,
    forumPost: 2,
    libraryBook: 1
  }
};

const MODERATOR_POLICY = {
  minAccountAgeDays: 14,
  minApprovedReviews: 1,
  minForumPosts: 3,
  minActivityScore: 20,
  minReasonLength: 10,
  maxReasonLength: 500
};

function getAccountAgeDays(createdAt) {
  const created = new Date(createdAt);

  if (Number.isNaN(created.getTime())) {
    return 0;
  }

  return Math.max(0, Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24)));
}

function getActivityScore({ accountAgeDays = 0, approvedReviewsCount = 0, booksCount = 0, forumPostsCount = 0 }) {
  const accountAgeMonths = Math.floor(accountAgeDays / 30);

  return (accountAgeMonths * ADMIN_POLICY.weights.accountAgeMonth)
    + (approvedReviewsCount * ADMIN_POLICY.weights.approvedReview)
    + (forumPostsCount * ADMIN_POLICY.weights.forumPost)
    + (booksCount * ADMIN_POLICY.weights.libraryBook);
}

function getAdminEligibility(user, stats, currentAdminCount) {
  const accountAgeDays = getAccountAgeDays(user.createdAt);
  const activityScore = getActivityScore({ ...stats, accountAgeDays });
  const hasEnoughTrustedContent = stats.approvedReviewsCount >= ADMIN_POLICY.minApprovedReviews
    || stats.forumPostsCount >= ADMIN_POLICY.minForumPosts;

  const checks = [
    {
      passed: !user.isBlocked,
      message: 'аккаунт не заблокирован'
    },
    {
      passed: accountAgeDays >= ADMIN_POLICY.minAccountAgeDays,
      message: `на сайте не менее ${ADMIN_POLICY.minAccountAgeDays} дней`
    },
    {
      passed: hasEnoughTrustedContent,
      message: `есть минимум ${ADMIN_POLICY.minApprovedReviews} одобренные рецензии или ${ADMIN_POLICY.minForumPosts} сообщений форума`
    },
    {
      passed: stats.booksCount >= ADMIN_POLICY.minLibraryBooks,
      message: `на полках минимум ${ADMIN_POLICY.minLibraryBooks} книги`
    },
    {
      passed: activityScore >= ADMIN_POLICY.minActivityScore,
      message: `индекс активности от ${ADMIN_POLICY.minActivityScore}`
    }
  ];

  const hasFreeAdminSlot = user.role === 'admin' || currentAdminCount < ADMIN_POLICY.maxAdmins;
  const missingReasons = checks.filter((check) => !check.passed).map((check) => check.message);

  if (!hasFreeAdminSlot) {
    missingReasons.push(`лимит ${ADMIN_POLICY.maxAdmins} администраторов уже достигнут`);
  }

  const positiveReason = [
    `аккаунт существует ${accountAgeDays} дн.`,
    `${stats.approvedReviewsCount} одобренных рецензий`,
    `${stats.forumPostsCount} сообщений форума`,
    `${stats.booksCount} книг на полках`,
    `индекс активности ${activityScore}`
  ].join(', ');

  return {
    canBeAdmin: missingReasons.length === 0,
    accountAgeDays,
    activityScore,
    missingReasons,
    positiveReason,
    summary: missingReasons.length > 0
      ? missingReasons.join('; ')
      : `подходит: ${positiveReason}`
  };
}


function getModeratorEligibility(user, stats) {
  const accountAgeDays = getAccountAgeDays(user.createdAt);
  const activityScore = getActivityScore({ ...stats, accountAgeDays });

  const checks = [
    { passed: !user.isBlocked, message: 'аккаунт не заблокирован' },
    { passed: accountAgeDays >= MODERATOR_POLICY.minAccountAgeDays, message: `на сайте не менее ${MODERATOR_POLICY.minAccountAgeDays} дней` },
    { passed: stats.approvedReviewsCount >= MODERATOR_POLICY.minApprovedReviews || stats.forumPostsCount >= MODERATOR_POLICY.minForumPosts, message: `есть минимум ${MODERATOR_POLICY.minApprovedReviews} одобренная рецензия или ${MODERATOR_POLICY.minForumPosts} сообщений форума` },
    { passed: activityScore >= MODERATOR_POLICY.minActivityScore, message: `индекс активности от ${MODERATOR_POLICY.minActivityScore}` }
  ];

  const missingReasons = checks.filter((check) => !check.passed).map((check) => check.message);

  return {
    canBeModerator: missingReasons.length === 0,
    accountAgeDays,
    activityScore,
    missingReasons,
    summary: missingReasons.length > 0
      ? missingReasons.join('; ')
      : `подходит: аккаунт существует ${accountAgeDays} дн., индекс активности ${activityScore}`
  };
}

function validateModeratorAppointmentReason(reason) {
  const normalizedReason = String(reason || '').trim();

  if (normalizedReason.length < MODERATOR_POLICY.minReasonLength) {
    return { normalizedReason, error: `Укажите причину назначения модератора: минимум ${MODERATOR_POLICY.minReasonLength} символов` };
  }

  if (normalizedReason.length > MODERATOR_POLICY.maxReasonLength) {
    return { normalizedReason, error: `Причина назначения модератора не должна быть длиннее ${MODERATOR_POLICY.maxReasonLength} символов` };
  }

  return { normalizedReason, error: null };
}

function validateAdminAppointmentReason(reason) {
  const normalizedReason = String(reason || '').trim();

  if (normalizedReason.length < ADMIN_POLICY.minReasonLength) {
    return {
      normalizedReason,
      error: `Укажите причину назначения администратора: минимум ${ADMIN_POLICY.minReasonLength} символов`
    };
  }

  if (normalizedReason.length > ADMIN_POLICY.maxReasonLength) {
    return {
      normalizedReason,
      error: `Причина назначения администратора не должна быть длиннее ${ADMIN_POLICY.maxReasonLength} символов`
    };
  }

  return { normalizedReason, error: null };
}

function wantsJson(req) {
  return req.xhr || req.is('application/json') || (req.get('accept') || '').includes('application/json');
}

function sendRoleError(req, res, message, status = 400) {
  if (wantsJson(req)) {
    return res.status(status).json({ error: message });
  }

  req.flash('error', message);
  return res.redirect('/admin/users');
}

function sendRoleSuccess(req, res, message) {
  if (wantsJson(req)) {
    return res.json({ success: true, message });
  }

  req.flash('success', message);
  return res.redirect('/admin/users');
}

// Функция для получения публичного URL обложки
function getCoverUrl(coverImage, coverPublicId) {
  // Если есть URL из облака – возвращаем его
  if (coverImage && coverImage.startsWith('http')) {
    return coverImage;
  }
  // Дефолтная обложка
  if (!coverImage || coverImage === 'default-book-cover.jpg') {
    return '/images/covers/default-book-cover.jpg';
  }
  // Старый локальный файл (для обратной совместимости)
  return `/images/covers/${coverImage}`;
}

exports.getDashboard = async (req, res) => {
  if (req.session.user.role === 'moderator') {
    return res.redirect('/admin/reviews?status=pending');
  }

  try {
    const stats = {
      totalUsers: await User.count(),
      totalBooks: await Book.count(),
      totalReviews: await Review.count(),
      totalGenres: await Genre.count(),
      
      newUsersToday: await User.count({
        where: {
          createdAt: {
            [Op.gte]: new Date(new Date().setHours(0, 0, 0, 0))
          }
        }
      }),
      
      newBooksToday: await Book.count({
        where: {
          createdAt: {
            [Op.gte]: new Date(new Date().setHours(0, 0, 0, 0))
          }
        }
      }),
      
      newReviewsToday: await Review.count({
        where: {
          createdAt: {
            [Op.gte]: new Date(new Date().setHours(0, 0, 0, 0))
          }
        }
      })
    };
    
    const rolesStatsRaw = await User.findAll({
      attributes: [
        'role',
        [sequelize.fn('COUNT', sequelize.col('role')), 'count']
      ],
      group: ['role']
    });
    
    const rolesStats = rolesStatsRaw.map(stat => ({
      role: stat.role,
      count: parseInt(stat.dataValues.count)
    }));
    
    const formattedRolesStats = rolesStats.length > 0 ? rolesStats : [];
    
    const recentUsers = await User.findAll({
      attributes: ['id', 'name', 'email', 'role', 'avatar', 'createdAt'],
      order: [['createdAt', 'DESC']],
      limit: 5
    });
    
    const recentBooks = await Book.findAll({
      include: [{ model: Genre, as: 'genre', attributes: ['name'] }],
      order: [['createdAt', 'DESC']],
      limit: 5
    });
    
    const recentReviews = await Review.findAll({
      include: [
        { 
          model: User, 
          as: 'user', 
          attributes: ['id', 'name', 'avatar'] 
        },
        { 
          model: Book, 
          as: 'book', 
          attributes: ['id', 'title', 'cover_image'] 
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: 5
    });
    
    res.render('admin/dashboard', {
      title: 'Админ-панель',
      layout: 'layouts/admin',
      currentPage: 'dashboard',
      stats,
      rolesStats: formattedRolesStats,
      recentUsers,
      recentBooks,
      recentReviews,
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке дашборда:', error);
    req.flash('error', 'Произошла ошибка при загрузке дашборда');
    res.redirect('/');
  }
};

exports.getBooks = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;
    const searchValidation = validateSearchQuery(req.query.search || '', 'Поисковый запрос');
    const search = searchValidation.error ? '' : searchValidation.value;
    if (searchValidation.error) {
      req.flash('error', searchValidation.error);
    }
    
    const where = search ? {
      [Op.or]: [
        { title: { [Op.iLike]: `%${search}%` } },
        { author: { [Op.iLike]: `%${search}%` } }
      ]
    } : {};
    
    const { count, rows: books } = await Book.findAndCountAll({
      where,
      include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }],
      order: [['createdAt', 'DESC']],
      limit,
      offset
    });
    
    const booksWithStats = await Promise.all(
      books.map(async (book) => {
        const reviewsCount = await Review.count({ where: { book_id: book.id } });
        const avgRating = await book.getAverageRating();
        const inUserBooks = await UserBook.count({ where: { book_id: book.id } });
        
        return {
          ...book.toJSON(),
          reviewsCount,
          avgRating,
          inUserBooks,
          coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
        };
      })
    );
    
    res.render('admin/books/index', {
      title: 'Управление книгами',
      layout: 'layouts/admin',
      currentPage: 'books',
      books: booksWithStats,
      search,
      currentPageNum: page,
      totalPages: Math.ceil(count / limit),
      totalBooks: count,
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке списка книг:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

exports.getAddBook = async (req, res) => {
  try {
    const genres = await Genre.findAll({ order: [['name', 'ASC']] });
    
    res.render('admin/books/add', {
      title: 'Добавление книги',
      layout: 'layouts/admin',
      currentPage: 'books',
      genres,
      errors: [],
      formData: {},
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке формы:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/books');
  }
};

exports.postAddBook = async (req, res) => {
  try {
    const {
      title, author, description, year, pages,
      publisher, genre_id, isbn
    } = req.body;
    
    const errors = [];
    
    const titleValidation = validatePlainText(title, 'Название', { required: true, min: 1, max: 255 });
    const authorValidation = validatePersonName(author, 'Автор');
    const descriptionValidation = validatePlainText(description, 'Описание', { max: 5000 });
    const publisherValidation = validatePlainText(publisher, 'Издательство', { max: 255 });
    const isbnValidation = validateSearchQuery(isbn, 'ISBN');

    if (titleValidation.error) {
      errors.push({ msg: titleValidation.error });
    }

    if (authorValidation.error) {
      errors.push({ msg: authorValidation.error });
    }

    if (descriptionValidation.error) {
      errors.push({ msg: descriptionValidation.error });
    }

    if (publisherValidation.error) {
      errors.push({ msg: publisherValidation.error });
    }

    if (isbnValidation.error) {
      errors.push({ msg: isbnValidation.error });
    }
    
    if (year && (year < 1000 || year > new Date().getFullYear() + 1)) {
      errors.push({ msg: 'Год издания должен быть в диапазоне от 1000 до следующего года' });
    }

    if (pages && (pages < 1 || pages > 10000)) {
      errors.push({ msg: 'Количество страниц должно быть от 1 до 10000' });
    }
    
    if (errors.length > 0) {
      const genres = await Genre.findAll({ order: [['name', 'ASC']] });
      return res.render('admin/books/add', {
        title: 'Добавление книги',
        layout: 'layouts/admin',
        currentPage: 'books',
        genres,
        errors,
        formData: req.body,
        user: req.session.user
      });
    }
    
    let coverUrl = '/images/covers/default-book-cover.jpg';
    let coverPublicId = null;
    
    if (req.file) {
      // Обрабатываем изображение: ресайз и конвертация
      const processedBuffer = await sharp(req.file.buffer)
        .resize(300, 450, { fit: 'cover' })
        .jpeg({ quality: 85 })
        .toBuffer();
      
      // Загружаем в облако (bookId пока null, будет после создания)
      const result = await uploadService.uploadBookCover(processedBuffer, null);
      coverUrl = result.url;
      coverPublicId = result.publicId;
    }
    
    const newBook = await Book.create({
      title: titleValidation.value,
      author: authorValidation.value,
      description: descriptionValidation.value,
      year: year || null,
      pages: pages || null,
      publisher: publisherValidation.value || null,
      genre_id: genre_id || null,
      cover_image: coverUrl,
      cover_public_id: coverPublicId,
      isbn: isbnValidation.value || null
    });
    
    // Связка с авторами (Фаза E)
    try {
      const { linkBookToAuthor } = require('../services/authorLink');
      await linkBookToAuthor(newBook);
    } catch (authorError) {
      console.warn('Не удалось связать книгу с автором:', authorError.message);
    }

    req.flash('success', 'Книга успешно добавлена');
    res.redirect('/admin/books');
    
  } catch (error) {
    console.error('Ошибка при добавлении книги:', error);
    req.flash('error', 'Произошла ошибка при добавлении книги');
    res.redirect('/admin/books/add');
  }
};

exports.getEditBook = async (req, res) => {
  try {
    const bookId = req.params.id;
    
    const book = await Book.findByPk(bookId, {
      include: [{ model: Genre, as: 'genre' }]
    });
    
    if (!book) {
      req.flash('error', 'Книга не найдена');
      return res.redirect('/admin/books');
    }
    
    const genres = await Genre.findAll({ order: [['name', 'ASC']] });
    
    res.render('admin/books/edit', {
      title: 'Редактирование книги',
      layout: 'layouts/admin',
      currentPage: 'books',
      book: {
        ...book.toJSON(),
        coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
      },
      genres,
      errors: [],
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке формы:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/books');
  }
};

exports.postEditBook = async (req, res) => {
  try {
    const bookId = req.params.id;
    const {
      title, author, description, year, pages,
      publisher, genre_id, isbn
    } = req.body;
    
    const book = await Book.findByPk(bookId);
    
    if (!book) {
      req.flash('error', 'Книга не найдена');
      return res.redirect('/admin/books');
    }
    
    const errors = [];
    
    const titleValidation = validatePlainText(title, 'Название', { required: true, min: 1, max: 255 });
    const authorValidation = validatePersonName(author, 'Автор');
    const descriptionValidation = validatePlainText(description, 'Описание', { max: 5000 });
    const publisherValidation = validatePlainText(publisher, 'Издательство', { max: 255 });
    const isbnValidation = validateSearchQuery(isbn, 'ISBN');

    if (titleValidation.error) {
      errors.push({ msg: titleValidation.error });
    }

    if (authorValidation.error) {
      errors.push({ msg: authorValidation.error });
    }

    if (descriptionValidation.error) {
      errors.push({ msg: descriptionValidation.error });
    }

    if (publisherValidation.error) {
      errors.push({ msg: publisherValidation.error });
    }

    if (isbnValidation.error) {
      errors.push({ msg: isbnValidation.error });
    }
    
    if (year && (year < 1000 || year > new Date().getFullYear() + 1)) {
      errors.push({ msg: 'Год издания должен быть в диапазоне от 1000 до следующего года' });
    }

    if (pages && (pages < 1 || pages > 10000)) {
      errors.push({ msg: 'Количество страниц должно быть от 1 до 10000' });
    }
    
    if (errors.length > 0) {
      const genres = await Genre.findAll({ order: [['name', 'ASC']] });
      return res.render('admin/books/edit', {
        title: 'Редактирование книги',
        layout: 'layouts/admin',
        currentPage: 'books',
        book: { ...book.toJSON(), ...req.body },
        genres,
        errors,
        user: req.session.user
      });
    }
    
    const updateData = {
      title: titleValidation.value,
      author: authorValidation.value,
      description: descriptionValidation.value,
      year: year || null,
      pages: pages || null,
      publisher: publisherValidation.value || null,
      genre_id: genre_id || null,
      isbn: isbnValidation.value || null
    };
    
    // Обновление обложки
    if (req.file) {
      // Удаляем старый файл из облака (если не дефолтный)
      if (book.cover_public_id && !book.cover_public_id.includes('default')) {
        await uploadService.deleteImage(book.cover_public_id);
      }
      
      // Обрабатываем новое изображение
      const processedBuffer = await sharp(req.file.buffer)
        .resize(300, 450, { fit: 'cover' })
        .jpeg({ quality: 85 })
        .toBuffer();
      
      const result = await uploadService.uploadBookCover(processedBuffer, bookId);
      updateData.cover_image = result.url;
      updateData.cover_public_id = result.publicId;
    }
    
    await book.update(updateData);
    
    req.flash('success', 'Книга успешно обновлена');
    res.redirect('/admin/books');
    
  } catch (error) {
    console.error('Ошибка при обновлении книги:', error);
    req.flash('error', 'Произошла ошибка при обновлении книги');
    res.redirect(`/admin/books/${req.params.id}/edit`);
  }
};

exports.deleteBook = async (req, res) => {
  try {
    const bookId = req.params.id;
    
    const book = await Book.findByPk(bookId);
    
    if (!book) {
      req.flash('error', 'Книга не найдена');
      return res.redirect('/admin/books');
    }
    
    // Удаляем обложку из облака (если не дефолтная)
    if (book.cover_public_id && !book.cover_public_id.includes('default')) {
      await uploadService.deleteImage(book.cover_public_id);
    }
    
    await Review.destroy({ where: { book_id: bookId } });
    await UserBook.destroy({ where: { book_id: bookId } });
    
    await book.destroy();
    
    req.flash('success', 'Книга успешно удалена');
    res.redirect('/admin/books');
    
  } catch (error) {
    console.error('Ошибка при удалении книги:', error);
    req.flash('error', 'Произошла ошибка при удалении книги');
    res.redirect('/admin/books');
  }
};

exports.getUsers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 8;
    const offset = (page - 1) * limit;
    const searchValidation = validateSearchQuery(req.query.search || '', 'Поисковый запрос');
    const search = searchValidation.error ? '' : searchValidation.value;
    if (searchValidation.error) {
      req.flash('error', searchValidation.error);
    }
    const role = req.query.role || 'all';
    
    const where = {};
    
    if (search) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${search}%` } },
        { email: { [Op.iLike]: `%${search}%` } }
      ];
    }
    
    if (role !== 'all') {
      where.role = role;
    }
    
    const { count, rows: users } = await User.findAndCountAll({
      where,
      attributes: { exclude: ['password_hash'] },
      order: [['createdAt', 'DESC']],
      limit,
      offset
    });
    
    const currentAdminCount = await User.countAdmins();

    const usersWithStats = await Promise.all(
      users.map(async (user) => {
        const booksCount = await UserBook.count({ where: { user_id: user.id } });
        const reviewsCount = await Review.count({ where: { user_id: user.id } });
        const approvedReviewsCount = await Review.count({ where: { user_id: user.id, is_moderated: true } });
        const forumPostsCount = await ForumPost.count({ where: { user_id: user.id } });
        const stats = { booksCount, reviewsCount, approvedReviewsCount, forumPostsCount };

        return {
          ...user.toJSON(),
          ...stats,
          adminEligibility: getAdminEligibility(user, stats, currentAdminCount),
          moderatorEligibility: getModeratorEligibility(user, stats)
        };
      })
    );
    
    const roleStats = await User.findAll({
      attributes: ['role', [sequelize.fn('COUNT', sequelize.col('role')), 'count']],
      group: ['role']
    });
    
    res.render('admin/users/index', {
      title: 'Управление пользователями',
      layout: 'layouts/admin',
      currentPage: 'users',
      users: usersWithStats,
      roleStats,
      adminPolicy: ADMIN_POLICY,
      moderatorPolicy: MODERATOR_POLICY,
      currentAdminCount,
      search,
      currentRole: role,
      currentPageNum: page,
      totalPages: Math.ceil(count / limit),
      totalUsers: count,
      errors: [],
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке пользователей:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    const userId = req.params.id;
    const { role } = req.body;

    const allowedRoles = ['user', 'moderator', 'admin'];
    if (!allowedRoles.includes(role)) {
      return sendRoleError(req, res, 'Недопустимая роль');
    }

    if (userId == req.session.user.id && role !== 'admin') {
      return sendRoleError(req, res, 'Вы не можете понизить свою роль');
    }

    const user = await User.findByPk(userId);

    if (!user) {
      return sendRoleError(req, res, 'Пользователь не найден', 404);
    }

    let adminAppointmentReason = null;
    let moderatorAppointmentReason = null;

    if (role === 'moderator' && user.role !== 'moderator' && user.role !== 'admin') {
      const { normalizedReason, error: reasonError } = validateModeratorAppointmentReason(req.body.reason);

      if (reasonError) {
        return sendRoleError(req, res, reasonError);
      }

      moderatorAppointmentReason = normalizedReason;
      const stats = {
        booksCount: await UserBook.count({ where: { user_id: user.id } }),
        reviewsCount: await Review.count({ where: { user_id: user.id } }),
        approvedReviewsCount: await Review.count({ where: { user_id: user.id, is_moderated: true } }),
        forumPostsCount: await ForumPost.count({ where: { user_id: user.id } })
      };
      const eligibility = getModeratorEligibility(user, stats);

      if (!eligibility.canBeModerator) {
        return sendRoleError(req, res, `Нельзя назначить модератора: ${eligibility.summary}.`);
      }
    }

    if (role === 'admin' && user.role !== 'admin') {
      const { normalizedReason, error: reasonError } = validateAdminAppointmentReason(req.body.reason);

      if (reasonError) {
        return sendRoleError(req, res, reasonError);
      }

      adminAppointmentReason = normalizedReason;
      const currentAdminCount = await User.countAdmins();

      if (currentAdminCount >= ADMIN_POLICY.maxAdmins) {
        return sendRoleError(
          req,
          res,
          `Нельзя назначить администратора: лимит ${ADMIN_POLICY.maxAdmins} администраторов уже достигнут`
        );
      }

      const stats = {
        booksCount: await UserBook.count({ where: { user_id: user.id } }),
        reviewsCount: await Review.count({ where: { user_id: user.id } }),
        approvedReviewsCount: await Review.count({ where: { user_id: user.id, is_moderated: true } }),
        forumPostsCount: await ForumPost.count({ where: { user_id: user.id } })
      };
      const eligibility = getAdminEligibility(user, stats, currentAdminCount);

      if (!eligibility.canBeAdmin) {
        return sendRoleError(
          req,
          res,
          `Нельзя назначить администратора: ${eligibility.summary}. Администратор должен быть проверенным активным участником сообщества.`
        );
      }
    }

    const updateData = { role };

    if (role === 'moderator' && user.role !== 'moderator' && user.role !== 'admin') {
      const { normalizedReason, error: reasonError } = validateModeratorAppointmentReason(req.body.reason);

      if (reasonError) {
        return sendRoleError(req, res, reasonError);
      }

      moderatorAppointmentReason = normalizedReason;
      const stats = {
        booksCount: await UserBook.count({ where: { user_id: user.id } }),
        reviewsCount: await Review.count({ where: { user_id: user.id } }),
        approvedReviewsCount: await Review.count({ where: { user_id: user.id, is_moderated: true } }),
        forumPostsCount: await ForumPost.count({ where: { user_id: user.id } })
      };
      const eligibility = getModeratorEligibility(user, stats);

      if (!eligibility.canBeModerator) {
        return sendRoleError(req, res, `Нельзя назначить модератора: ${eligibility.summary}.`);
      }
    }

    if (role === 'admin' && user.role !== 'admin') {
      updateData.admin_appointed_at = new Date();
      updateData.admin_appointed_by = req.session.user.id;
      updateData.admin_appointment_reason = adminAppointmentReason;
    }

    if (role !== 'admin') {
      updateData.admin_appointed_at = null;
      updateData.admin_appointed_by = null;
      updateData.admin_appointment_reason = null;
    }

    await user.update(updateData);

    const roleLabels = {
      user: 'пользователь',
      moderator: 'модератор',
      admin: 'администратор'
    };
    return sendRoleSuccess(req, res, `Роль пользователя ${user.name} изменена на «${roleLabels[role]}»`);

  } catch (error) {
    console.error('Ошибка при изменении роли:', error);

    if (error.message === User.getMaxAdminsErrorMessage()) {
      return sendRoleError(req, res, error.message);
    }

    return sendRoleError(req, res, 'Произошла ошибка');
  }
};

exports.toggleUserBlock = async (req, res) => {
  try {
    const userId = req.params.id;
    
    if (userId == req.session.user.id) {
      req.flash('error', 'Вы не можете заблокировать самого себя');
      return res.redirect('/admin/users');
    }
    
    const user = await User.findByPk(userId);
    
    if (!user) {
      req.flash('error', 'Пользователь не найдена');
      return res.redirect('/admin/users');
    }
    
    await user.update({ 
      isBlocked: user.isBlocked ? false : true 
    });
    
    const action = user.isBlocked ? 'заблокирован' : 'разблокирован';
    req.flash('success', `Пользователь ${user.name} ${action}`);
    res.redirect('/admin/users');
    
  } catch (error) {
    console.error('Ошибка при блокировке пользователя:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/users');
  }
};

exports.getGenres = async (req, res) => {
  try {
    const genres = await Genre.findAll({
      order: [['name', 'ASC']]
    });
    
    const genresWithStats = await Promise.all(
      genres.map(async (genre) => {
        const booksCount = await Book.count({ where: { genre_id: genre.id } });
        return {
          ...genre.toJSON(),
          booksCount
        };
      })
    );
    
    res.render('admin/genres/index', {
      title: 'Управление жанрами',
      layout: 'layouts/admin',
      currentPage: 'genres',
      genres: genresWithStats,
      errors: [],
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке жанров:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

exports.addGenre = async (req, res) => {
  try {
    const nameValidation = validatePlainText(req.body.name, 'Название жанра', { required: true, min: 2, max: 80 });
    const name = nameValidation.value;
    
    if (nameValidation.error) {
      req.flash('error', nameValidation.error);
      return res.redirect('/admin/genres');
    }
    
    const existingGenre = await Genre.findOne({ where: { name } });
    
    if (existingGenre) {
      req.flash('error', 'Такой жанр уже существует');
      return res.redirect('/admin/genres');
    }
    
    await Genre.create({ name });
    
    req.flash('success', 'Жанр успешно добавлен');
    res.redirect('/admin/genres');
    
  } catch (error) {
    console.error('Ошибка при добавлении жанра:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/genres');
  }
};

exports.editGenre = async (req, res) => {
  try {
    const genreId = req.params.id;
    const nameValidation = validatePlainText(req.body.name, 'Название жанра', { required: true, min: 2, max: 80 });
    const name = nameValidation.value;
    
    const genre = await Genre.findByPk(genreId);
    
    if (!genre) {
      req.flash('error', 'Жанр не найден');
      return res.redirect('/admin/genres');
    }
    
    if (nameValidation.error) {
      req.flash('error', nameValidation.error);
      return res.redirect('/admin/genres');
    }
    
    const existingGenre = await Genre.findOne({ 
      where: { 
        name,
        id: { [Op.ne]: genreId }
      } 
    });
    
    if (existingGenre) {
      req.flash('error', 'Жанр с таким названием уже существует');
      return res.redirect('/admin/genres');
    }
    
    await genre.update({ name });
    
    req.flash('success', 'Жанр успешно обновлён');
    res.redirect('/admin/genres');
    
  } catch (error) {
    console.error('Ошибка при редактировании жанра:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/genres');
  }
};

exports.deleteGenre = async (req, res) => {
   const transaction = await sequelize.transaction();

  try {
    const genreId = req.params.id;
    
    const replacementGenreId = req.body.replacement_genre_id || null;

    const genre = await Genre.findByPk(genreId, { transaction });
    
    if (!genre) {
      await transaction.rollback();
      req.flash('error', 'Жанр не найден');
      return res.redirect('/admin/genres');
    }
    
    const booksCount = await Book.count({ where: { genre_id: genreId }, transaction });
    let replacementGenre = null;

    if (booksCount > 0) {
      if (!replacementGenreId || String(replacementGenreId) === String(genreId)) {
        await transaction.rollback();
        req.flash('error', 'Перед удалением жанра с книгами выберите другой жанр для переноса книг');
        return res.redirect('/admin/genres');
      }

      replacementGenre = await Genre.findByPk(replacementGenreId, { transaction });

      if (!replacementGenre || String(replacementGenre.id) === String(genreId)) {
        await transaction.rollback();
        req.flash('error', 'Жанр для переноса книг не найден');
        return res.redirect('/admin/genres');
      }

      await Book.update(
        { genre_id: replacementGenre.id },
        { where: { genre_id: genreId }, transaction }
      );
    }

    await genre.destroy({ transaction });
    await transaction.commit();

    if (booksCount > 0) {
      req.flash('success', `Жанр «${genre.name}» удалён, ${booksCount} книг перенесено в жанр «${replacementGenre.name}»`);
    } else {
      req.flash('success', 'Жанр успешно удалён');
    }
    res.redirect('/admin/genres');
    
  } catch (error) {
    console.error('Ошибка при удалении жанра:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/genres');
  }
};

exports.getReviews = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 3;
    const offset = (page - 1) * limit;
    const status = req.query.status || 'all';
    
    const where = {};
    
    if (status === 'pending') {
      where.is_moderated = false;
    } else if (status === 'moderated') {
      where.is_moderated = true;
    }
    
    const { count, rows: reviews } = await Review.findAndCountAll({
      where,
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        { model: Book, as: 'book', attributes: ['id', 'title', 'author', 'cover_image', 'cover_public_id'] }
      ],
      order: [['createdAt', 'DESC']],
      limit,
      offset
    });
    
    res.render('admin/reviews/index', {
      title: 'Модерация рецензий',
      layout: 'layouts/admin',
      currentPage: 'reviews',
      reviews,
      status,
      currentPageNum: page,
      totalPages: Math.ceil(count / limit),
      totalReviews: count,
      errors: [],
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке рецензий:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

exports.approveReview = async (req, res) => {
  try {
    const reviewId = req.params.id;
    
    const review = await Review.findByPk(reviewId);
    
    if (!review) {
      req.flash('error', 'Рецензия не найдена');
      return res.redirect('/admin/reviews');
    }
    
    await review.update({ is_moderated: true });
    
    await notificationService.reviewModerated(review.id, true);

    req.flash('success', 'Рецензия одобрена');
    res.redirect('/admin/reviews');
    
  } catch (error) {
    console.error('Ошибка при одобрении рецензии:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/reviews');
  }
};

exports.deleteReview = async (req, res) => {
  try {
    const reviewId = req.params.id;
    
    const review = await Review.findByPk(reviewId);
    
    if (!review) {
      req.flash('error', 'Рецензия не найдена');
      return res.redirect('/admin/reviews');
    }
    
    await notificationService.reviewModerated(review.id, false);

    await review.destroy();

    req.flash('success', 'Рецензия отклонена');
    res.redirect('/admin/reviews');
    
  } catch (error) {
    console.error('Ошибка при удалении рецензии:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/reviews');
  }
};

exports.getStatistics = async (req, res) => {
  try {
    const totalUsers = await User.count();
    const totalBooks = await Book.count();
    const totalReviews = await Review.count();
    const totalGenres = await Genre.count();
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const newUsersToday = await User.count({
      where: { createdAt: { [Op.gte]: today } }
    });
    
    const newBooksToday = await Book.count({
      where: { createdAt: { [Op.gte]: today } }
    });
    
    const newReviewsToday = await Review.count({
      where: { createdAt: { [Op.gte]: today } }
    });
    
    const topBooks = await Book.findAll({
      attributes: ['id', 'title', 'author', 'cover_image', 'views_count'],
      order: [['views_count', 'DESC']],
      limit: 10
    });
    
    // Денормализованные рейтинги (Book.average_rating / approved_reviews_count) — без raw-агрегаций.
    const topRatedRows = await Book.findAll({
      where: { approved_reviews_count: { [Op.gte]: 3 } },
      attributes: ['id', 'title', 'author', 'cover_image', 'average_rating', 'approved_reviews_count'],
      order: [['average_rating', 'DESC'], ['approved_reviews_count', 'DESC']],
      limit: 10
    });

    const topRatedBooks = topRatedRows.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      cover_image: b.cover_image,
      avg_rating: Number(b.average_rating || 0).toFixed(1),
      reviews_count: b.approved_reviews_count
    }));
    
    const topUsers = await sequelize.query(`
      SELECT 
        u.id,
        u.name,
        u.avatar,
        COUNT(r.id) as reviews_count
      FROM "Users" u
      LEFT JOIN "Reviews" r ON u.id = r.user_id
      GROUP BY u.id
      ORDER BY reviews_count DESC
      LIMIT 10
    `, { type: sequelize.QueryTypes.SELECT });
    
    const popularGenres = await sequelize.query(`
      SELECT 
        g.id,
        g.name,
        COUNT(b.id) as books_count
      FROM "Genres" g
      LEFT JOIN "Books" b ON g.id = b.genre_id
      GROUP BY g.id
      ORDER BY books_count DESC
      LIMIT 5
    `, { type: sequelize.QueryTypes.SELECT });
    
    // Добавляем URL обложек для topBooks
    const topBooksWithUrls = topBooks.map(book => ({
      ...book.toJSON(),
      coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
    }));
    
    res.render('admin/statistics', {
      title: 'Статистика',
      layout: 'layouts/admin',
      currentPage: 'statistics',
      stats: {
        totalUsers,
        totalBooks,
        totalReviews,
        totalGenres,
        newUsersToday,
        newBooksToday,
        newReviewsToday
      },
      topBooks: topBooksWithUrls,
      topRatedBooks,
      topUsers,
      popularGenres,
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке статистики:', error);
    req.flash('error', 'Произошла ошибка при загрузке статистики');
    res.redirect('/admin');
  }
};

exports.getEmailChangeRequests = async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const where = ['pending', 'approved', 'rejected'].includes(status) ? { status } : {};
    const requests = await EmailChangeRequest.findAll({
      where,
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'email'] },
        { model: User, as: 'resolver', attributes: ['id', 'name'] }
      ],
      order: [['createdAt', 'DESC']]
    });

    res.render('admin/email-change-requests', {
      title: 'Запросы на смену email',
      layout: 'layouts/admin',
      currentPage: 'email-change-requests',
      requests,
      currentStatus: status,
      user: req.session.user
    });
  } catch (error) {
    console.error('Ошибка при загрузке запросов на смену email:', error);
    req.flash('error', 'Не удалось загрузить запросы');
    res.redirect('/admin');
  }
};

exports.resolveEmailChangeRequest = async (req, res) => {
  try {
    const requestItem = await EmailChangeRequest.findByPk(req.params.id, { include: [{ model: User, as: 'user' }] });
    if (!requestItem || requestItem.status !== 'pending') {
      req.flash('error', 'Запрос не найден или уже обработан');
      return res.redirect('/admin/email-change-requests');
    }

    const action = req.body.action === 'approve' ? 'approved' : 'rejected';
    const noteValidation = validatePlainText(req.body.admin_note, 'Комментарий администратора', { max: 1000 });

    if (noteValidation.error) {
      req.flash('error', noteValidation.error);
      return res.redirect('/admin/email-change-requests');
    }

    if (action === 'approved') {
      const exists = await User.findOne({ where: { email: requestItem.new_email } });
      if (exists && exists.id !== requestItem.user_id) {
        req.flash('error', 'Невозможно подтвердить: email уже занят');
        return res.redirect('/admin/email-change-requests');
      }

      await requestItem.user.update({ email: requestItem.new_email });
    }

    await requestItem.update({
      status: action,
      admin_note: noteValidation.value || null,
      resolved_by: req.session.user.id,
      resolved_at: new Date()
    });

    await notificationService.create(
      requestItem.user_id,
      'system',
      action === 'approved' ? 'Смена email одобрена' : 'Смена email отклонена',
      action === 'approved'
        ? 'Администратор одобрил ваш запрос на смену email. Проверьте данные профиля.'
        : 'Администратор отклонил ваш запрос на смену email. Проверьте комментарий и отправьте новый запрос при необходимости.',
      '/profile',
      { request_id: requestItem.id, status: action }
    );

    req.flash('success', action === 'approved' ? 'Запрос одобрен, email пользователя обновлён' : 'Запрос отклонён');
    res.redirect('/admin/email-change-requests');
  } catch (error) {
    console.error('Ошибка обработки запроса на смену email:', error);
    req.flash('error', 'Не удалось обработать запрос');
    res.redirect('/admin/email-change-requests');
  }
};

// ===== Фаза E: жалобы на пользователей =====
exports.getReports = async (req, res) => {
  try {
    const statusFilter = ['pending', 'resolved', 'rejected'].includes(req.query.status)
      ? req.query.status
      : 'pending';

    const reports = await UserReport.findAll({
      where: { status: statusFilter },
      include: [
        { model: User, as: 'reporter', attributes: ['id', 'name', 'avatar', 'avatar_public_id', 'isBlocked'] },
        { model: User, as: 'reportedUser', attributes: ['id', 'name', 'avatar', 'avatar_public_id', 'isBlocked', 'role'] }
      ],
      order: [['createdAt', 'DESC']],
      limit: 100
    });

    const pendingCount = await UserReport.count({ where: { status: 'pending' } });

    res.render('admin/reports', {
      title: 'Жалобы на пользователей',
      reports: reports.map((report) => ({
        ...report.toJSON(),
        reporter: decorateUserCard(report.reporter),
        reportedUser: decorateUserCard(report.reportedUser)
      })),
      statusFilter,
      pendingCount
    });
  } catch (error) {
    console.error('Ошибка при загрузке жалоб:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

function decorateUserCard(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    isBlocked: user.isBlocked,
    role: user.role,
    avatarUrl: require('../utils/imageUrls').getAvatarUrl(user.avatar, user.avatar_public_id)
  };
}

exports.resolveReport = async (req, res) => {
  try {
    const reportId = parseInt(req.params.id, 10);
    const { action, admin_note } = req.body;

    if (!['resolved', 'rejected'].includes(action)) {
      req.flash('error', 'Некорректное действие');
      return res.redirect('/admin/reports');
    }

    const report = await UserReport.findByPk(reportId);
    if (!report) {
      req.flash('error', 'Жалоба не найдена');
      return res.redirect('/admin/reports');
    }

    await report.update({ status: action, admin_note: admin_note || null });

    await notificationService.create(
      report.reporter_id,
      'system',
      'Жалоба рассмотрена',
      action === 'resolved'
        ? 'Ваша жалоба рассмотрена, к нарушителю приняты меры. Спасибо за бдительность!'
        : 'Ваша жалоба рассмотрена — нарушений не выявлено.',
      '/messages'
    );

    req.flash('success', 'Жалоба обработана');
    res.redirect(`/admin/reports?status=${action}`);
  } catch (error) {
    console.error('Ошибка обработки жалобы:', error);
    req.flash('error', 'Не удалось обработать жалобу');
    res.redirect('/admin/reports');
  }
};

// ===== Фаза E: тикеты поддержки =====
exports.getSupportTickets = async (req, res) => {
  try {
    const statusFilter = ['all', 'pending', 'in_progress', 'resolved', 'rejected'].includes(req.query.status)
      ? req.query.status
      : 'all';

    const where = statusFilter === 'all' ? {} : { status: statusFilter };
    const tickets = await SupportTicket.findAll({
      where,
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email', 'avatar', 'avatar_public_id'] }],
      order: [['createdAt', 'DESC']],
      limit: 100
    });

    const pendingCount = await SupportTicket.count({ where: { status: 'pending' } });

    res.render('admin/support', {
      title: 'Поддержка',
      tickets: tickets.map((ticket) => ({
        ...ticket.toJSON(),
        user: decorateUserCard(ticket.user)
      })),
      statusFilter,
      pendingCount
    });
  } catch (error) {
    console.error('Ошибка при загрузке тикетов:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

exports.resolveSupportTicket = async (req, res) => {
  try {
    const ticketId = parseInt(req.params.id, 10);
    const { status, admin_reply } = req.body;

    if (!['in_progress', 'resolved', 'rejected'].includes(status)) {
      req.flash('error', 'Некорректный статус');
      return res.redirect('/admin/support');
    }

    const ticket = await SupportTicket.findByPk(ticketId);
    if (!ticket) {
      req.flash('error', 'Тикет не найден');
      return res.redirect('/admin/support');
    }

    await ticket.update({
      status,
      admin_reply: admin_reply && admin_reply.trim() ? admin_reply.trim() : ticket.admin_reply,
      resolved_by: req.session.user.id,
      resolved_at: status === 'resolved' || status === 'rejected' ? new Date() : null
    });

    if (status === 'resolved' || status === 'rejected') {
      await notificationService.create(
        ticket.user_id,
        'support_reply',
        status === 'resolved' ? 'Ответ поддержки' : 'Обращение отклонено',
        (admin_reply && admin_reply.trim() ? admin_reply.trim() : 'Ваше обращение обработано.') + ' Подробности — на странице поддержки.',
        '/support'
      );
    }

    req.flash('success', 'Тикет обновлён');
    res.redirect('/admin/support');
  } catch (error) {
    console.error('Ошибка обработки тикета:', error);
    req.flash('error', 'Не удалось обновить тикет');
    res.redirect('/admin/support');
  }
};

// ===== Фаза E: авторы =====
exports.getAuthorsAdmin = async (req, res) => {
  try {
    const authors = await Author.findAll({
      order: [['name', 'ASC']],
      include: [{ model: Book, as: 'books', attributes: ['id'] }]
    });

    res.render('admin/authors', {
      title: 'Авторы',
      authors: authors.map((author) => ({
        id: author.id,
        name: author.name,
        slug: author.slug,
        bio: author.bio,
        booksCount: (author.books || []).length
      })),
      editAuthor: req.query.edit ? authors.find((a) => a.id === parseInt(req.query.edit, 10)) || null : null
    });
  } catch (error) {
    console.error('Ошибка при загрузке авторов (админ):', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

exports.updateAuthor = async (req, res) => {
  try {
    const authorId = parseInt(req.params.id, 10);
    const { name, bio } = req.body;

    const author = await Author.findByPk(authorId);
    if (!author) {
      req.flash('error', 'Автор не найден');
      return res.redirect('/admin/authors');
    }

    if (!name || name.trim().length < 2 || name.trim().length > 100) {
      req.flash('error', 'Имя автора: от 2 до 100 символов');
      return res.redirect(`/admin/authors?edit=${authorId}`);
    }

    await author.update({ name: name.trim(), bio: bio && bio.trim() ? bio.trim() : null });
    req.flash('success', 'Автор обновлён');
    res.redirect('/admin/authors');
  } catch (error) {
    console.error('Ошибка обновления автора:', error);
    req.flash('error', 'Не удалось обновить автора (возможно, имя уже занято)');
    res.redirect('/admin/authors');
  }
};

// ===== Фаза E: подборки =====
exports.getCollectionsAdmin = async (req, res) => {
  try {
    const collections = await Collection.findAll({
      order: [['sort_order', 'ASC'], ['createdAt', 'DESC']]
    });

    // Считаем книги подборок отдельно (pg-mem не переваривает joined hasMany с ограниченными атрибутами)
    const counts = {};
    for (const collection of collections) {
      counts[collection.id] = await CollectionBook.count({ where: { collection_id: collection.id } });
    }

    res.render('admin/collections/index', {
      title: 'Подборки',
      collections: collections.map((collection) => ({
        ...collection.toJSON(),
        booksCount: counts[collection.id] || 0
      }))
    });
  } catch (error) {
    console.error('Ошибка при загрузке подборок (админ):', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin');
  }
};

exports.getNewCollection = async (req, res) => {
  res.render('admin/collections/form', {
    title: 'Новая подборка',
    collection: null,
    formData: null
  });
};

function slugifyCollection(title) {
  const slugify = require('slugify');
  let slug = slugify(title, { lower: true, locale: 'ru', strict: true });
  if (!slug) slug = 'collection';
  return slug.slice(0, 130);
}

exports.postNewCollection = async (req, res) => {
  try {
    const { title, slug, description, icon, is_published, sort_order } = req.body;

    if (!title || title.trim().length < 3 || title.trim().length > 120) {
      req.flash('error', 'Название подборки: от 3 до 120 символов');
      return res.redirect('/admin/collections/new');
    }

    const finalSlug = (slug && slug.trim()) || slugifyCollection(title.trim());
    const exists = await Collection.findOne({ where: { slug: finalSlug } });
    if (exists) {
      req.flash('error', 'Подборка с таким адресом уже существует');
      return res.redirect('/admin/collections/new');
    }

    const collection = await Collection.create({
      title: title.trim(),
      slug: finalSlug,
      description: description && description.trim() ? description.trim() : null,
      icon: icon && icon.trim() ? icon.trim() : 'fa-layer-group',
      is_published: is_published === 'on',
      sort_order: parseInt(sort_order, 10) || 0
    });

    req.flash('success', 'Подборка создана — добавьте книги');
    res.redirect(`/admin/collections/${collection.id}/edit`);
  } catch (error) {
    console.error('Ошибка создания подборки:', error);
    req.flash('error', 'Не удалось создать подборку');
    res.redirect('/admin/collections/new');
  }
};

exports.getEditCollection = async (req, res) => {
  try {
    const collection = await Collection.findByPk(parseInt(req.params.id, 10), {
      include: [{
        model: CollectionBook,
        as: 'items',
        include: [{
          model: Book,
          as: 'book',
          include: [{ model: Author, as: 'authorProfile', attributes: ['id'] }]
        }]
      }]
    });

    if (!collection) {
      req.flash('error', 'Подборка не найдена');
      return res.redirect('/admin/collections');
    }

    const allBooks = await Book.findAll({
      attributes: ['id', 'title', 'author'],
      order: [['title', 'ASC']]
    });

    const items = (collection.items || []).slice().sort((a, b) => a.position - b.position);

    res.render('admin/collections/edit', {
      title: `Подборка: ${collection.title}`,
      collection: { ...collection.toJSON(), items },
      allBooks
    });
  } catch (error) {
    console.error('Ошибка при загрузке подборки (админ):', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/admin/collections');
  }
};

exports.postEditCollection = async (req, res) => {
  try {
    const collection = await Collection.findByPk(parseInt(req.params.id, 10));
    if (!collection) {
      req.flash('error', 'Подборка не найдена');
      return res.redirect('/admin/collections');
    }

    const { title, slug, description, icon, is_published, sort_order } = req.body;

    if (!title || title.trim().length < 3 || title.trim().length > 120) {
      req.flash('error', 'Название подборки: от 3 до 120 символов');
      return res.redirect(`/admin/collections/${collection.id}/edit`);
    }

    const finalSlug = (slug && slug.trim()) || slugifyCollection(title.trim());
    const slugOwner = await Collection.findOne({ where: { slug: finalSlug } });
    if (slugOwner && slugOwner.id !== collection.id) {
      req.flash('error', 'Подборка с таким адресом уже существует');
      return res.redirect(`/admin/collections/${collection.id}/edit`);
    }

    await collection.update({
      title: title.trim(),
      slug: finalSlug,
      description: description && description.trim() ? description.trim() : null,
      icon: icon && icon.trim() ? icon.trim() : 'fa-layer-group',
      is_published: is_published === 'on',
      sort_order: parseInt(sort_order, 10) || 0
    });

    req.flash('success', 'Подборка обновлена');
    res.redirect(`/admin/collections/${collection.id}/edit`);
  } catch (error) {
    console.error('Ошибка обновления подборки:', error);
    req.flash('error', 'Не удалось обновить подборку');
    res.redirect('/admin/collections');
  }
};

exports.postCollectionAddBook = async (req, res) => {
  try {
    const collection = await Collection.findByPk(parseInt(req.params.id, 10));
    if (!collection) {
      req.flash('error', 'Подборка не найдена');
      return res.redirect('/admin/collections');
    }

    const bookId = parseInt(req.body.book_id, 10);
    const book = await Book.findByPk(bookId);
    if (!book) {
      req.flash('error', 'Книга не найдена');
      return res.redirect(`/admin/collections/${collection.id}/edit`);
    }

    const already = await CollectionBook.findOne({ where: { collection_id: collection.id, book_id: bookId } });
    if (already) {
      req.flash('error', 'Эта книга уже в подборке');
      return res.redirect(`/admin/collections/${collection.id}/edit`);
    }

    const maxPosition = await CollectionBook.max('position', { where: { collection_id: collection.id } });
    await CollectionBook.create({
      collection_id: collection.id,
      book_id: bookId,
      position: (maxPosition || 0) + 1,
      note: req.body.note && req.body.note.trim() ? req.body.note.trim() : null
    });

    req.flash('success', 'Книга добавлена в подборку');
    res.redirect(`/admin/collections/${collection.id}/edit`);
  } catch (error) {
    console.error('Ошибка добавления книги в подборку:', error);
    req.flash('error', 'Не удалось добавить книгу');
    res.redirect('/admin/collections');
  }
};

exports.postCollectionUpdatePositions = async (req, res) => {
  try {
    const collectionId = parseInt(req.params.id, 10);
    const items = await CollectionBook.findAll({ where: { collection_id: collectionId } });

    for (const item of items) {
      const raw = req.body[`position_${item.book_id}`];
      const position = parseInt(raw, 10);
      if (!Number.isNaN(position) && position !== item.position) {
        await item.update({ position });
      }
      const noteRaw = req.body[`note_${item.book_id}`];
      if (noteRaw !== undefined && (noteRaw || '') !== (item.note || '')) {
        await item.update({ note: noteRaw && noteRaw.trim() ? noteRaw.trim() : null });
      }
    }

    req.flash('success', 'Порядок обновлён');
    res.redirect(`/admin/collections/${collectionId}/edit`);
  } catch (error) {
    console.error('Ошибка обновления порядка:', error);
    req.flash('error', 'Не удалось обновить порядок');
    res.redirect('/admin/collections');
  }
};

exports.postCollectionRemoveBook = async (req, res) => {
  try {
    const collectionId = parseInt(req.params.id, 10);
    const bookId = parseInt(req.params.bookId, 10);

    await CollectionBook.destroy({ where: { collection_id: collectionId, book_id: bookId } });
    req.flash('success', 'Книга убрана из подборки');
    res.redirect(`/admin/collections/${collectionId}/edit`);
  } catch (error) {
    console.error('Ошибка удаления книги из подборки:', error);
    req.flash('error', 'Не удалось убрать книгу');
    res.redirect('/admin/collections');
  }
};

exports.postDeleteCollection = async (req, res) => {
  try {
    const collection = await Collection.findByPk(parseInt(req.params.id, 10));
    if (!collection) {
      req.flash('error', 'Подборка не найдена');
      return res.redirect('/admin/collections');
    }

    await CollectionBook.destroy({ where: { collection_id: collection.id } });
    await collection.destroy();

    req.flash('success', 'Подборка удалена');
    res.redirect('/admin/collections');
  } catch (error) {
    console.error('Ошибка удаления подборки:', error);
    req.flash('error', 'Не удалось удалить подборку');
    res.redirect('/admin/collections');
  }
};
