const { Book, Review, sequelize } = require('../models');
const { Op, fn, col, literal } = require('sequelize');

/**
 * Централизованный пересчёт денормализованных полей рейтинга книги:
 * Book.average_rating и Book.approved_reviews_count.
 * Вызывается при создании/редактировании/удалении рецензии и при модерации.
 * Одна SQL-агрегация вместо пересчёта в JS.
 */
const recalcBookRating = async (bookId) => {
  if (!bookId) return;

  const [aggregate] = await Review.findAll({
    where: { book_id: bookId, is_moderated: true },
    attributes: [
      [fn('COALESCE', fn('AVG', col('rating')), 0), 'average_rating'],
      [fn('COUNT', col('id')), 'approved_reviews_count']
    ],
    raw: true
  });

  const average = Number(aggregate.average_rating || 0);
  const approvedCount = Number(aggregate.approved_reviews_count || 0);

  await Book.update(
    {
      average_rating: parseFloat(average.toFixed(2)),
      approved_reviews_count: approvedCount
    },
    { where: { id: bookId } }
  );
};

/**
 * Полный пересчёт рейтинга всех книг (бэкфилл после миграции/импорта).
 */
const recalcAllBookRatings = async () => {
  const books = await Book.findAll({
    attributes: ['id'],
    include: [{
      model: Review,
      as: 'reviews',
      attributes: [],
      required: false
    }],
    raw: false
  });

  for (const book of books) {
    await recalcBookRating(book.id);
  }
};

module.exports = {
  recalcBookRating,
  recalcAllBookRatings
};
