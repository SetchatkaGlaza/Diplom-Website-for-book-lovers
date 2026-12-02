const { Book, User, ForumTopic, Author, Genre } = require('../models');
const { Op } = require('sequelize');
const { getCoverUrl, getAvatarUrl } = require('../utils/imageUrls');
const { validateSearchQuery } = require('../utils/validators');

/**
 * Глобальный поиск /search (п.16 плана): книги + авторы + форум + пользователи.
 * Приватные профили не показываются. Максимум 6 результатов на категорию.
 */
exports.getSearch = async (req, res) => {
  try {
    const rawQuery = (req.query.q || '').trim();
    const validated = validateSearchQuery(rawQuery, 'Поисковый запрос');
    const query = validated.error ? '' : validated.value;

    const viewData = {
      title: 'Поиск',
      query,
      results: { books: [], authors: [], topics: [], users: [] },
      totals: { books: 0, authors: 0, topics: 0, users: 0 },
      searched: false
    };

    if (!query || query.length < 2) {
      return res.render('search/index', viewData);
    }

    viewData.searched = true;
    const like = `%${query}%`;

    const [books, authors, topics, users] = await Promise.all([
      Book.findAll({
        where: { [Op.or]: [{ title: { [Op.iLike]: like } }, { author: { [Op.iLike]: like } }] },
        include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }],
        order: [['average_rating', 'DESC']],
        limit: 6
      }),
      Author.findAll({
        where: { name: { [Op.iLike]: like } },
        include: [{ model: Book, as: 'books', attributes: ['id'] }],
        limit: 6
      }),
      ForumTopic.findAll({
        where: { is_moderated: true, title: { [Op.iLike]: like } },
        include: [
          { model: User, as: 'user', attributes: ['id', 'name'] },
          { model: Book, as: 'book', attributes: ['id', 'title'] }
        ],
        order: [['views', 'DESC']],
        limit: 6
      }),
      User.findAll({
        where: {
          name: { [Op.iLike]: like },
          profile_public: true,
          isBlocked: false
        },
        attributes: ['id', 'name', 'avatar', 'avatar_public_id', 'role', 'bio'],
        limit: 6
      })
    ]);

    viewData.results = {
      books: books.map((book) => ({ ...book.toJSON(), coverUrl: getCoverUrl(book.cover_image, book.cover_public_id) })),
      authors: authors.map((author) => ({
        id: author.id,
        slug: author.slug,
        name: author.name,
        bio: author.bio,
        booksCount: (author.books || []).length
      })),
      topics: topics.map((topic) => ({
        id: topic.id,
        title: topic.title,
        views: topic.views,
        replies: topic.replies_count,
        userName: topic.user ? topic.user.name : null,
        bookTitle: topic.book ? topic.book.title : null
      })),
      users: users.map((user) => ({ ...user.toJSON(), avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id) }))
    };

    viewData.totals = {
      books: viewData.results.books.length,
      authors: viewData.results.authors.length,
      topics: viewData.results.topics.length,
      users: viewData.results.users.length
    };

    res.render('search/index', viewData);
  } catch (error) {
    console.error('Ошибка глобального поиска:', error);
    req.flash('error', 'Поиск временно недоступен');
    res.redirect('/books');
  }
};

/** Быстрый поиск в шапке (JSON, топ-5 книг). */
exports.quickSearch = async (req, res) => {
  try {
    const rawQuery = (req.query.q || '').trim();
    const validated = validateSearchQuery(rawQuery, 'Поисковый запрос');
    const query = validated.error ? '' : validated.value;

    if (!query || query.length < 2) {
      return res.json({ books: [] });
    }

    const books = await Book.findAll({
      where: {
        [Op.or]: [{ title: { [Op.iLike]: `%${query}%` } }, { author: { [Op.iLike]: `%${query}%` } }]
      },
      attributes: ['id', 'title', 'author', 'cover_image', 'cover_public_id', 'average_rating'],
      order: [['average_rating', 'DESC']],
      limit: 5
    });

    res.json({
      books: books.map((book) => ({
        id: book.id,
        title: book.title,
        author: book.author,
        coverUrl: getCoverUrl(book.cover_image, book.cover_public_id),
        rating: Number((book.average_rating || 0).toFixed(1))
      }))
    });
  } catch (error) {
    console.error('Ошибка быстрого поиска:', error);
    res.json({ books: [] });
  }
};
