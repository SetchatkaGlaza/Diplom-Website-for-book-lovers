const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/** Тикет поддержки: вопрос пользователя → ответ администрации. */
const SupportTicket = sequelize.define('SupportTicket', {
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  subject: {
    type: DataTypes.STRING(150),
    allowNull: false,
    validate: { len: [3, 150] }
  },
  message: {
    type: DataTypes.TEXT,
    allowNull: false,
    validate: { len: [10, 3000] }
  },
  status: {
    type: DataTypes.ENUM('pending', 'in_progress', 'resolved', 'rejected'),
    allowNull: false,
    defaultValue: 'pending'
  },
  admin_reply: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  resolved_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'Users', key: 'id' },
    onDelete: 'SET NULL'
  },
  resolved_at: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  timestamps: true,
  tableName: 'support_tickets'
});

module.exports = SupportTicket;
