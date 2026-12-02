const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const Genre = require('./Genre');
const Review = require('./Review');

const Book = sequelize.define('Book', {
  title: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      len: [1, 255]        // название не длиннее 255 символов
    }
  },
  author: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      len: [2, 100]
    }
  },
  ratings_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  // Денормализованный средний рейтинг (по прошедшим модерацию рецензиям).
  // Пересчитывается централизованно в services/bookStats.recalcBookRating.
  average_rating: {
    type: DataTypes.FLOAT,
    defaultValue: 0,
    allowNull: false
  },
  // Количество прошедших модерацию рецензий (для сортировки и «Выбора читателей»).
  approved_reviews_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,   // TEXT может быть очень длинным
    allowNull: true         // может быть пустым
  },
  year: {
    type: DataTypes.INTEGER,
    allowNull: true,
    validate: {
      min: 1000,            // не раньше 1000 года
      max: new Date().getFullYear() + 1 // не позже следующего года
    }
  },
  pages: {
    type: DataTypes.INTEGER,
    allowNull: true,
    validate: {
      min: 1,
      max: 10000
    }
  },
  publisher: {
    type: DataTypes.STRING,
    allowNull: true
  },
  cover_image: {
    type: DataTypes.STRING,
    defaultValue: 'default-book-cover.jpg', // если нет обложки
    allowNull: false
  },
  // НОВОЕ ПОЛЕ: публичный ID в Cloudinary (для удаления старого файла)
  cover_public_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  views_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,         // при создании 0 просмотров
    allowNull: false
  },
  // Связка с таблицей авторов (заполняется автоматически по строке author)
  author_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'authors',
      key: 'id'
    }
  }
}, {
  timestamps: true
});

/**
 * Получить средний рейтинг и количество оценок (одна SQL-агрегация вместо загрузки рецензий).
 * Распределение по звёздам считается тем же запросом через GROUP BY.
 */
Book.prototype.getRatingInfo = async function() {
  const rows = await Review.findAll({
    where: { book_id: this.id, is_moderated: true },
    attributes: [
      'rating',
      [Review.sequelize.fn('COUNT', Review.sequelize.col('id')), 'cnt']
    ],
    group: ['rating'],
    raw: true
  });

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let count = 0;
  let sum = 0;

  for (const row of rows) {
    const rating = Number(row.rating);
    const cnt = Number(row.cnt);
    if (distribution[rating] !== undefined) {
      distribution[rating] = cnt;
    }
    count += cnt;
    sum += rating * cnt;
  }

  if (count === 0) {
    return { average: 0, count: 0, distribution };
  }

  return {
    average: parseFloat((sum / count).toFixed(1)),
    count,
    distribution
  };
};

// Для обратной совместимости оставим старый метод
Book.prototype.getAverageRating = async function() {
  const info = await this.getRatingInfo();
  return info.average;
};

/**
 * Метод для увеличения просмотров
 */
Book.prototype.incrementViews = async function() {
  this.views_count += 1;
  await this.save();
  return this.views_count;
};

module.exports = Book;