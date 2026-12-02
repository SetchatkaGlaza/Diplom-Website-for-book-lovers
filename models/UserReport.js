const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Жалоба на сообщение/пользователя из личных сообщений.
 * Обрабатывается администраторами (список — в админке, Фаза E).
 */
const UserReport = sequelize.define('UserReport', {
  reporter_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  reported_user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  message_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  reason: {
    type: DataTypes.TEXT,
    allowNull: false,
    validate: { len: [5, 1000] }
  },
  status: {
    type: DataTypes.ENUM('pending', 'resolved', 'rejected'),
    defaultValue: 'pending',
    allowNull: false
  },
  admin_note: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  timestamps: true,
  tableName: 'user_reports'
});

module.exports = UserReport;
