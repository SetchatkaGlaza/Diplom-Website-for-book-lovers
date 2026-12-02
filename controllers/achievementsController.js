const achievementsService = require('../services/achievementsService');

/** Витрина достижений: для авторизованного — с прогрессом, для гостя — каталог. */
exports.getAchievements = async (req, res) => {
  try {
    const userId = req.session.user ? req.session.user.id : null;
    const achievements = await achievementsService.computeForUser(userId);
    const summary = achievementsService.summarize(achievements);

    res.render('achievements/index', {
      title: 'Достижения',
      achievements,
      summary,
      TIER_LABELS: achievementsService.TIER_LABELS
    });
  } catch (error) {
    console.error('Ошибка при загрузке достижений:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/profile');
  }
};
