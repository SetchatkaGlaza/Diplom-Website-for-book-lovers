require('dotenv').config({ quiet: true });
const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const expressLayouts = require('express-ejs-layouts');
const methodOverride = require('method-override');
const rateLimit = require('express-rate-limit');

const { DataTypes } = require('sequelize');
const sequelize = require('./config/database');
const { Book } = require('./models');
const homeController = require('./controllers/homeController');
const authRoutes = require('./routes/auth');
const bookRoutes = require('./routes/books');
const profileRoutes = require('./routes/profile');
const reviewRoutes = require('./routes/reviews');
const adminRoutes = require('./routes/admin');
const pageRoutes = require('./routes/pages');
const notificationRoutes = require('./routes/notifications');
const forumRoutes = require('./routes/forum');
const adminForumRoutes = require('./routes/adminForum');

const globalData = require('./middlewares/globalData');
const messageRoutes = require('./routes/messages');
const clubRoutes = require('./routes/clubs');
const authorRoutes = require('./routes/authors');
const collectionRoutes = require('./routes/collections');
const achievementRoutes = require('./routes/achievements');
const supportRoutes = require('./routes/support');
const seoRoutes = require('./routes/seo');
const searchRoutes = require('./routes/search');
const errorHandler = require('./middlewares/errorHandler');
const { csrfProtection } = require('./middlewares/csrf');
const securityHeaders = require('./middlewares/securityHeaders');
const { getAvatarUrl, getCoverUrl } = require('./utils/imageUrls');
const { truncateText } = require('./utils/textUtils');

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const enableSchemaSync = process.env.DB_SYNC_ALTER === 'true';

if (isProduction) {
  app.set('trust proxy', 1);
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === 'house') {
    console.error('FATAL: в production обязателен SESSION_SECRET (длинный случайный, не "house").');
    process.exit(1);
  }
} else if (!process.env.SESSION_SECRET) {
  console.warn('WARN: SESSION_SECRET не задан, используется dev-значение. Для прода задайте в .env.');
}

app.use(securityHeaders);

app.set('view engine', 'ejs');
app.set('views', './views');
app.use(expressLayouts);
app.set('layout', 'layouts/main');

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use(express.static('public'));

app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-only-insecure-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 1000 * 60 * 60 * 24,
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax'
  }
}));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Слишком много запросов с вашего IP. Попробуйте через 15 минут.',
  standardHeaders: true,
  legacyHeaders: false
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Слишком много попыток входа. Попробуйте через 15 минут.',
  standardHeaders: true,
  legacyHeaders: false
});

app.use(flash());

// Сообщение после удаления аккаунта (сессия уже уничтожена — flash через флаг в URL)
app.use((req, res, next) => {
  if (req.query && req.query.deleted === '1') {
    req.flash('success', 'Аккаунт и связанные с ним данные удалены. До встречи!');
    return res.redirect('/');
  }
  next();
});
app.use((req, res, next) => {
  res.locals.success_msg = req.flash('success');
  res.locals.error_msg = req.flash('error');
  res.locals.user = req.session.user || null;
  res.locals.getAvatarUrl = getAvatarUrl;
  res.locals.getCoverUrl = getCoverUrl;
  res.locals.truncateText = truncateText;
  res.locals.appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  res.locals.currentUrl = req.originalUrl;
  next();
});

app.use(globalData);
app.use(csrfProtection);

app.use('/auth/forgot-password', authLimiter);
app.use('/auth/reset-password', authLimiter);
app.use('/auth/login', loginLimiter);

app.use('/auth', authRoutes);
app.use('/books', bookRoutes);
app.use('/profile', profileRoutes);
app.use('/admin', adminRoutes);
app.use('/reviews', reviewRoutes);
app.use('/notifications', notificationRoutes);
app.use('/forum', forumRoutes);
app.use('/messages', messageRoutes);
app.use('/clubs', clubRoutes);
app.use('/authors', authorRoutes);
app.use('/collections', collectionRoutes);
app.use('/achievements', achievementRoutes);
app.use('/support', supportRoutes);
app.use('/search', searchRoutes);
app.use('/', seoRoutes);
app.use('/admin/forum', adminForumRoutes);
app.use('/', pageRoutes);

app.get('/', homeController.getHome);

