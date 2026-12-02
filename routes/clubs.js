const express = require('express');
const router = express.Router();
const clubController = require('../controllers/clubController');
const { requireAuth } = require('../middlewares/authMiddleware');

router.get('/', clubController.getClubs);
router.get('/new', requireAuth, clubController.getNewClub);
router.post('/new', requireAuth, clubController.postNewClub);

router.get('/:id', clubController.getClub);
router.post('/:id/join', requireAuth, clubController.joinClub);
router.post('/:id/leave', requireAuth, clubController.leaveClub);
router.post('/:id/book-of-month', requireAuth, clubController.setBookOfMonth);
router.post('/:id/wall', requireAuth, clubController.postWallMessage);
router.post('/:id/wall/:postId/delete', requireAuth, clubController.deleteWallMessage);
router.post('/:id/members/:memberId/remove', requireAuth, clubController.removeMember);
router.post('/:id/members/:memberId/handle', requireAuth, clubController.handleJoinRequest);
router.post('/:id/delete', requireAuth, clubController.deleteClub);

module.exports = router;
