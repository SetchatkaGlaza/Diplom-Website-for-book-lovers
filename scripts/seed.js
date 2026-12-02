require('dotenv').config({ quiet: true });
const bcrypt = require('bcrypt');
const sequelize = require('../config/database');
const { User, Genre, Book, ForumCategory } = require('../models');

const GENRES = ['Классика', 'Фантастика', 'Фэнтези', 'Детектив', 'Роман', 'Психология', 'Приключения', 'Ужасы'];

const BOOKS = [
  { title: 'Война и мир', author: 'Лев Толстой', genre: 'Классика', year: 1869, pages: 1225, publisher: 'Эксмо', description: 'Эпический роман о войне 1812 года и жизни русского общества.' },
  { title: 'Преступление и наказание', author: 'Фёдор Достоевский', genre: 'Классика', year: 1866, pages: 671, publisher: 'Азбука', description: 'История Родиона Раскольникова и его преступления.' },
  { title: 'Мастер и Маргарита', author: 'Михаил Булгаков', genre: 'Фантастика', year: 1967, pages: 384, publisher: 'АСТ', description: 'Сатирический роман о визите Воланда в Москву.' },
  { title: 'Дюна', author: 'Фрэнк Герберт', genre: 'Фантастика', year: 1965, pages: 704, publisher: 'АСТ', description: 'Фантастический роман о планете Арракис и политике империи.' },
  { title: '1984', author: 'Джордж Оруэлл', genre: 'Фантастика', year: 1949, pages: 328, publisher: 'АСТ', description: 'Антиутопия о тоталитарном обществе и Большом Брате.' },
  { title: 'Граф Монте-Кристо', author: 'Александр Дюма', genre: 'Приключения', year: 1844, pages: 1276, publisher: 'Азбука', description: 'История Эдмона Дантеса, несправедливо заключённого в тюрьму.' },
  { title: 'Гордость и предубеждение', author: 'Джейн Остин', genre: 'Роман', year: 1813, pages: 432, publisher: 'Азбука', description: 'Комедия о нравах английского общества начала XIX века.' },
  { title: 'Евгений Онегин', author: 'Александр Пушкин', genre: 'Классика', year: 1833, pages: 320, publisher: 'Эксмо', description: 'Роман в стихах о светском дворянине Евгении Онегине.' },
  { title: 'Три товарища', author: 'Эрих Мария Ремарк', genre: 'Роман', year: 1936, pages: 416, publisher: 'АСТ', description: 'История трёх друзей в послевоенной Германии.' },
  { title: 'Властелин колец', author: 'Джон Толкин', genre: 'Фэнтези', year: 1954, pages: 1216, publisher: 'АСТ', description: 'Эпическое путешествие Фродо и Братства Кольца.' },
  { title: 'Гарри Поттер и философский камень', author: 'Джоан Роулинг', genre: 'Фэнтези', year: 1997, pages: 432, publisher: 'Росмэн', description: 'Первый год Гарри Поттера в Хогвартсе.' },
  { title: 'Игра престолов', author: 'Джордж Мартин', genre: 'Фэнтези', year: 1996, pages: 835, publisher: 'АСТ', description: 'Борьба знатных домов за Железный трон.' },
  { title: 'Шерлок Холмс. Этюд в багровых тонах', author: 'Артур Конан Дойл', genre: 'Детектив', year: 1887, pages: 256, publisher: 'Азбука', description: 'Первое дело Холмса и Ватсона.' },
  { title: 'Агата Кристи. Десять негритят', author: 'Агата Кристи', genre: 'Детектив', year: 1939, pages: 272, publisher: 'Эксмо', description: 'Десять гостей на острове, каждый со своим секретом.' },
  { title: 'Психология влияния', author: 'Роберт Чалдини', genre: 'Психология', year: 1984, pages: 416, publisher: 'Питер', description: 'Как люди поддаются влиянию и как этому противостоять.' },
  { title: 'Атомные привычки', author: 'Джеймс Клир', genre: 'Психология', year: 2018, pages: 320, publisher: 'Альпина', description: 'Как маленькие изменения приводят к большим результатам.' },
  { title: 'Оно', author: 'Стивен Кинг', genre: 'Ужасы', year: 1986, pages: 1248, publisher: 'АСТ', description: 'Клуб неудачников против древнего зла в Дерри.' },
  { title: 'Дракула', author: 'Брэм Стокер', genre: 'Ужасы', year: 1897, pages: 418, publisher: 'Азбука', description: 'Эпистолярный роман о графе Дракуле.' },
  { title: 'Остров сокровищ', author: 'Роберт Стивенсон', genre: 'Приключения', year: 1883, pages: 288, publisher: 'Эксмо', description: 'Джим Хокинс и карта сокровищ капитана Флинта.' },
  { title: 'Анна Каренина', author: 'Лев Толстой', genre: 'Классика', year: 1878, pages: 864, publisher: 'Эксмо', description: 'Трагическая история Анны Карениной.' }
];