// Healthcheck для Railway/мониторинга
app.get('/health', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok', uptime: Math.round(process.uptime()), env: process.env.NODE_ENV || 'development' });
});

app.use(errorHandler.notFound);
app.use(errorHandler.errorHandler);



const ensureCompatibilityColumns = async () => {
  const queryInterface = sequelize.getQueryInterface();

  const checks = [
    { table: 'Books', attribute: 'cover_public_id', definition: { type: DataTypes.STRING, allowNull: true } },
    { table: 'Books', attribute: 'average_rating', definition: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 } },
    { table: 'Books', attribute: 'approved_reviews_count', definition: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 } },
    { table: 'Users', attribute: 'avatar_public_id', definition: { type: DataTypes.STRING, allowNull: true } },
    { table: 'Users', attribute: 'admin_appointed_at', definition: { type: DataTypes.DATE, allowNull: true } },
    { table: 'Users', attribute: 'admin_appointed_by', definition: { type: DataTypes.INTEGER, allowNull: true } },
    { table: 'Users', attribute: 'admin_appointment_reason', definition: { type: DataTypes.TEXT, allowNull: true } },
    { table: 'Users', attribute: 'profile_public', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true } },
    { table: 'Reviews', attribute: 'is_spoiler', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
    { table: 'UserBooks', attribute: 'started_at', definition: { type: DataTypes.DATEONLY, allowNull: true } },
    { table: 'UserBooks', attribute: 'finished_at', definition: { type: DataTypes.DATEONLY, allowNull: true } },
    { table: 'UserBooks', attribute: 'pages_read', definition: { type: DataTypes.INTEGER, allowNull: true } },
    { table: 'UserBooks', attribute: 'user_rating', definition: { type: DataTypes.INTEGER, allowNull: true } },
    { table: 'UserBooks', attribute: 'note', definition: { type: DataTypes.TEXT, allowNull: true } },
    { table: 'forum_topics', attribute: 'book_id', definition: { type: DataTypes.INTEGER, allowNull: true } },
    { table: 'Users', attribute: 'privacy_agreed_at', definition: { type: DataTypes.DATE, allowNull: true } },
    { table: 'Books', attribute: 'author_id', definition: { type: DataTypes.INTEGER, allowNull: true } }
  ];

  for (const { table, attribute, definition } of checks) {
    const tableDescription = await queryInterface.describeTable(table);

    if (!tableDescription[attribute]) {
      await queryInterface.addColumn(table, attribute, definition);
      console.warn(`Добавлена отсутствующая колонка ${table}.${attribute} для совместимости схемы.`);
    }
  }
};



const ensureEmailChangeRequestsTable = async () => {
  const queryInterface = sequelize.getQueryInterface();
  const allTablesRaw = await queryInterface.showAllTables();
  const allTables = allTablesRaw.map((table) => (typeof table === 'string' ? table : table.tableName));

  if (!allTables.includes('email_change_requests')) {
    await queryInterface.createTable('email_change_requests', {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      current_email: { type: DataTypes.STRING(254), allowNull: false },
      new_email: { type: DataTypes.STRING(254), allowNull: false },
      reason: { type: DataTypes.TEXT, allowNull: false },
      status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), allowNull: false, defaultValue: 'pending' },
      admin_note: { type: DataTypes.TEXT, allowNull: true },
      resolved_by: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'Users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      resolved_at: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    });

    await queryInterface.addIndex('email_change_requests', ['user_id', 'status']);
    await queryInterface.addIndex('email_change_requests', ['status']);

    console.warn('Создана отсутствующая таблица email_change_requests для совместимости схемы.');
  }
};

const ensureBookDiscussionsTables = async () => {
  const queryInterface = sequelize.getQueryInterface();
  const allTablesRaw = await queryInterface.showAllTables();
  const allTables = allTablesRaw.map((table) => (typeof table === 'string' ? table : table.tableName));

  if (!allTables.includes('book_discussions')) {
    await queryInterface.createTable('book_discussions', {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true
      },
      book_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Books', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      parent_id: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      content: { type: DataTypes.TEXT, allowNull: false },
      likes_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      dislikes_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      is_moderated: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    });

    await queryInterface.addIndex('book_discussions', ['book_id', 'createdAt']);
    await queryInterface.addIndex('book_discussions', ['parent_id']);

    console.warn('Создана отсутствующая таблица book_discussions для совместимости схемы.');
  }

  if (!allTables.includes('book_discussion_likes')) {
    await queryInterface.createTable('book_discussion_likes', {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true
      },
      message_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'BookDiscussions', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      type: { type: DataTypes.ENUM('like', 'dislike'), allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    });

    await queryInterface.addIndex('book_discussion_likes', ['user_id', 'message_id'], { unique: true });

    console.warn('Создана отсутствующая таблица book_discussion_likes для совместимости схемы.');
  }
};

