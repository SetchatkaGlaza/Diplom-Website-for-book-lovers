const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/** Книга внутри подборки: позиция в списке + необязательная аннотация составителя. */
const CollectionBook = sequelize.define('CollectionBook', {
  collection_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'collections', key: 'id' },
    onDelete: 'CASCADE'
  },
  book_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Books', key: 'id' },
    onDelete: 'CASCADE'
  },
  position: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  note: {
    type: DataTypes.STRING(300),
    allowNull: true
  }
}, {
  timestamps: true,
  tableName: 'collection_books'
});

module.exports = CollectionBook;
