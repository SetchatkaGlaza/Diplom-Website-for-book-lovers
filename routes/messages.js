const express = require('express');
const router = express.Router();
const messageController = require('../controllers/messageController');
const { requireAuth } = require('../middlewares/authMiddleware');

router.get('/', requireAuth, messageController.getMessages);
router.get('/:userId', requireAuth, messageController.getDialog);
router.post('/:userId', requireAuth, messageController.sendMessage);
router.post('/:userId/block', requireAuth, messageController.toggleBlock);
router.post('/:userId/report', requireAuth, messageController.reportUser);

module.exports = router;