const ensureClubsTables = async () => {
  const queryInterface = sequelize.getQueryInterface();
  const allTablesRaw = await queryInterface.showAllTables();
  const allTables = allTablesRaw.map((table) => (typeof table === 'string' ? table : table.tableName));

  const tableDefs = {
    direct_messages: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      sender_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      recipient_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      content: { type: DataTypes.TEXT, allowNull: false },
      is_read: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      is_reported: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    },
    user_blocks: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      blocker_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      blocked_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    },
    user_reports: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      reporter_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      reported_user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      message_id: { type: DataTypes.INTEGER, allowNull: true },
      reason: { type: DataTypes.TEXT, allowNull: false },
      status: { type: DataTypes.ENUM('pending', 'resolved', 'rejected'), allowNull: false, defaultValue: 'pending' },
      admin_note: { type: DataTypes.TEXT, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    },
    clubs: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      name: { type: DataTypes.STRING(100), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      icon: { type: DataTypes.STRING(50), allowNull: true, defaultValue: 'fa-users' },
      owner_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      book_of_month_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'Books', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL' },
      is_private: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    },
    club_members: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      club_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'clubs', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      status: { type: DataTypes.ENUM('active', 'pending', 'rejected'), allowNull: false, defaultValue: 'active' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    },
    club_posts: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      club_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'clubs', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      content: { type: DataTypes.TEXT, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    }
  };

  const indexDefs = [
    { table: 'direct_messages', fields: ['sender_id', 'recipient_id'] },
    { table: 'user_blocks', fields: ['blocker_id', 'blocked_id'], unique: true },
    { table: 'club_members', fields: ['club_id', 'user_id'], unique: true },
    { table: 'club_posts', fields: ['club_id', 'createdAt'] }
  ];

  for (const [tableName, attributes] of Object.entries(tableDefs)) {
    if (!allTables.includes(tableName)) {
      await queryInterface.createTable(tableName, attributes);
      console.warn(`Создана отсутствующая таблица ${tableName} для совместимости схемы.`);
    }
  }

  for (const { table, fields, unique } of indexDefs) {
    if (allTables.includes(table)) continue;
    try {
      await queryInterface.addIndex(table, fields, unique ? { unique: true } : {});
    } catch (indexError) {
      console.warn(`Не удалось создать индекс ${table} [${fields}]:`, indexError.message);
    }
  }
};

