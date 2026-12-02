const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Сообщение на стене клуба. Писать могут только активные участники.
 */
const ClubPost = sequelize.define('ClubPost', {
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
  content: {
    type: DataTypes.TEXT,
    allowNull: false,
    validate: { len: [2, 2000] }
  }
}, {
  timestamps: true,
  tableName: 'club_posts',
  indexes: [
    { fields: ['club_id', 'createdAt'] }
  ]
});

module.exports = ClubPost;
