const { Sequelize } = require('sequelize');

const databaseUrl = process.env.DATABASE_URL || process.env.DB_URL;
const enableSqlLogging = process.env.DB_LOGGING === 'true';

// Демо-режим (npm run demo): pg-mem держит базу в памяти процесса.
// Подходит для быстрого просмотра сайта без установки PostgreSQL.
// В продакшене (Railway) не используется.
if (process.env.DEMO_MODE === 'true') {
  const { newDb } = require('pg-mem');
  const memDb = newDb();
  const pgDriver = memDb.adapters.createPg();

  module.exports = new Sequelize('demo', 'demo', 'demo', {
    dialect: 'postgres',
    dialectModule: pgDriver,
    logging: enableSqlLogging ? console.log : false,
    pool: { max: 5, min: 0, acquire: 30000, idle: 10000 }
  });
  return;
}

if (databaseUrl) {
  module.exports = new Sequelize(databaseUrl, {
    dialect: 'postgres',
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: false
      }
    },
    logging: enableSqlLogging ? console.log : false,
    pool: {
      max: 5,
      min: 0,
      acquire: 30000,
      idle: 10000
    }
  });
  return;
}

const missingLocalVars = ['DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_HOST', 'DB_PORT']
  .filter((key) => !process.env[key]);

if (missingLocalVars.length > 0) {
  console.warn(`Отсутствуют переменные окружения БД: ${missingLocalVars.join(', ')}`);
}

module.exports = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    dialect: process.env.DB_DIALECT || 'postgres',
    logging: enableSqlLogging ? console.log : false,
    pool: {
      max: 5,
      min: 0,
      acquire: 30000,
      idle: 10000
    }
  }
);
