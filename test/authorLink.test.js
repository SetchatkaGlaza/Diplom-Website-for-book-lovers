const test = require('node:test');
const assert = require('node:assert');

// Сервис привязки авторов: без БД проверяем экспортируемый контракт
const authorLink = require('../services/authorLink');

test('authorLink: экспортирует findOrCreateAuthorByName и linkBookToAuthor', () => {
  assert.strictEqual(typeof authorLink.findOrCreateAuthorByName, 'function');
  assert.strictEqual(typeof authorLink.linkBookToAuthor, 'function');
});

test('authorLink: пустые/короткие имена вернут null (без БД не падаем на валидации)', async () => {
  // findOrCreateAuthorByName при пустом имени возвращает null ДО обращения к БД
  const result = await authorLink.findOrCreateAuthorByName('');
  assert.strictEqual(result, null);
  const oneChar = await authorLink.findOrCreateAuthorByName('Я');
  assert.strictEqual(oneChar, null);
});
