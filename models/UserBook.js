const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Полка-память: полная карточка книги у пользователя.
 * Не только статус — но даты, прогресс, личная оценка и заметка.
 */
const UserBook = sequelize.define('UserBook', {
  status: {
    type: DataTypes.ENUM('read', 'want_to_read', 'reading', 'dropped'),
    allowNull: false,
    defaultValue: 'want_to_read'
  },
  // Когда начал читать
  started_at: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  // Когда закончил
  finished_at: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  // Прогресс: сколько страниц прочитано (N из M, M = Book.pages)
  pages_read: {
    type: DataTypes.INTEGER,
    allowNull: true,
    validate: { min: 0, max: 100000 }
  },
  // Личная оценка 1..5 (независима от публичной рецензии)
  user_rating: {
    type: DataTypes.INTEGER,
    allowNull: true,
    validate: { min: 1, max: 5 }
  },
  // Личная заметка о книге
  note: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  timestamps: true
});

module.exports = UserBook;
