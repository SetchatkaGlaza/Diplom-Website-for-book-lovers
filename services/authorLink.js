const { Author, Book } = require('../models');
const slugify = require('slugify');

/**
 * Связка «книга → автор»: находит автора по строке Books.author,
 * при отсутствии — создаёт запись. Возвращает author_id или null.
 * Используется при создании/редактировании книги, импорте и бэкфилде.
 */
async function findOrCreateAuthorByName(name) {
  const clean = (name || '').trim();
  if (!clean || clean.length < 2 || clean.length > 100) return null;

  const existing = await Author.findOne({ where: { name: clean } });
  if (existing) return existing;

  let slug = slugify(clean, { lower: true, locale: 'ru', strict: true }) || 'author';
  slug = slug.slice(0, 110);

  const slugOwner = await Author.findOne({ where: { slug } });
  const author = await Author.create({ name: clean, slug: slugOwner ? `${slug}-x` : slug });
  return author;
}

async function linkBookToAuthor(book) {
  if (!book || !book.author) return null;
  const author = await findOrCreateAuthorByName(book.author);
  if (author && book.author_id !== author.id) {
    await book.update({ author_id: author.id }, { silent: true });
  }
  return author;
}

module.exports = { findOrCreateAuthorByName, linkBookToAuthor };
