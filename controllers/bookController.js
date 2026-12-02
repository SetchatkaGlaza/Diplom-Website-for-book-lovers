const { Book, Genre, Review, User, UserBook, ReviewLike, BookDiscussion, BookDiscussionLike, ForumTopic, sequelize } = require('../models');
const { Op } = require('sequelize'); // Операторы для сложных запросов
const { getAvatarUrl, getCoverUrl } = require('../utils/imageUrls');
const { validateSearchQuery } = require('../utils/validators');

const BOOKS_PER_PAGE = 12;
const BOOKS_PER_PAGE_TABLET = 10;
const BOOKS_PER_PAGE_MOBILE = 8;
const REVIEWS_PER_BOOK_PAGE = 3;
const FALLBACK_MIN_YEAR = 1000;
const CURRENT_YEAR = new Date().getFullYear();

const getSingleQueryValue = (value, fallback = '') => {
  if (Array.isArray(value)) {
    return value.find((item) => item !== undefined && item !== null && item !== '') || fallback;
  }

  return value || fallback;
};

const titleSortExpression = `regexp_replace(btrim(lower("Book"."title")), '^[^0-9a-zа-яё]+', '')`;
const authorSortExpression = `regexp_replace(btrim(lower("Book"."author")), '^[^0-9a-zа-яё]+', '')`;

const titleSortGroup = sequelize.literal(`CASE
  WHEN ${titleSortExpression} ~ '^[а-яё]' THEN 1
  WHEN ${titleSortExpression} ~ '^[a-z]' THEN 2
  WHEN ${titleSortExpression} ~ '^[0-9]' THEN 3
  ELSE 4
END`);
const normalizedTitleSort = sequelize.literal(`replace(${titleSortExpression}, 'ё', 'е')`);
const normalizedAuthorSort = sequelize.literal(`replace(${authorSortExpression}, 'ё', 'е')`);


const SORT_OPTIONS = {
  newest: [['createdAt', 'DESC'], ['id', 'DESC']],
  popular: [['views_count', 'DESC'], ['createdAt', 'DESC'], ['id', 'DESC']],
  title_asc: [[titleSortGroup, 'ASC'], [normalizedTitleSort, 'ASC'], [normalizedAuthorSort, 'ASC'], ['id', 'ASC']],
  title_desc: [[titleSortGroup, 'ASC'], [normalizedTitleSort, 'DESC'], [normalizedAuthorSort, 'DESC'], ['id', 'DESC']],
  year_desc: [['year', 'DESC NULLS LAST'], ['createdAt', 'DESC'], ['id', 'DESC']],
  year_asc: [['year', 'ASC NULLS LAST'], ['createdAt', 'DESC'], ['id', 'DESC']],
  rating: [['average_rating', 'DESC'], ['approved_reviews_count', 'DESC'], ['createdAt', 'DESC'], ['id', 'DESC']]
};