const ensureAuthorsTables = async () => {
  const queryInterface = sequelize.getQueryInterface();
  const allTablesRaw = await queryInterface.showAllTables();
  const allTables = allTablesRaw.map((table) => (typeof table === 'string' ? table : table.tableName));

  if (!allTables.includes('authors')) {
    await queryInterface.createTable('authors', {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      name: { type: DataTypes.STRING(100), allowNull: false, unique: true },
      slug: { type: DataTypes.STRING(120), allowNull: false, unique: true },
      bio: { type: DataTypes.TEXT, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    });
    console.warn('Создана отсутствующая таблица authors для совместимости схемы.');
  }

  // Бэкфилл: связываем книги со строкой-автором (Books.author → authors.id)
  try {
    const unlinked = await sequelize.query(
      'SELECT id, author FROM Books WHERE author_id IS NULL AND author IS NOT NULL',
      { type: sequelize.QueryTypes.SELECT }
    );
    if (unlinked.length > 0) {
      const { linkBookToAuthor } = require('./services/authorLink');
      for (const row of unlinked) {
        const book = await Book.findByPk(row.id);
        if (book) await linkBookToAuthor(book);
      }
      console.warn(`Связано с авторами книг: ${unlinked.length} (бэкфилл).`);
    }
  } catch (backfillError) {
    console.warn('Бэкфилл авторов пропущен:', backfillError.message);
  }
};

const ensureCollectionsTables = async () => {
  const queryInterface = sequelize.getQueryInterface();
  const allTablesRaw = await queryInterface.showAllTables();
  const allTables = allTablesRaw.map((table) => (typeof table === 'string' ? table : table.tableName));

  const tableDefs = {
    collections: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      title: { type: DataTypes.STRING(120), allowNull: false },
      slug: { type: DataTypes.STRING(140), allowNull: false, unique: true },
      description: { type: DataTypes.TEXT, allowNull: true },
      icon: { type: DataTypes.STRING(50), allowNull: true, defaultValue: 'fa-layer-group' },
      is_published: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      sort_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    },
    collection_books: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      collection_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'collections', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      book_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Books', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      note: { type: DataTypes.STRING(300), allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    },
    support_tickets: {
      id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      subject: { type: DataTypes.STRING(150), allowNull: false },
      message: { type: DataTypes.TEXT, allowNull: false },
      status: { type: DataTypes.ENUM('pending', 'in_progress', 'resolved', 'rejected'), allowNull: false, defaultValue: 'pending' },
      admin_reply: { type: DataTypes.TEXT, allowNull: true },
      resolved_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'Users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL' },
      resolved_at: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') }
    }
  };

  const indexDefs = [
    { table: 'collections', fields: ['slug'], unique: true },
    { table: 'collection_books', fields: ['collection_id', 'book_id'], unique: true },
    { table: 'support_tickets', fields: ['user_id', 'status'] }
  ];

  for (const [tableName, attributes] of Object.entries(tableDefs)) {
    if (!allTables.includes(tableName)) {
      await queryInterface.createTable(tableName, attributes);
      console.warn(`Создана отсутствующая таблица ${tableName} для совместимости схемы.`);
    }
  }

  for (const { table, fields, unique } of indexDefs) {
    if (allTables.includes(table)) continue;
    try {
      await queryInterface.addIndex(table, fields, unique ? { unique: true } : {});
    } catch (indexError) {
      console.warn(`Не удалось создать индекс ${table} [${fields}]:`, indexError.message);
    }
  }
};

const startServer = async () => {
  try {
    await sequelize.authenticate();

    // Сначала sync (для пустой БД), потом ensure-совместимость.
    if (!isProduction && enableSchemaSync) {
      await sequelize.sync({ alter: true });
    }

    // В демо-режиме (pg-mem, база в памяти) интроспекция таблиц недоступна — пропускаем.
    if (process.env.DEMO_MODE !== 'true') {
      await ensureCompatibilityColumns();
      await ensureEmailChangeRequestsTable();
      await ensureBookDiscussionsTables();
      await ensureClubsTables();
      await ensureAuthorsTables();
      await ensureCollectionsTables();

      // Расширяем ENUM статуса полки значением «dropped» (Postgres, без потери данных).
      try {
        await sequelize.query(`ALTER TYPE "enum_UserBooks_status" ADD VALUE IF NOT EXISTS 'dropped';`);
      } catch (enumError) {
        console.warn('Не удалось расширить enum_UserBooks_status (возможно, уже обновлён):', enumError.message);
      }

      // Расширяем ENUM типов уведомлений (Фазы D–E).
      for (const value of ['welcome', 'message', 'club', 'club_post', 'club_join_request', 'support_reply']) {
        try {
          await sequelize.query(`ALTER TYPE "enum_notifications_type" ADD VALUE IF NOT EXISTS '${value}';`);
        } catch (enumError) {
          console.warn(`Не удалось расширить enum_notifications_type значением ${value}:`, enumError.message);
        }
      }
    }

    // Бэкфилл денормализованных рейтингов после миграции (безопасно на каждом старте).
    if (process.env.SKIP_RATING_BACKFILL !== 'true') {
      try {
        const { recalcAllBookRatings } = require('./services/bookStats');
        await recalcAllBookRatings();
        console.log('Рейтинги книг пересчитаны (average_rating / approved_reviews_count).');
      } catch (backfillError) {
        console.warn('Не удалось выполнить бэкфилл рейтингов:', backfillError.message);
      }
    }

    app.listen(PORT, () => {
      console.log(`Сервер запущен на http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Ошибка запуска приложения:', error);
    process.exitCode = 1;
  }
};

startServer();
