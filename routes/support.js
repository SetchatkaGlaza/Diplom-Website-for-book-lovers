const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middlewares/authMiddleware');
const supportController = require('../controllers/supportController');

router.get('/', requireAuth, supportController.getSupport);
router.post('/', requireAuth, supportController.postSupport);

module.exports = router;