exports.getCatalog = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const userAgent = req.get('user-agent') || '';
    const isMobile = /iphone|ipod|android.+mobile|windows phone|blackberry/i.test(userAgent);
    const isTablet = /ipad|tablet|android(?!.*mobile)/i.test(userAgent);

    let limit = BOOKS_PER_PAGE;
    if (isMobile) {
      limit = BOOKS_PER_PAGE_MOBILE;
    } else if (isTablet) {
      limit = BOOKS_PER_PAGE_TABLET;
    }

    if (req.query.perPage) {
      const requestedLimit = parseInt(req.query.perPage, 10);
      if (!Number.isNaN(requestedLimit) && requestedLimit >= 4 && requestedLimit <= BOOKS_PER_PAGE) {
        limit = requestedLimit;
      }
    }

    const offset = (page - 1) * limit;
    const sort = getSingleQueryValue(req.query.sort, 'newest');
    const selectedSort = SORT_OPTIONS[sort] ? sort : 'newest';
    const oldestBookYearRaw = await Book.min('year', {
      where: {
        year: { [Op.ne]: null }
      }
    });
    const minCatalogYear = Number.isFinite(Number(oldestBookYearRaw))
      ? Number(oldestBookYearRaw)
      : FALLBACK_MIN_YEAR;
    const filterWarnings = [];

    const filters = {};
    const filtersForView = {};

    const genre = getSingleQueryValue(req.query.genre);
    if (genre) {
      filters.genre_id = genre;
      filtersForView.genre = genre;
    }

    const authorValidation = validateSearchQuery(getSingleQueryValue(req.query.author), 'Фильтр автора');
    if (authorValidation.error) {
      filterWarnings.push(authorValidation.error);
    }
    const author = authorValidation.error ? '' : authorValidation.value;
    if (author) {
      filters.author = { [Op.iLike]: `%${author}%` };
      filtersForView.author = author;
    }

    const yearFromRaw = getSingleQueryValue(req.query.year_from);
    const yearToRaw = getSingleQueryValue(req.query.year_to);
    let yearFrom = parseInt(yearFromRaw, 10);
    let yearTo = parseInt(yearToRaw, 10);

    if (!Number.isNaN(yearFrom) && yearFrom < minCatalogYear) {
      filterWarnings.push(`Минимальный год в каталоге – ${minCatalogYear}. Поиск начат с этого года.`);
      yearFrom = minCatalogYear;
    }

    if (!Number.isNaN(yearTo) && yearTo < minCatalogYear) {
      filterWarnings.push(`Год «до» не может быть меньше ${minCatalogYear}. Значение скорректировано.`);
      yearTo = minCatalogYear;
    }

    if (!Number.isNaN(yearFrom) && !Number.isNaN(yearTo) && yearFrom > yearTo) {
      filterWarnings.push('Год «от» был больше года «до», поэтому значения поменяны местами.');
      [yearFrom, yearTo] = [yearTo, yearFrom];
    }

    if (!Number.isNaN(yearFrom) || !Number.isNaN(yearTo)) {
      filters.year = {};
      if (!Number.isNaN(yearFrom)) {
        filters.year[Op.gte] = yearFrom;
        filtersForView.year_from = String(yearFrom);
      }
      if (!Number.isNaN(yearTo)) {
        filters.year[Op.lte] = yearTo;
        filtersForView.year_to = String(yearTo);
      }
    }

    const searchValidation = validateSearchQuery(getSingleQueryValue(req.query.search), 'Поисковый запрос');
    if (searchValidation.error) {
      filterWarnings.push(searchValidation.error);
    }
    const search = searchValidation.error ? '' : searchValidation.value;
    if (search) {
      filters[Op.or] = [
        { title: { [Op.iLike]: `%${search}%` } },
        { author: { [Op.iLike]: `%${search}%` } }
      ];
      filtersForView.search = search;
    }

    const hasActiveFilters = Object.keys(filtersForView).length > 0;

    const { count, rows: books } = await Book.findAndCountAll({
      where: filters,
      // average_rating и approved_reviews_count — реальные колонки Book,
      // пересчитываются централизованно (services/bookStats): без подзапросов на строку.
      include: [
        {
          model: Genre,
          as: 'genre',
          attributes: ['id', 'name']
        }
      ],
      order: SORT_OPTIONS[selectedSort],
      limit,
      offset,
      distinct: true // важно для правильного подсчёта при include
    });
    
    const genres = await Genre.findAll({
      order: [['name', 'ASC']]
    });
    
    const booksWithRating = books.map((book) => {
      const bookData = book.toJSON();
      const averageRating = Number(bookData.average_rating || 0).toFixed(1);

      return {
        ...bookData,
        averageRating: parseFloat(averageRating),
        coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
      };
    });

    // URL текущей страницы каталога с заданным номером (сохраняет фильтры и сортировку)
    const pageUrl = (pageNumber) => {
      const params = new URLSearchParams();
      Object.entries(filtersForView).forEach(([key, value]) => params.set(key, value));
      params.set('sort', selectedSort);
      if (pageNumber > 1) {
        params.set('page', String(pageNumber));
      }
      return `/books?${params.toString()}`;
    };

    // URL без указанных фильтров (крестики на чипах)
    const chipResetUrl = (...keys) => {
      const params = new URLSearchParams();
      Object.entries(filtersForView).forEach(([key, value]) => {
        if (!keys.includes(key)) {
          params.set(key, value);
        }
      });
      params.set('sort', selectedSort);
      return `/books?${params.toString()}`;
    };

    // «1 книга / 2 книги / 5 книг»
    const n = count % 10;
    const h = count % 100;
    const pluralBooks = n === 1 && h !== 11 ? 'книга'
      : (n >= 2 && n <= 4 && (h < 10 || h >= 20) ? 'книги' : 'книг');
    
    res.render('books/catalog', {
      title: 'Каталог книг',
      books: booksWithRating,
      genres,
      currentPage: page,
      totalPages: Math.ceil(count / limit),
      totalBooks: count,
      pluralBooks,
      filters: filtersForView,
      hasActiveFilters,
      filterWarnings,
      minCatalogYear,
      maxCatalogYear: CURRENT_YEAR,
      sort: selectedSort,
      pageUrl,
      chipResetUrl,
      user: req.session.user || null
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке каталога:', error);
    req.flash('error', 'Произошла ошибка при загрузке каталога');
    res.redirect('/');
  }
};

