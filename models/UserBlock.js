const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Блокировка пользователя в личных сообщениях:
 * blocker не может получить сообщения от blocked, а blocked не может писать blocker.
 */
const UserBlock = sequelize.define('UserBlock', {
  blocker_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  blocked_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  }
}, {
  timestamps: true,
  indexes: [{
    unique: true,
    fields: ['blocker_id', 'blocked_id']
  }]
});

module.exports = UserBlock;
