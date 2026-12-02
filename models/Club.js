const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * Клуб читателей. Совместное чтение: стена клуба, книга месяца,
 * обсуждение книги месяца живёт в треде самой книги (BookDiscussion).
 */
const Club = sequelize.define('Club', {
  name: {
    type: DataTypes.STRING(100),
    allowNull: false,
    validate: { len: [3, 100] }
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  icon: {
    type: DataTypes.STRING(50),
    defaultValue: 'fa-users'
  },
  owner_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' }
  },
  // Книга месяца: обсуждение через тред книги
  book_of_month_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'Books', key: 'id' }
  },
  is_private: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  }
}, {
  timestamps: true,
  tableName: 'clubs'
});

module.exports = Club;