exports.getBookById = async (req, res) => {
  try {
    const bookId = req.params.id;
    
    const book = await Book.findByPk(bookId, {
      include: [
        {
          model: Genre,
          as: 'genre',
          attributes: ['id', 'name']
        }
      ]
    });
    
    if (!book) {
      req.flash('error', 'Книга не найдена');
      return res.redirect('/books');
    }
    
    await book.incrementViews();
    
    const ratingInfo = await book.getRatingInfo();
    
    const reviewsPage = Math.max(parseInt(req.query.reviewsPage, 10) || 1, 1);
    const reviewsOffset = (reviewsPage - 1) * REVIEWS_PER_BOOK_PAGE;

    const reviewVisibilityWhere = {
      book_id: bookId,
      ...(req.session.user
        ? {
          [Op.or]: [
            { is_moderated: true },
            { user_id: req.session.user.id }
          ]
        }
        : { is_moderated: true })
    };

    const { count: reviewsCount, rows: reviews } = await Review.findAndCountAll({
      where: reviewVisibilityWhere,
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'avatar', 'avatar_public_id']
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: REVIEWS_PER_BOOK_PAGE,
      offset: reviewsOffset
    });

    // Реакция текущего пользователя на рецензии страницы — один запрос вместо N.
    let userReactions = {};
    if (req.session.user && reviews.length > 0) {
      const reactions = await ReviewLike.findAll({
        where: {
          user_id: req.session.user.id,
          review_id: reviews.map(r => r.id)
        }
      });
      userReactions = Object.fromEntries(reactions.map(r => [r.review_id, r.type]));
    }
    
    let userBookStatus = null;
    let userReview = null;
    
    if (req.session.user) {
      const UserBook = require('../models/UserBook');
      
      const userBook = await UserBook.findOne({
        where: {
          user_id: req.session.user.id,
          book_id: bookId
        }
      });
      
      if (userBook) {
        userBookStatus = userBook.status;
      }
      
      userReview = await Review.findOne({
        where: {
          user_id: req.session.user.id,
          book_id: bookId
        }
      });
    }
    
    // Форумные темы, привязанные к этой книге (book_thread)
    const bookForumTopics = await ForumTopic.findAll({
      where: { book_id: bookId, is_moderated: true },
      include: [{ model: User, as: 'user', attributes: ['id', 'name'] }],
      order: [['last_reply_at', 'DESC']],
      limit: 5
    });

    const similarBooks = await Book.findAll({
      where: {
        genre_id: book.genre_id,
        id: { [Op.ne]: bookId } // исключаем текущую книгу
      },
      include: [
        {
          model: Genre,
          as: 'genre',
          attributes: ['id', 'name']
        }
      ],
      limit: 6,
      order: [['views_count', 'DESC']]
    });
    
    const similarBooksWithRating = similarBooks.map((similarBook) => ({
      ...similarBook.toJSON(),
      averageRating: parseFloat(Number(similarBook.average_rating || 0).toFixed(1)),
      coverUrl: getCoverUrl(similarBook.cover_image, similarBook.cover_public_id)
    }));

    // ===== Обсуждение книги (тред) =====
    // Автор видит свои ещё непроверенные сообщения; чужие — только одобренные.
    // (Ответы фильтруются внутри separate-include: $replies.$ в where недоступен.)
    const discussionVisibility = req.session.user
      ? { [Op.or]: [{ is_moderated: true }, { user_id: req.session.user.id }] }
      : { is_moderated: true };

    const repliesVisibility = req.session.user
      ? { [Op.or]: [{ is_moderated: true }, { user_id: req.session.user.id }] }
      : { is_moderated: true };

    const discussionRoots = await BookDiscussion.findAll({
      where: { book_id: bookId, parent_id: null, ...discussionVisibility },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        {
          model: BookDiscussion,
          as: 'replies',
          separate: true,
          where: repliesVisibility,
          include: [{ model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] }],
          order: [['createdAt', 'ASC']]
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: 30
    });

    // Реакции текущего пользователя на сообщения обсуждения
    let discussionReactions = {};
    if (req.session.user) {
      const allIds = discussionRoots.flatMap((m) => [m.id, ...m.replies.map((r) => r.id)]);
      if (allIds.length > 0) {
        const reactions = await BookDiscussionLike.findAll({
          where: { user_id: req.session.user.id, message_id: allIds }
        });
        discussionReactions = Object.fromEntries(reactions.map((r) => [r.message_id, r.type]));
      }
    }

    const decorateMessage = (msg) => ({
      ...msg.toJSON(),
      user: msg.user
        ? { ...msg.user.toJSON(), avatarUrl: getAvatarUrl(msg.user.avatar, msg.user.avatar_public_id) }
        : null,
      myReaction: discussionReactions[msg.id] || null,
      replies: (msg.replies || []).map(decorateMessage)
    });

    const discussion = discussionRoots.map(decorateMessage);
    const discussionCount = discussion.reduce((sum, m) => sum + 1 + m.replies.length, 0);
    
    res.render('books/show', {
  title: book.title,
  book: {
    ...book.toJSON(),
    averageRating: ratingInfo.average,
    coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
  },
  ratingInfo,
  reviews: reviews.map((review) => ({
    ...review.toJSON(),
    user: { ...review.user.toJSON(), avatarUrl: getAvatarUrl(review.user.avatar, review.user.avatar_public_id) },
    userReaction: userReactions[review.id] || null
  })),
  similarBooks: similarBooksWithRating,
  userBookStatus,
  userReview,
  discussion,
  discussionCount,
  bookForumTopics,
  // appUrl берётся из res.locals (app.js) — с фолбэком protocol://host
  metaImage: `${(process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')}${getCoverUrl(book.cover_image, book.cover_public_id)}`,

  user: req.session.user || null,
  reviewsPagination: {
    currentPage: reviewsPage,
    totalPages: Math.ceil(reviewsCount / REVIEWS_PER_BOOK_PAGE),
    totalReviews: reviewsCount
  }
});
    
  } catch (error) {
    console.error('Ошибка при загрузке книги:', error);
    req.flash('error', 'Произошла ошибка при загрузке книги');
    res.redirect('/books');
  }
};

