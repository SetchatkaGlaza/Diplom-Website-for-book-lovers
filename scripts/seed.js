/**
 * Сидирование ТЕСТОВЫХ ДАННЫХ в реальную базу PostgreSQL.
 *
 * Запуск: npm run seed
 *   - заполняет базу: 4 пользователя, 8 жанров, 50 книг + авторы, рецензии,
 *     полки, форум, обсуждения, чаты, клубы, подборки, тикеты, жалоба;
 *   - схема синхронизируется через sync alter (DB_SYNC_ALTER, по умолчанию true).
 *
 * Защита: если в базе уже есть пользователи, скрипт завершится без изменений.
 * Полный сброс и пересоздание: npm run seed:reset (sync force — удаляет ВСЁ).
 *
 * Перед запуском настройте .env (см. .env.example): DATABASE_URL или DB_*.
 */
require('dotenv').config({ quiet: true });
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.SKIP_RATING_BACKFILL = process.env.SKIP_RATING_BACKFILL || 'false';

const sequelize = require('../config/database');
const { User } = require('../models');
const { seedDemo } = require('./seed-data');

const RESET = process.argv.includes('--reset') || process.env.SEED_RESET === 'true';

(async () => {
  try {
    await sequelize.authenticate();

    let existingUsers = 0;
    try {
      existingUsers = await User.count();
    } catch (tableError) {
      console.log('База пуста (таблицы ещё не созданы) — будет выполнено сидирование.');
    }

    if (existingUsers > 0 && !RESET) {
      console.warn('В базе уже есть пользователи (' + existingUsers + ' шт.) — сидирование пропущено.');
      console.warn('Чтобы пересоздать тестовые данные с нуля: npm run seed:reset');
      console.warn('(ВНИМАНИЕ: seed:reset удаляет ВСЕ данные во всех таблицах.)');
      process.exit(0);
    }

    console.log(RESET
      ? 'Режим полного сброса (seed:reset): схема будет пересоздана с нуля.'
      : 'Сидирование тестовых данных (существующая схема сохраняется).');

    await seedDemo({ sequelize, mode: 'seed' });

    console.log('Готово. Запускайте сайт: npm start');
    process.exit(0);
  } catch (error) {
    console.error('Ошибка сидирования:', error.message);
    process.exit(1);
  }
})();
