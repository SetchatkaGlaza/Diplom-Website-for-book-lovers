const test = require('node:test');
const assert = require('node:assert');
const {
  CATALOG,
  TIER_LABELS,
  summarize
} = require('../services/achievementsService');

test('Каталог достижений: уникальные коды и корректные тировые метки', () => {
  const codes = new Set(CATALOG.map((a) => a.code));
  assert.strictEqual(codes.size, CATALOG.length, 'коды достижений должны быть уникальны');
  for (const achievement of CATALOG) {
    assert.ok(TIER_LABELS[achievement.tier], `тир ${achievement.tier} имеет метку`);
    assert.ok(achievement.target > 0, `цель ${achievement.code} положительна`);
    assert.ok(achievement.icon.startsWith('fa-'), `иконка ${achievement.code} — Font Awesome`);
  }
});

test('Каталог достижений: метрики в известном наборе', () => {
  const allowed = new Set([
    'booksRead', 'pagesRead', 'wishlist', 'reviews', 'reviewLikes',
    'discussions', 'topics', 'forumPosts', 'messages',
    'clubMemberships', 'clubsOwned', 'streak'
  ]);
  for (const achievement of CATALOG) {
    assert.ok(allowed.has(achievement.metric), `метрика ${achievement.metric} вычисляется`);
  }
});

test('summarize: считает только earned', () => {
  const summary = summarize([
    { code: 'a', earned: true },
    { code: 'b', earned: false },
    { code: 'c', earned: true }
  ]);
  assert.strictEqual(summary.earnedCount, 2);
  assert.strictEqual(summary.totalCount, 3);
  assert.strictEqual(summary.earned.length, 2);
});
