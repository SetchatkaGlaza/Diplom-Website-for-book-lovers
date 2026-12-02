const { Author, Book } = require('../models');
const { getCoverUrl } = require('../utils/imageUrls');

/** Список авторов с количеством книг (для витрины /authors). */
exports.getAuthors = async (req, res) => {
  try {
    const authors = await Author.findAll({
      order: [['name', 'ASC']],
      include: [{ model: Book, as: 'books', attributes: ['id'] }]
    });

    const authorCards = authors.map((author) => ({
      id: author.id,
      name: author.name,
      slug: author.slug,
      bio: author.bio,
      booksCount: (author.books || []).length,
      bioPreview: author.bio
        ? (author.bio.length > 160 ? `${author.bio.slice(0, 160)}…` : author.bio)
        : null
    }));

    res.render('authors/index', {
      title: 'Авторы',
      authors: authorCards
    });
  } catch (error) {
    console.error('Ошибка при загрузке авторов:', error);
    req.flash('error', 'Не удалось загрузить авторов');
    res.redirect('/books');
  }
};

/** Страница автора: био + книги. */
exports.getAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      where: { slug: req.params.slug },
      include: [{
        model: Book,
        as: 'books',
        include: [{ model: Author, as: 'authorProfile', attributes: ['id'] }]
      }]
    });

    if (!author) {
      req.flash('error', 'Автор не найден');
      return res.redirect('/authors');
    }

    const books = (author.books || [])
      .map((book) => ({
        ...book.toJSON(),
        coverUrl: getCoverUrl(book.cover_image, book.cover_public_id)
      }))
      .sort((a, b) => (b.average_rating || 0) - (a.average_rating || 0));

    res.render('authors/show', {
      title: `Автор: ${author.name}`,
      author: { ...author.toJSON(), books }
    });
  } catch (error) {
    console.error('Ошибка при загрузке автора:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/authors');
  }
};
