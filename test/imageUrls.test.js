const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { getCoverUrl, getAvatarUrl } = require('../utils/imageUrls');

test('getCoverUrl: http-обложка возвращается как есть', () => {
  const url = getCoverUrl('https://res.cloudinary.com/demo/cover.jpg', null);
  assert.strictEqual(url, 'https://res.cloudinary.com/demo/cover.jpg');
});

test('getCoverUrl: отсутствующая локальная обложка → дефолт', () => {
  assert.strictEqual(
    getCoverUrl('nope-not-exists.jpg', null),
    '/images/covers/default-book-cover.jpg'
  );
});

test('getCoverUrl: дефолтное имя → дефолтный путь', () => {
  assert.strictEqual(
    getCoverUrl('default-book-cover.jpg', null),
    '/images/covers/default-book-cover.jpg'
  );
});

test('getCoverUrl: существующая локальная обложка → /images/covers/<имя>', () => {
  const dir = path.join(__dirname, '..', 'public', 'images', 'covers');
  const probe = 'test-f-проверка.jpg';
  const probePath = path.join(dir, probe);
  const existed = fs.existsSync(probePath);
  if (!existed) fs.writeFileSync(probePath, '');
  try {
    assert.strictEqual(getCoverUrl(probe, null), `/images/covers/${probe}`);
  } finally {
    if (!existed) fs.unlinkSync(probePath);
  }
});

test('getAvatarUrl: http-аватар возвращается как есть', () => {
  assert.strictEqual(
    getAvatarUrl('https://res.cloudinary.com/demo/avatar.png', null),
    'https://res.cloudinary.com/demo/avatar.png'
  );
});

test('getAvatarUrl: отсутствующий локальный файл → дефолт', () => {
  assert.strictEqual(
    getAvatarUrl('nope-not-exists.png', null),
    '/images/avatars/default-avatar.png'
  );
});

test('getAvatarUrl: дефолтное имя → дефолтный путь', () => {
  assert.strictEqual(
    getAvatarUrl('default-avatar.png', null),
    '/images/avatars/default-avatar.png'
  );
});
