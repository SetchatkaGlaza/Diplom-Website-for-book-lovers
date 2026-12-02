const { Book, Genre, Review, User, UserBook, ForumTopic, sequelize } = require('../models');
const { getAvatarUrl, getCoverUrl } = require('../utils/imageUrls');
const { EMPTY_STATS, getSiteStats } = require('../services/statsService');

const POPULAR_LIMIT = 8;
const FRESH_REVIEWS_LIMIT = 6;
const HOT_TOPICS_LIMIT = 4;
const CONTINUE_READING_LIMIT = 4;

const decorateBook = (book) => ({
  ...book.toJSON(),
  averageRating: parseFloat(Number(book.average_rating || 0).toFixed(1)),
  coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
});

exports.getHome = async (req, res) => {
  try {
    const user = req.session.user || null;

    const popularPromise = Book.findAll({
      include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }],
      order: [['views_count', 'DESC'], ['createdAt', 'DESC']],
      limit: POPULAR_LIMIT
    });

    const bestBookPromise = Book.findOne({
      where: { approved_reviews_count: { [require('sequelize').Op.gte]: 3 } },
      include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }],
      order: [['average_rating', 'DESC'], ['approved_reviews_count', 'DESC']]
    });

    const freshReviewsPromise = Review.findAll({
      where: { is_moderated: true },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        { model: Book, as: 'book', attributes: ['id', 'title', 'author', 'cover_image', 'cover_public_id'] }
      ],
      order: [['createdAt', 'DESC']],
      limit: FRESH_REVIEWS_LIMIT
    });

    const hotTopicsPromise = ForumTopic.findAll({
      include: [
        { model: User, as: 'user', attributes: ['id', 'name'] },
        { model: require('../models/ForumCategory'), as: 'category', attributes: ['id', 'name', 'icon'] }
      ],
      order: [['createdAt', 'DESC']],
      limit: HOT_TOPICS_LIMIT
    });

    const [stats, popularBooks, bestBook, freshReviews, hotTopics, continueReading] = await Promise.all([
      getSiteStats().catch(() => EMPTY_STATS),
      popularPromise,
      bestBookPromise,
      freshReviewsPromise,
      hotTopicsPromise,
      user
        ? UserBook.findAll({
          where: { user_id: user.id, status: 'reading' },
          include: [{ model: Book, as: 'book', include: [{ model: Genre, as: 'genre', attributes: ['id', 'name'] }] }],
          order: [['updatedAt', 'DESC']],
          limit: CONTINUE_READING_LIMIT
        })
        : Promise.resolve([])
    ]);

    const reviewsList = freshReviews.map((review) => ({
      ...review.toJSON(),
      user: review.user
        ? { ...review.user.toJSON(), avatarUrl: getAvatarUrl(review.user.avatar, review.user.avatar_public_id) }
        : null,
      book: review.book
        ? { ...review.book.toJSON(), coverUrl: getCoverUrl(review.book.cover_image, review.book.cover_public_id) }
        : null
    }));

    const readingList = continueReading
      .filter((item) => item.book)
      .map((item) => ({
        ...item.toJSON(),
        book: decorateBook(item.book)
      }));

    // Герой: книги с AI-обложками (фиксированный визуальный набор главной)
    const heroSlugs = ['vojna-i-mir', 'master-i-margarita', 'dyuna', 'ono'];
    const heroRaw = await Book.findAll({ where: { cover_image: heroSlugs.map((s) => `cover-${s}.jpg`) } });
    const heroOrder = new Map(heroSlugs.map((slug, i) => [`cover-${slug}.jpg`, i]));
    const heroBooks = heroRaw
      .sort((a, b) => (heroOrder.get(a.cover_image) || 0) - (heroOrder.get(b.cover_image) || 0))
      .map(decorateBook);

    res.render('index', {
      title: 'Главная',
      stats,
      heroBooks,
      popularBooks: popularBooks.map(decorateBook),
      bestBook: bestBook ? decorateBook(bestBook) : null,
      freshReviews: reviewsList,
      hotTopics,
      continueReading: readingList,
      user
    });
  } catch (error) {
    console.error('Ошибка при загрузке главной страницы:', error);
    res.render('index', {
      title: 'Главная',
      stats: EMPTY_STATS,
      heroBooks: [],
      popularBooks: [],
      bestBook: null,
      freshReviews: [],
      hotTopics: [],
      continueReading: [],
      user: req.session.user || null
    });
  }
};
