const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Личное сообщение (диалог 1-на-1).
 * Диалог — это вся переписка пары пользователей (sender ↔ recipient),
 * отдельной таблицы диалогов нет: группировка по собеседнику.
 */
const DirectMessage = sequelize.define('DirectMessage', {
  sender_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  recipient_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  content: {
    type: DataTypes.TEXT,
    allowNull: false,
    validate: { len: [1, 3000] }
  },
  is_read: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  is_reported: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  }
}, {
  timestamps: true,
  indexes: [
    { fields: ['sender_id', 'recipient_id'] },
    { fields: ['recipient_id', 'is_read'] }
  ]
});

module.exports = DirectMessage;
