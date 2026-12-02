const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Участник клуба. status: active — участник; pending — заявка на вступление
 * (только для приватных клубов); owner хранится отдельно в Club.owner_id.
 */
const ClubMember = sequelize.define('ClubMember', {
  club_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'clubs', key: 'id' }
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  status: {
    type: DataTypes.ENUM('active', 'pending', 'rejected'),
    defaultValue: 'active',
    allowNull: false
  }
}, {
  timestamps: true,
  tableName: 'club_members',
  indexes: [{
    unique: true,
    fields: ['club_id', 'user_id']
  }]
});

module.exports = ClubMember;
