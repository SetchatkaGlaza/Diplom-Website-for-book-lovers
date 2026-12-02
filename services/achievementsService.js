const {
  UserBook, Review, ReviewLike, BookDiscussion,
  ForumTopic, ForumPost, DirectMessage,
  Club, ClubMember
} = require('../models');
const { Op } = require('sequelize');

/**
 * Достижения вычисляются на лету по статистике пользователя (без отдельной таблицы —
 * фиксация даты получения не требуется по ТЗ, витрина строится из текущих метрик).
 * Каждое достижение: { code, name, description, icon, tier, current, target }.
 */
const CATALOG = [
  // Полка-память
  { code: 'first-book', name: 'Первая книга', description: 'Отметьте первую прочитанную книгу на полке', icon: 'fa-book-open', tier: 'bronze', metric: 'booksRead', target: 1 },
  { code: 'five-books', name: 'Пятёрка', description: 'Прочитайте 5 книг', icon: 'fa-books', tier: 'bronze', metric: 'booksRead', target: 5 },
  { code: 'ten-books', name: 'Библиофил', description: 'Прочитайте 10 книг', icon: 'fa-book', tier: 'silver', metric: 'booksRead', target: 10 },
  { code: 'twentyfive-books', name: 'Книжный червь', description: 'Прочитайте 25 книг', icon: 'fa-worm', tier: 'gold', metric: 'booksRead', target: 25 },
  { code: 'fifty-books', name: 'Марафонец', description: 'Прочитайте 50 книг', icon: 'fa-medal', tier: 'platinum', metric: 'booksRead', target: 50 },
  { code: 'thousand-pages', name: 'Тысячестраничник', description: 'Осильте 1000 страниц на полке', icon: 'fa-file-lines', tier: 'silver', metric: 'pagesRead', target: 1000 },
  { code: 'wishlist-ten', name: 'Коллекционер', description: 'Соберите 10 книг в «Хочу прочитать»', icon: 'fa-list-check', tier: 'bronze', metric: 'wishlist', target: 10 },

  // Рецензии
  { code: 'first-review', name: 'Критик', description: 'Напишите первую рецензию', icon: 'fa-pen-nib', tier: 'bronze', metric: 'reviews', target: 1 },
  { code: 'five-reviews', name: 'Обозреватель', description: 'Напишите 5 рецензий', icon: 'fa-newspaper', tier: 'silver', metric: 'reviews', target: 5 },
  { code: 'fifteen-reviews', name: 'Знаток', description: 'Напишите 15 рецензий', icon: 'fa-award', tier: 'gold', metric: 'reviews', target: 15 },
  { code: 'liked-reviews', name: 'Признание', description: 'Получите 10 лайков на рецензии', icon: 'fa-thumbs-up', tier: 'gold', metric: 'reviewLikes', target: 10 },

  // Активность и стрики
  { code: 'streak-3', name: 'Разогрев', description: 'Держите стрик 3 дня подряд', icon: 'fa-fire', tier: 'bronze', metric: 'streak', target: 3 },
  { code: 'streak-14', name: 'Две недели огня', description: 'Держите стрик 14 дней подряд', icon: 'fa-fire-flame-curved', tier: 'silver', metric: 'streak', target: 14 },
  { code: 'streak-30', name: 'Месяц чтения', description: 'Держите стрик 30 дней подряд', icon: 'fa-bolt', tier: 'platinum', metric: 'streak', target: 30 },
  { code: 'first-discussion', name: 'Собеседник', description: 'Оставьте сообщение в обсуждении книги', icon: 'fa-comment-dots', tier: 'bronze', metric: 'discussions', target: 1 },

  // Сообщество
  { code: 'first-topic', name: 'Открыватель тем', description: 'Создайте тему на форуме', icon: 'fa-bullhorn', tier: 'bronze', metric: 'topics', target: 1 },
  { code: 'forum-ten', name: 'Голос форума', description: 'Оставьте 10 сообщений на форуме', icon: 'fa-comments', tier: 'silver', metric: 'forumPosts', target: 10 },
  { code: 'first-dm', name: 'Знакомый', description: 'Отправьте первое личное сообщение', icon: 'fa-paper-plane', tier: 'bronze', metric: 'messages', target: 1 },
  { code: 'club-member', name: 'Командный игрок', description: 'Станьте активным участником клуба', icon: 'fa-users', tier: 'bronze', metric: 'clubMemberships', target: 1 },
  { code: 'club-owner', name: 'Основатель', description: 'Создайте собственный клуб', icon: 'fa-flag', tier: 'gold', metric: 'clubsOwned', target: 1 }
];

