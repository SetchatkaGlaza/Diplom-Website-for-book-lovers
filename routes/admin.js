const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { requireAdmin, requireSuperAdmin } = require('../middlewares/authMiddleware');
const multer = require('multer');
const path = require('path');
const importController = require('../controllers/importController');
const imageValidator = require('../middlewares/imageValidator');
const { MB, createMemoryStorage, createDiskStorage, ensureDirectory, imageFileFilter } = require('../utils/uploadConfig');
const COVER_DIR = 'public/images/covers';
const IMPORT_DIR = 'uploads';

// ===== ПЕРЕКЛЮЧАЕМСЯ НА MEMORYSTORAGE ДЛЯ CLOUDINARY =====
// Вместо diskStorage используем memoryStorage для загрузки в облако
const coverStorage = createMemoryStorage();

const uploadCover = multer({
  storage: coverStorage,
  limits: { fileSize: 5 * MB },
  fileFilter: imageFileFilter
});

// Для импорта книг оставляем diskStorage (файлы нужны для парсинга)
const importStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    ensureDirectory(IMPORT_DIR);
    cb(null, IMPORT_DIR);
  },
  filename: function (req, file, cb) {
    const timestamp = Date.now();
    const originalName = file.originalname;
    cb(null, `import-${timestamp}-${originalName}`);
  }
});

const importFileFilter = (req, file, cb) => {
  const allowedExtensions = ['.csv', '.json', '.txt'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Неподдерживаемый тип файла. Используйте CSV, JSON или TXT'), false);
  }
};

const uploadImport = multer({
  storage: importStorage,
  limits: { fileSize: 10 * MB },
  fileFilter: importFileFilter
});

router.get('/', requireAdmin, adminController.getDashboard);

// ===== УПРАВЛЕНИЕ КНИГАМИ =====
router.get('/books', requireSuperAdmin, adminController.getBooks);
router.get('/books/add', requireSuperAdmin, adminController.getAddBook);
router.post(
  '/books/add',
  requireSuperAdmin,
  uploadCover.single('cover'),
  imageValidator.validateBookCover,
  imageValidator.autoCropBookCover,
  adminController.postAddBook
);
router.get('/books/:id/edit', requireSuperAdmin, adminController.getEditBook);
router.post(
  '/books/:id/edit',
  requireSuperAdmin,
  uploadCover.single('cover'),
  imageValidator.validateBookCover,
  imageValidator.autoCropBookCover,
  adminController.postEditBook
);
router.delete('/books/:id', requireSuperAdmin, adminController.deleteBook);

// ===== ИМПОРТ КНИГ =====
router.get('/import/example-genres', requireSuperAdmin, importController.downloadExampleWithGenres);
router.get('/import', requireSuperAdmin, importController.getImportPage);
router.post('/import', requireSuperAdmin, uploadImport.single('file'), (err, req, res, next) => {
  if (err) {
    console.error('Ошибка при загрузке файла:', err);
    req.flash('error', err.message || 'Ошибка при загрузке файла');
    return res.redirect('/admin/import');
  }
  next();
}, importController.importBooks);

router.get('/import/result', requireSuperAdmin, importController.showImportResult);
router.get('/import/template', requireSuperAdmin, importController.downloadTemplate);

// ===== УПРАВЛЕНИЕ ПОЛЬЗОВАТЕЛЯМИ =====
router.get('/users', requireSuperAdmin, adminController.getUsers);
router.post('/users/:id/role', requireSuperAdmin, adminController.updateUserRole);
router.post('/users/:id/toggle-block', requireSuperAdmin, adminController.toggleUserBlock);
router.get('/email-change-requests', requireSuperAdmin, adminController.getEmailChangeRequests);
router.post('/email-change-requests/:id/resolve', requireSuperAdmin, adminController.resolveEmailChangeRequest);

// ===== УПРАВЛЕНИЕ ЖАНРАМИ =====
router.get('/genres', requireSuperAdmin, adminController.getGenres);
router.post('/genres/add', requireSuperAdmin, adminController.addGenre);
router.post('/genres/:id/edit', requireSuperAdmin, adminController.editGenre);
router.delete('/genres/:id', requireSuperAdmin, adminController.deleteGenre);

// ===== МОДЕРАЦИЯ РЕЦЕНЗИЙ =====
router.get('/reviews', requireAdmin, adminController.getReviews);
router.post('/reviews/:id/approve', requireAdmin, adminController.approveReview);
router.delete('/reviews/:id', requireAdmin, adminController.deleteReview);

// ===== СТАТИСТИКА =====
router.get('/statistics', requireSuperAdmin, adminController.getStatistics);

// ===== ФАЗА E: ЖАЛОБЫ НА ПОЛЬЗОВАТЕЛЕЙ =====
router.get('/reports', requireAdmin, adminController.getReports);
router.post('/reports/:id/resolve', requireAdmin, adminController.resolveReport);

// ===== ФАЗА E: ПОДДЕРЖКА =====
router.get('/support', requireAdmin, adminController.getSupportTickets);
router.post('/support/:id/resolve', requireAdmin, adminController.resolveSupportTicket);

// ===== ФАЗА E: АВТОРЫ =====
router.get('/authors', requireSuperAdmin, adminController.getAuthorsAdmin);
router.post('/authors/:id/update', requireSuperAdmin, adminController.updateAuthor);

// ===== ФАЗА E: ПОДБОРКИ =====
router.get('/collections', requireSuperAdmin, adminController.getCollectionsAdmin);
router.get('/collections/new', requireSuperAdmin, adminController.getNewCollection);
router.post('/collections/new', requireSuperAdmin, adminController.postNewCollection);
router.get('/collections/:id/edit', requireSuperAdmin, adminController.getEditCollection);
router.post('/collections/:id/edit', requireSuperAdmin, adminController.postEditCollection);
router.post('/collections/:id/books', requireSuperAdmin, adminController.postCollectionAddBook);
router.post('/collections/:id/positions', requireSuperAdmin, adminController.postCollectionUpdatePositions);
router.post('/collections/:id/books/:bookId/delete', requireSuperAdmin, adminController.postCollectionRemoveBook);
router.post('/collections/:id/delete', requireSuperAdmin, adminController.postDeleteCollection);

module.exports = router;