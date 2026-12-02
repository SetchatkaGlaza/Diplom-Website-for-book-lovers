const winston = require('winston');
const fs = require('fs');
const path = require('path');

// Winston не создаёт директории сам — на свежем клоне/деплое папки logs нет.
const logsDir = path.join(process.cwd(), 'logs');
try {
  fs.mkdirSync(logsDir, { recursive: true });
} catch (logDirError) {
  // Если логи писать некуда (read-only FS), отключаем файловые транспорты
  console.warn('Не удалось создать папку logs, файловые логи отключены:', logDirError.message);
}

// Создаём папку logs если её нет
const logger = winston.createLogger({
  level: 'error',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: fs.existsSync(path.join(process.cwd(), 'logs'))
    ? [
      new winston.transports.File({ filename: path.join('logs', 'error.log'), level: 'error' }),
      new winston.transports.File({ filename: path.join('logs', 'combined.log') })
    ]
    : []
});

// В режиме разработки выводим логи в консоль
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: winston.format.simple()
  }));
}

module.exports = logger;