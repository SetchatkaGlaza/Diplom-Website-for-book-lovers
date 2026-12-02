/**
 * Демо-режим «Книгоманы»: полный сайт на базе в памяти (pg-mem).
 * Запуск: npm run demo (или DEMO_MODE=true node scripts/demo.js)
 *
 * Данные демо создаются заново при каждом запуске — идеально для быстрого
 * локального тестирования без установки PostgreSQL. Продакшен не затрагивается.
 *
 * Для постоянной базы используйте: npm run seed (см. scripts/seed.js).
 */
process.env.DEMO_MODE = 'true';
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.DB_SYNC_ALTER = 'false';
process.env.SKIP_RATING_BACKFILL = 'true';
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'demo-secret-key-change-me-please';

// pg-mem не поддерживает ENUM-колонки и JSONB Sequelize — на лету заменяем на STRING/JSON.
// Патч применяется ДО загрузки моделей, поэтому models/ остаются нетронутыми.
const { DataTypes } = require('sequelize');
DataTypes.ENUM = function pgmemStringEnum(...values) {
  // Обычный STRING-тип с сохранёнными допустимыми значениями (для валидации в приложении)
  const instance = new DataTypes.STRING();
  instance._pgmemEnumValues = values;
  return instance;
};
DataTypes.JSONB = DataTypes.JSON;

const sequelize = require('../config/database');
const { BookDiscussion } = require('../models');
const { seedDemo } = require('./seed-data');

// pg-mem не поддерживает самоссылочный внешний ключ при CREATE TABLE.
// В демо-режиме снимаем references с parent_id (на реальном Postgres FK остаётся).
delete BookDiscussion.rawAttributes.parent_id.references;

seedDemo({ sequelize, mode: 'demo' })
  .then(() => {
    console.log('Запуск сервера...');
    require('../app.js');
  })
  .catch((error) => {
    console.error('Ошибка демо-запуска:', error);
    process.exit(1);
  });
