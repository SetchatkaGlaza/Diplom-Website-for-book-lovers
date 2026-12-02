const { Collection, CollectionBook, Book, Author } = require('../models');
const { getCoverUrl } = require('../utils/imageUrls');

function decorateBook(book) {
  return { ...book.toJSON(), coverUrl: getCoverUrl(book.cover_image, book.cover_public_id) };
}

/** Витрина подборок: опубликованные, с количеством книг и превью обложек. */
exports.getCollections = async (req, res) => {
  try {
    const collections = await Collection.findAll({
      where: { is_published: true },
      order: [['sort_order', 'ASC'], ['createdAt', 'DESC']],
      include: [{
        model: CollectionBook,
        as: 'items',
        required: false,
        include: [{ model: Book, as: 'book', include: [{ model: Author, as: 'authorProfile', attributes: ['id'] }] }]
      }]
    });

    const cards = collections.map((collection) => {
      const items = (collection.items || [])
        .slice()
        .sort((a, b) => a.position - b.position);
      return {
        id: collection.id,
        title: collection.title,
        slug: collection.slug,
        description: collection.description,
        icon: collection.icon || 'fa-layer-group',
        booksCount: items.length,
        previewCovers: items.slice(0, 4).map((item) => (item.book ? decorateBook(item.book) : null)).filter(Boolean)
      };
    });

    res.render('collections/index', {
      title: 'Подборки',
      collections: cards
    });
  } catch (error) {
    console.error('Ошибка при загрузке подборок:', error);
    req.flash('error', 'Не удалось загрузить подборки');
    res.redirect('/books');
  }
};

/** Страница подборки: книги в порядке позиций + заметки составителя. */
exports.getCollection = async (req, res) => {
  try {
    const collection = await Collection.findOne({
      where: { slug: req.params.slug, is_published: true },
      include: [{
        model: CollectionBook,
        as: 'items',
        include: [{
          model: Book,
          as: 'book',
          include: [{ model: Author, as: 'authorProfile', attributes: ['id'] }]
        }]
      }]
    });

    if (!collection) {
      req.flash('error', 'Подборка не найдена');
      return res.redirect('/collections');
    }

    const books = (collection.items || [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        position: item.position,
        note: item.note,
        book: item.book ? decorateBook(item.book) : null
      }))
      .filter((entry) => entry.book);

    res.render('collections/show', {
      title: collection.title,
      collection: { ...collection.toJSON(), books }
    });
  } catch (error) {
    console.error('Ошибка при загрузке подборки:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/collections');
  }
};