const TIER_LABELS = {
  bronze: 'Бронза',
  silver: 'Серебро',
  gold: 'Золото',
  platinum: 'Платина'
};

/**
 * Стрик считается так же, как в профиле: дни подряд с активностью
 * (обновление/завершение полки или рецензия), допускается старт с вчера.
 */
async function computeStreak(userId) {
  const activityDates = new Set(
    (await UserBook.findAll({
      where: { user_id: userId },
      attributes: ['updatedAt', 'finished_at']
    })).flatMap((entry) => {
      const dates = [entry.updatedAt.toISOString().slice(0, 10)];
      if (entry.finished_at) dates.push(new Date(entry.finished_at).toISOString().slice(0, 10));
      return dates;
    })
  );
  (await Review.findAll({
    where: { user_id: userId },
    attributes: ['updatedAt']
  })).forEach((r) => activityDates.add(r.updatedAt.toISOString().slice(0, 10)));

  let streak = 0;
  const cursor = new Date();
  if (!activityDates.has(cursor.toISOString().slice(0, 10))) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  while (activityDates.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

/**
 * Возвращает каталог достижений с прогрессом и флагом earned.
 * Затраты: ~12 count-запросов + 2 findAll (приемлемо для страницы витрины).
 */
async function computeForUser(userId) {
  if (!userId) {
    return CATALOG.map((a) => ({ ...a, current: 0, earned: false, percent: 0 }));
  }

  const [
    booksRead, wishlist, pagesAgg, reviews, reviewLikes,
    discussions, topics, forumPosts, messages,
    clubMemberships, clubsOwned, streak
  ] = await Promise.all([
    UserBook.count({ where: { user_id: userId, status: 'read' } }),
    UserBook.count({ where: { user_id: userId, status: 'want_to_read' } }),
    UserBook.sum('pages_read', { where: { user_id: userId } }),
    Review.count({ where: { user_id: userId, is_moderated: true } }),
    ReviewLike.count({ where: { user_id: userId, type: 'like' } }),
    BookDiscussion.count({ where: { user_id: userId } }),
    ForumTopic.count({ where: { user_id: userId } }),
    ForumPost.count({ where: { user_id: userId } }),
    DirectMessage.count({ where: { sender_id: userId } }),
    ClubMember.count({ where: { user_id: userId, status: 'active' } }),
    Club.count({ where: { owner_id: userId } }),
    computeStreak(userId)
  ]);

  const metrics = {
    booksRead: booksRead || 0,
    wishlist: wishlist || 0,
    pagesRead: pagesAgg || 0,
    reviews,
    reviewLikes,
    discussions,
    topics,
    forumPosts,
    messages,
    clubMemberships,
    clubsOwned,
    streak
  };

  return CATALOG.map((a) => {
    const current = Math.min(metrics[a.metric] || 0, a.target);
    return {
      ...a,
      current,
      earned: (metrics[a.metric] || 0) >= a.target,
      percent: Math.min(100, Math.round(((metrics[a.metric] || 0) / a.target) * 100))
    };
  });
}

function summarize(achievements) {
  const earned = achievements.filter((a) => a.earned);
  return {
    earnedCount: earned.length,
    totalCount: achievements.length,
    earned
  };
}

module.exports = { CATALOG, TIER_LABELS, computeForUser, summarize };
