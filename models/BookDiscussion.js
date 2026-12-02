const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Сообщение обсуждения книги (тред на каждую книгу).
 * Тред создаётся автоматически: это просто первое сообщение с данным book_id.
 * parent_id — ответ на другое сообщение (вложенность один уровень).
 */
const BookDiscussion = sequelize.define('BookDiscussion', {
  book_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Books', key: 'id' }
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  parent_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'BookDiscussions', key: 'id' }
  },
  content: {
    type: DataTypes.TEXT,
    allowNull: false,
    validate: { len: [2, 3000] }
  },
  likes_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  dislikes_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    allowNull: false
  },
  is_moderated: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
    allowNull: false
  }
}, {
  timestamps: true
});

module.exports = BookDiscussion;
