const test = require('node:test');
const assert = require('node:assert');
const {
  validateEmail,
  validatePersonName,
  validatePassword,
  validateSearchQuery,
  validatePlainText
} = require('../utils/validators');

// Контракт: валидаторы возвращают { value, error } — error === null значит «валидно».
const ok = (result) => result.error === null;
const bad = (result) => result.error !== null;

test('validateEmail: корректные адреса', () => {
  for (const email of ['user@test.ru', 'a.b+filter@sub.domain.io']) {
    assert.ok(ok(validateEmail(email)), `email ${email} должен пройти`);
  }
});

test('validateEmail: мусор отклоняется', () => {
  for (const email of ['', 'no-at-sign', 'a@b']) {
    assert.ok(bad(validateEmail(email)), `email ${email} должен быть отклонён`);
  }
});

test('validatePersonName: имя и двойные фамилии', () => {
  assert.ok(ok(validatePersonName('Анна', 'Имя')));
  assert.ok(ok(validatePersonName('Лев Толстой', 'Имя')));
  assert.ok(ok(validatePersonName('Мария-Антуанетта', 'Имя')));
});

test('validatePersonName: цифры и html отклоняются', () => {
  assert.ok(bad(validatePersonName('Хакер1337', 'Имя')));
  assert.ok(bad(validatePersonName('<script>', 'Имя')));
  assert.ok(bad(validatePersonName('', 'Имя')));
});

test('validatePassword: минимум 4 символа, цифра и заглавная', () => {
  assert.ok(ok(validatePassword('Password123')));
  assert.ok(bad(validatePassword('Sh1')), 'слишком короткий');
  assert.ok(bad(validatePassword('nodigit')), 'нет цифры и заглавной');
  assert.ok(bad(validatePassword('nonumber')), 'нет цифры');
  assert.ok(bad(validatePassword('Password')), 'нет цифры');
  assert.ok(bad(validatePassword('')));
});

test('validateSearchQuery: буквы/цифры/дефис/пробел — да, инъекции — нет', () => {
  assert.ok(ok(validateSearchQuery('война и мир', 'Поиск')));
  assert.ok(ok(validateSearchQuery('Гарри-Поттер 2', 'Поиск')));
  assert.ok(bad(validateSearchQuery("'; DROP TABLE users;--", 'Поиск')));
  assert.ok(bad(validateSearchQuery('union select', 'Поиск')));
  assert.ok(bad(validateSearchQuery('буква <img>', 'Поиск')));
});

test('validatePlainText: длина и html-теги', () => {
  assert.ok(ok(validatePlainText('Просто текст без тегов', 'Текст')));
  assert.ok(bad(validatePlainText('<b>жирный</b>', 'Текст')));
  assert.ok(bad(validatePlainText('', 'Текст', { required: true })));
  assert.ok(bad(validatePlainText('а'.repeat(6000), 'Текст', { max: 5000 })));
});
