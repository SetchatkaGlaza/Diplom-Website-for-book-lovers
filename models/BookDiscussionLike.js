const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Реакция (лайк/дизлайк) на сообщение обсуждения книги.
 * Один голос на пользователя на сообщение (уникальный индекс).
 */
const BookDiscussionLike = sequelize.define('BookDiscussionLike', {
  message_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'BookDiscussions', key: 'id' }
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  type: {
    type: DataTypes.ENUM('like', 'dislike'),
    allowNull: false
  }
}, {
  timestamps: true,
  indexes: [{
    unique: true,
    fields: ['user_id', 'message_id']
  }]
});

module.exports = BookDiscussionLike;
