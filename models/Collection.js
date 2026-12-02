const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/** Редакционная подборка книг (например, «Топ-100 классики»). */
const Collection = sequelize.define('Collection', {
  title: {
    type: DataTypes.STRING(120),
    allowNull: false,
    validate: { len: [3, 120] }
  },
  slug: {
    type: DataTypes.STRING(140),
    allowNull: false,
    unique: true
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  icon: {
    type: DataTypes.STRING(50),
    allowNull: true,
    defaultValue: 'fa-layer-group'
  },
  is_published: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  sort_order: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  }
}, {
  timestamps: true,
  tableName: 'collections'
});

module.exports = Collection;
