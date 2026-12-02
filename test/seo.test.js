const test = require('node:test');
const assert = require('node:assert');
const slugify = require('slugify');

// SEO-утилиты Фазы F: slug-совместимость с Author.buildSlug (без БД)
test('slugify с локалью ru: русские имена транслитерируются в slug', () => {
  const slug = slugify('Михаил Булгаков', { lower: true, locale: 'ru', strict: true });
  assert.ok(slug && slug === slug.toLowerCase(), 'slug в нижнем регистре');
  assert.ok(!/[\u0400-\u04FF]/.test(slug), 'slug без кириллицы');
  assert.ok(!/\s/.test(slug), 'slug без пробелов');
});

test('slugify: спецсимволы удаляются (strict)', () => {
  const slug = slugify('Оно! <1000>', { lower: true, locale: 'ru', strict: true });
  assert.ok(!/[<>!]/.test(slug));
});

test('robots/sitemap контроллер экспортирует обработчики', () => {
  const controller = require('../controllers/seoController');
  assert.strictEqual(typeof controller.getSitemap, 'function');
  assert.strictEqual(typeof controller.getRobots, 'function');
});