exports.searchBooks = async (req, res) => {
  try {
    const queryValidation = validateSearchQuery(req.query.q || '', 'Поисковый запрос');
    const query = queryValidation.value;
    
    if (queryValidation.error || !query || query.length < 2) {
      return res.json([]);
    }
    
    const books = await Book.findAll({
      where: {
        [Op.or]: [
          { title: { [Op.iLike]: `%${query}%` } },
          { author: { [Op.iLike]: `%${query}%` } }
        ]
      },
      include: [
        {
          model: Genre,
          as: 'genre',
          attributes: ['name']
        }
      ],
      limit: 10
    });
    
    const booksWithRating = books.map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      cover: book.cover_image,
      cover_public_id: book.cover_public_id,
      coverUrl: getCoverUrl(book.cover_image, book.cover_public_id),
      genre: book.genre ? book.genre.name : 'Без жанра',
      year: book.year,
      rating: parseFloat(Number(book.average_rating || 0).toFixed(1))
    }));
    
    res.json(booksWithRating);
    
  } catch (error) {
    console.error('Ошибка при поиске:', error);
    res.status(500).json({ error: 'Ошибка при поиске' });
  }
};

exports.getPopularBooks = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 8;
    
    const books = await Book.findAll({
      include: [
        {
          model: Genre,
          as: 'genre',
          attributes: ['name']
        }
      ],
      order: [['views_count', 'DESC']],
      limit
    });
    
    const booksWithRating = books.map((book) => ({
      ...book.toJSON(),
      averageRating: parseFloat(Number(book.average_rating || 0).toFixed(1)),
      ratingsCount: book.approved_reviews_count,
      coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
    }));
    
    res.json(booksWithRating);
    
  } catch (error) {
    console.error('Ошибка при получении популярных книг:', error);
    res.status(500).json({ error: 'Ошибка при загрузке' });
  }
};

exports.getRandomBook = async (req, res) => {
  try {
    const count = await Book.count();
    
    if (count === 0) {
      return res.json(null);
    }
    
    const randomOffset = Math.floor(Math.random() * count);
    
    const book = await Book.findOne({
      offset: randomOffset,
      include: [
        {
          model: Genre,
          as: 'genre',
          attributes: ['name']
        }
      ]
    });
    
    const rating = parseFloat(Number(book.average_rating || 0).toFixed(1));
    
    res.json({
      id: book.id,
      title: book.title,
      author: book.author,
      cover: book.cover_image,
      cover_public_id: book.cover_public_id,
      coverUrl: getCoverUrl(book.cover_image, book.cover_public_id),
      description: book.description ? book.description.substring(0, 200) + '...' : '',
      genre: book.genre ? book.genre.name : 'Без жанра',
      year: book.year,
      rating
    });
    
  } catch (error) {
    console.error('Ошибка при получении случайной книги:', error);
    res.status(500).json({ error: 'Ошибка при загрузке' });
  }
};