const CATEGORIES = [
  { name: 'Обсуждение книг', description: 'Обсуждаем прочитанное и делимся впечатлениями', icon: 'fa-book' },
  { name: 'Рекомендации', description: 'Советуем книги друг другу', icon: 'fa-star' },
  { name: 'Книжный клуб', description: 'Книга месяца и совместное чтение', icon: 'fa-users' },
  { name: 'Вопросы и помощь', description: 'Спрашиваем и отвечаем', icon: 'fa-question-circle' }
];

async function seed() {
  await sequelize.authenticate();
  await sequelize.sync({ alter: process.env.DB_SYNC_ALTER === 'true' });

  const hash = async (pw) => bcrypt.hash(pw, 10);

  const [admin] = await User.findOrCreate({
    where: { email: process.env.SEED_ADMIN_EMAIL || 'admin@booklovers.ru' },
    defaults: {
      name: 'Администратор',
      email: process.env.SEED_ADMIN_EMAIL || 'admin@booklovers.ru',
      password_hash: await hash(process.env.SEED_ADMIN_PASSWORD || 'Admin123'),
      role: 'admin'
    }
  });

  await User.findOrCreate({
    where: { email: process.env.SEED_MOD_EMAIL || 'mod@booklovers.ru' },
    defaults: {
      name: 'Модератор',
      email: process.env.SEED_MOD_EMAIL || 'mod@booklovers.ru',
      password_hash: await hash(process.env.SEED_MOD_PASSWORD || 'Mod12345'),
      role: 'moderator'
    }
  });

  await User.findOrCreate({
    where: { email: process.env.SEED_USER_EMAIL || 'user@booklovers.ru' },
    defaults: {
      name: 'Читатель',
      email: process.env.SEED_USER_EMAIL || 'user@booklovers.ru',
      password_hash: await hash(process.env.SEED_USER_PASSWORD || 'User1234'),
      role: 'user'
    }
  });

  const genreByName = {};
  for (const name of GENRES) {
    const [genre] = await Genre.findOrCreate({ where: { name } });
    genreByName[name] = genre;
  }

  for (const data of BOOKS) {
    const genre = genreByName[data.genre];
    await Book.findOrCreate({
      where: { title: data.title, author: data.author },
      defaults: {
        title: data.title,
        author: data.author,
        genre_id: genre ? genre.id : null,
        year: data.year,
        pages: data.pages,
        publisher: data.publisher,
        description: data.description,
        cover_image: 'default-book-cover.jpg'
      }
    });
  }

  for (const [index, cat] of CATEGORIES.entries()) {
    await ForumCategory.findOrCreate({
      where: { name: cat.name },
      defaults: { ...cat, sort_order: index, created_by: admin.id }
    });
  }

  console.log('Seed готов: пользователи, жанры, книги, категории форума.');
  await sequelize.close();
}

seed().catch((error) => {
  console.error('Ошибка seed:', error);
  process.exit(1);
});
