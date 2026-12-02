const express = require('express');
const router = express.Router();
const bookController = require('../controllers/bookController');
const discussionController = require('../controllers/discussionController');
const { requireAuth } = require('../middlewares/authMiddleware');

router.get('/', bookController.getCatalog);

router.get('/search', bookController.searchBooks);

router.get('/popular', bookController.getPopularBooks);

router.get('/random', bookController.getRandomBook);

// Обсуждение книги (тред)
router.post('/:id/discussion', requireAuth, discussionController.postDiscussionMessage);
router.post('/:id/discussion/:messageId/rate', requireAuth, discussionController.rateDiscussionMessage);
router.post('/:id/discussion/:messageId/delete', requireAuth, discussionController.deleteDiscussionMessage);

router.get('/:id', bookController.getBookById);

module.exports = router;
