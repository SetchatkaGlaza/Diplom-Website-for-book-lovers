const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const slugify = require('slugify');

/**
 * Автор книги. Связка «книга → автор»: Books.author — строка для отображения,
 * Books.author_id — FK сюда (заполняется автоматически по имени).
 */
const Author = sequelize.define('Author', {
  name: {
    type: DataTypes.STRING(100),
    allowNull: false,
    unique: true,
    validate: { len: [2, 100] }
  },
  slug: {
    type: DataTypes.STRING(120),
    allowNull: false,
    unique: true
  },
  bio: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  timestamps: true,
  tableName: 'authors'
});

Author.prototype.buildSlug = function () {
  let slug = slugify(this.name, { lower: true, locale: 'ru', strict: true });
  if (!slug) slug = 'author';
  return slug.slice(0, 110);
};

module.exports = Author;
