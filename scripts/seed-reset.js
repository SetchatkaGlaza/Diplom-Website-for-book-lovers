/**
 * ПОЛНЫЙ СБРОС базы PostgreSQL с пересозданием тестовых данных.
 *
 * Запуск: npm run seed:reset
 *
 * ВНИМАНИЕ: удаляет ВСЕ данные во всех таблицах (sync force) и заполняет
 * базу заново тестовыми данными. Не запускайте на проде с реальными данными!
 */
require('dotenv').config({ quiet: true });
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.SKIP_RATING_BACKFILL = process.env.SKIP_RATING_BACKFILL || 'false';

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_RESET !== 'true') {
  console.error('ОТКАЗ: seed:reset заблокирован при NODE_ENV=production.');
  console.error('Если вы абсолютно уверены, задайте ALLOW_PROD_RESET=true.');
  process.exit(1);
}

const sequelize = require('../config/database');
const { seedDemo } = require('./seed-data');

(async () => {
  try {
    await sequelize.authenticate();
    console.log('Полный сброс: пересоздаём схему и заполняем тестовыми данными...');
    await seedDemo({ sequelize, mode: 'demo-reset' });
    console.log('Готово. Запускайте сайт: npm start');
    process.exit(0);
  } catch (error) {
    console.error('Ошибка сброса:', error.message);
    process.exit(1);
  }
})();
