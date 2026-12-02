/**
 * Общий модуль тестовых данных «Книгоман» (финальная сборка).
 *
 * Используется двумя сценариями:
 *  - `npm run demo`      — pg-mem (база в памяти), mode='demo': пересоздаёт схему force:true;
 *  - `npm run seed`      — реальный PostgreSQL (локально или Railway), mode='seed': sync alter.
 *
 * ВАЖНО: этот модуль НЕ применяет pg-mem-патчи — их делает scripts/demo.js
 * до загрузки моделей (ENUM→STRING, JSONB→JSON, снятие self-FK).
 */
const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');
const {
  User, Genre, Book, Review, UserBook,
  ForumCategory, ForumTopic, ForumPost,
  BookDiscussion, DirectMessage, UserBlock,
  Club, ClubMember, ClubPost,
  Author, Collection, CollectionBook, SupportTicket, UserReport
} = require('../models');
const { recalcBookRating } = require('../services/bookStats');
const sequelize = require('../config/database');


// Обложки (финальный визуал): AI-обложки для ключевых книг,
// для остальных — процедурные SVG (scripts/generate-covers.js).
const AI_COVER_SLUGS = new Set([
  'vojna-i-mir', 'master-i-margarita', 'dyuna', 'prestuplenie-i-nakazanie',
  '1984', 'gordost-i-predubezhdenie', 'vlastelin-kolec', 'igra-prestolov',
  'ono', 'tri-tovarisha',
  'garri-potter-i-filosofskij-kamen', 'psihologiya-vliyaniya', 'graf-monte-kristo',
  'anna-karenina', '451-gradus-po-farengejtu', 'hobbit-ili-tuda-i-obratno',
  'malenkij-princ', 'zelyonaya-milya', 'cvety-dlya-eldzhernona', 'drakula',
  'lev-koldunya-i-platyanoj-shkaf', 'master-samuraj-o-zhizni-i-smerti',
  'metro-2033', 'puti-vo-sne', 'igry-v-kotorye-igrayut-lyudi',
  'dumaj-medlenno-reshaj-bystro', 'devushka-s-tatuirovkoj-drakona',
  'sobaka-baskervilej', 'ubijstvo-v-vostochnom-ekspresse',
  'sobache-serdce', 'idiot', 'bratya-karamazovy', 'evgenij-onegin',
  'myortvye-dushi', 'kapitanskaya-dochka', 'starik-i-more',
  'nad-propastyu-vo-rzhi', 'sto-let-odinochestva',
  'faust', 'ostrov-sokrovish', 'desyat-negrityat', 'etyud-v-bagrovyh-tonah',
  'marsianin', 'osnovanie', 'giperion', 'vino-iz-oduvanchikov',
  'atomnye-privychki', 'dva-kapitana'
]);

function coverFileFor(title, genre) {
  const slugify = require('slugify');
  const slug = slugify(title, { lower: true, locale: 'ru', strict: true }) || 'default';
  if (AI_COVER_SLUGS.has(slug)) return `cover-${slug}.jpg`;
  const svgPath = path.join(__dirname, '..', 'public', 'images', 'covers', 'svg', `cover-${slug}.svg`);
  if (fs.existsSync(svgPath)) return `svg/cover-${slug}.svg`;
  return 'default-book-cover.jpg';
}

const GENRES = ['Классика', 'Фантастика', 'Фэнтези', 'Детектив', 'Роман', 'Психология', 'Приключения', 'Ужасы'];

const BOOKS = [
  { title: 'Война и мир', author: 'Лев Толстой', genre: 'Классика', year: 1869, pages: 1225, publisher: 'Эксмо', description: 'Роман-эпопея Льва Толстого, описывающий русское общество в эпоху войн против Наполеона. Четыре тома переплетают судьбы более чем пятисот героев — от императоров до простых солдат. Это история о любви, долге, чести и поиске смысла жизни.' },
  { title: 'Преступление и наказание', author: 'Фёдор Достоевский', genre: 'Классика', year: 1866, pages: 671, publisher: 'Азбука', description: 'Родион Раскольников, бывший студент, придумывает теорию о «праве сильных» и решается на убийство. Роман о цене преступления, муках совести и возможности искупления.' },
  { title: 'Мастер и Маргарита', author: 'Михаил Булгаков', genre: 'Фантастика', year: 1967, pages: 384, publisher: 'АСТ', description: 'Визит Воланда и его свиты в Москву 1930-х годов, история Мастера и его романа о Понтии Пилате. Самый загадочный и любимый читателями роман русской литературы XX века.' },
  { title: 'Дюна', author: 'Фрэнк Герберт', genre: 'Фантастика', year: 1965, pages: 704, publisher: 'АСТ', description: 'Планета Арракис — единственный источник самой ценной субстанции во вселенной. Политические интриги великих домов, экология пустыни и пробуждение Пола Атрейдеса.' },
  { title: '1984', author: 'Джордж Оруэлл', genre: 'Фантастика', year: 1949, pages: 328, publisher: 'АСТ', description: 'Тоталитарное государство Океания, где Большой Брат следит за каждым. Уинстон Смит пытается сохранить свободу мысли в мире переписанной истории и новояза.' },
  { title: 'Граф Монте-Кристо', author: 'Александр Дюма', genre: 'Приключения', year: 1844, pages: 1276, publisher: 'Азбука', description: 'Эдмон Дантес несправедливо осуждён в день свадьбы. Побег из замка Иф, сокровища острова Монте-Кристо и великолепный план возмездия обидчикам.' },
  { title: 'Гордость и предубеждение', author: 'Джейн Остин', genre: 'Роман', year: 1813, pages: 432, publisher: 'Азбука', description: 'Элизабет Беннет и мистер Дарси — история о том, как гордость и предубеждение мешают двум умным людям признаться в любви. Классическая английская комедия нравов.' },
  { title: 'Евгений Онегин', author: 'Александр Пушкин', genre: 'Классика', year: 1833, pages: 320, publisher: 'Эксмо', description: '«Энциклопедия русской жизни» — роман в стихах о светском денди Онегине, Татьяне, её письме и роковой дуэли.' },
  { title: 'Три товарища', author: 'Эрих Мария Ремарк', genre: 'Роман', year: 1936, pages: 416, publisher: 'АСТ', description: 'Германия 1920-х. Три фронтовых товарища держатся друг за друга среди безработицы и хаоса. История дружбы, любви и трагедии ремарковского поколения.' },
  { title: 'Властелин колец', author: 'Джон Толкин', genre: 'Фэнтези', year: 1954, pages: 1216, publisher: 'АСТ', description: 'Хоббит Фродо должен унести Кольцо Всевластия в Мордор и уничтожить его. Эпическое путешествие, изменившее жанр фэнтези навсегда.' },
  { title: 'Гарри Поттер и философский камень', author: 'Джоан Роулинг', genre: 'Фэнтези', year: 1997, pages: 432, publisher: 'Росмэн', description: 'Мальчик, выживший после смертельного заклятия, узнаёт, что он волшебник. Первый год в Хогвартсе, дружба, квиддич и тайна философского камня.' },
  { title: 'Игра престолов', author: 'Джордж Мартин', genre: 'Фэнтези', year: 1996, pages: 835, publisher: 'АСТ', description: 'Зима близко. Борьба знатных домов Вестероса за Железный трон на фоне пробуждения древней угрозы за Стеной.' },
  { title: 'Этюд в багровых тонах', author: 'Артур Конан Дойл', genre: 'Детектив', year: 1887, pages: 256, publisher: 'Азбука', description: 'Первое дело Шерлока Холмса. Знакомство доктора Ватсона с гениальным сыщиком и загадочное убийство в пустом доме на Брикстон-роуд.' },
  { title: 'Десять негритят', author: 'Агата Кристи', genre: 'Детектив', year: 1939, pages: 272, publisher: 'Эксмо', description: 'Десять незнакомцев приглашены на уединённый остров. Один за другим они погибают в соответствии с мрачной детской считалкой. Лучший детектив всех времён.' },
  { title: 'Психология влияния', author: 'Роберт Чалдини', genre: 'Психология', year: 1984, pages: 416, publisher: 'Питер', description: 'Почему мы говорим «да»? Классическая работа о шести принципах убеждения: взаимности, дефиците, авторитете, последовательности, симпатии и социальном доказательстве.' },
  { title: 'Атомные привычки', author: 'Джеймс Клир', genre: 'Психология', year: 2018, pages: 320, publisher: 'Альпина', description: 'Как маленькие ежедневные изменения дают огромные результаты на дистанции. Практическая система формирования хороших привычек и искоренения плохих.' },
  { title: 'Оно', author: 'Стивен Кинг', genre: 'Ужасы', year: 1986, pages: 1248, publisher: 'АСТ', description: 'Городок Дерри, штат Мэн. Каждые двадцать семь лет пробуждается древнее зло, принимающее облик страхов детей. Семь друзей против вечного кошмара.' },
  { title: 'Дракула', author: 'Брэм Стокер', genre: 'Ужасы', year: 1897, pages: 418, publisher: 'Азбука', description: 'Эпистолярный роман, породивший весь жанр вампирской литературы. Граф Дракула пересекает океан, а Джонатан Харкер и его друзья бросают ему вызов.' },
  { title: 'Остров сокровищ', author: 'Роберт Стивенсон', genre: 'Приключения', year: 1883, pages: 288, publisher: 'Эксмо', description: 'Джим Хокинс находит карту сокровищ капитана Флинта. Наём корабля, фальшивая команда, Одноногий Сильвер и «пятнадцать человек на сундук мертвеца».' },
  { title: 'Анна Каренина', author: 'Лев Толстой', genre: 'Классика', year: 1878, pages: 864, publisher: 'Эксмо', description: '«Все счастливые семьи похожи друг на друга...» Трагедия Анны, бросившей всё ради любви, и параллельная линия любви Левина и Кити.' },
  { title: 'Собачье сердце', author: 'Михаил Булгаков', genre: 'Классика', year: 1925, pages: 288, publisher: 'Эксмо', description: 'Профессор Преображенский превращает пса Шарика в человека. Гениальная сатира о том, что нельзя сделать человека «в лабораторных условиях» без воспитания и культуры.' },
  { title: 'Мёртвые души', author: 'Николай Гоголь', genre: 'Классика', year: 1842, pages: 352, publisher: 'Эксмо', description: 'Павел Чичиков скупает у помещиков умерших крестьян, числящихся в ревизских сказках. Поэма-путешествие по галерее типов России XIX века.' },
  { title: 'Идиот', author: 'Фёдор Достоевский', genre: 'Классика', year: 1869, pages: 656, publisher: 'Азбука', description: 'Князь Мышкин, «идеально прекрасный человек», попадает в петербургское общество. Попытка доброты без защитной брони — и трагедия, которую она обрекает.' },
  { title: 'Капитанская дочка', author: 'Александр Пушкин', genre: 'Классика', year: 1836, pages: 256, publisher: 'Эксмо', description: 'Пугачёвское восстание глазами дворянина Гринёва: любовь, честь, милость врага и знаменитый заячий тулупчик. Школьная классика, читаемая запоем во взрослом возрасте.' },
  { title: 'Фауст', author: 'Иоганн Гёте', genre: 'Классика', year: 1808, pages: 480, publisher: 'Эксмо', description: 'Учёный заключает сделку с Мефистофелем: все познания мира в обмен на душу. Вершина немецкой поэзии и вечный вопрос о границах человеческих желаний.' },
  { title: 'Братья Карамазовы', author: 'Фёдор Достоевский', genre: 'Классика', year: 1880, pages: 960, publisher: 'Азбука', description: 'Убийство отца и суд над сыном. Последний роман Достоевского — о вере, свободе и цене каждого слезинки ребёнка.' },
  { title: 'Старик и море', author: 'Эрнест Хемингуэй', genre: 'Классика', year: 1952, pages: 128, publisher: 'АСТ', description: 'Старый рыбак Сантьяго выходит в открытое море за крупной добычей. Три дня борьбы с марлином и с самим собой. Пулитцеровская премия и Нобелевский лауреат.' },
  { title: 'Над пропастью во ржи', author: 'Джером Сэлинджер', genre: 'Роман', year: 1951, pages: 272, publisher: 'Эксмо', description: 'Холден Колфилд сбегает из школы и бродит по Нью-Йорку. Самый честный роман о взрослении, который много лет запрещали и много лет любили.' },
  { title: 'Вино из одуванчиков', author: 'Рэй Брэдбери', genre: 'Роман', year: 1957, pages: 288, publisher: 'Эксмо', description: 'Лето 1928 года в маленьком городке Гринтаун: вино из одуванчиков, таперы-обувщики и машина времени. Ностальгическая проза о том, как чувствует время двенадцатилетний мальчик.' },
  { title: 'Три метра над уровнем неба', author: 'Федерико Моччиа', genre: 'Роман', year: 2004, pages: 320, publisher: 'АСТ', description: 'Мотоциклы, ночной Рим и любовь с первого взгляда: Баби и Степ — история, ставшая культовой у юных читателей Европы.' },
  { title: 'Сто лет одиночества', author: 'Габриэль Гарсиа Маркес', genre: 'Роман', year: 1967, pages: 512, publisher: 'АСТ', description: 'Шесть поколений семьи Буэндиа в вымышленном Макондо. Главный роман магического реализма, где дожди идут четыре года, а призраки сидят на кухне.' },
  { title: 'Маленький принц', author: 'Антуан де Сент-Экзюпери', genre: 'Роман', year: 1943, pages: 96, publisher: 'Эксмо', description: 'Лётчик, потерпевший крушение в Сахаре, встречает мальчика с далёкой планеты. Сказка для взрослых о дружбе, ответственности и «зорко одном лишь сердце».' },
  { title: 'Гиперион', author: 'Дэн Симмонс', genre: 'Фантастика', year: 1989, pages: 640, publisher: 'Эксмо', description: 'Семь паломников летят к Гробницам Времени, и каждый рассказывает свою историю. Научная фантастика, построенная по «Кентерберийским рассказам».' },
  { title: 'Основание', author: 'Айзек Азимов', genre: 'Фантастика', year: 1951, pages: 352, publisher: 'Эксмо', description: 'Учёный Hari Seldon предсказывает падение галактической империи и создаёт Фонд, чтобы сократить тёмные века. Классика космической политики.' },
  { title: 'Марсианин', author: 'Энди Вейр', genre: 'Фантастика', year: 2011, pages: 448, publisher: 'Эксмо', description: 'Астронавт Марк Уотни остался один на Марсе. Картофель, химией выкраденная вода и юмор против 140 миллионов километров пустоты.' },
  { title: '451 градус по Фаренгейту', author: 'Рэй Брэдбери', genre: 'Фантастика', year: 1953, pages: 256, publisher: 'Эксмо', description: 'Мир, где книги сжигают пожарные, а стены домов — телевизоры. Guy Montag меняет профессию на противоположную. Главная антиутопия о ценности чтения.' },
  { title: 'Хоббит, или Туда и обратно', author: 'Джон Толкин', genre: 'Фэнтези', year: 1937, pages: 352, publisher: 'АСТ', description: 'Бильбо Бэггинс идёт с тринадцатью гномами к Одинокой горе: дракон Смауг, кольцо-невидимка и рождество великого приключения. Пролог к «Властелину колец».' },
  { title: 'Два капитана', author: 'Вениамин Каверин', genre: 'Приключения', year: 1944, pages: 534, publisher: 'Эксмо', description: 'Саня Григорьев всю жизнь ищет след экспедиции капитана Татаринова: северные экспедиции, честь и верность мечте через все испытания. История о том, что «бороться и искать — найти и не сдаваться».' },
  { title: 'Меч в камне', author: 'Тэрренс Уайт', genre: 'Фэнтези', year: 1938, pages: 352, publisher: 'Эксмо', description: 'Воспитание будущего короля Артура волшебником Мерлином: превращения в рыбу и муравья, подвиги рыцарей и наука власти.' },
  { title: 'Убийство в Восточном экспрессе', author: 'Агата Кристи', genre: 'Детектив', year: 1934, pages: 288, publisher: 'Эксмо', description: 'Поезд застрял в снегу, в купе убит пассажир, у всех есть алиби. Эркюль Пуаро предлагает два решения — и оба безупречны.' },
  { title: 'Собака Баскервилей', author: 'Артур Конан Дойл', genre: 'Детектив', year: 1902, pages: 320, publisher: 'Азбука', description: 'Проклятие рода Баскервилей и легендарный пес с болота. Классика детектива и один из лучших романов о Холмсе.' },
  { title: 'Девушка с татуировкой дракона', author: 'Стиг Ларссон', genre: 'Детектив', year: 2005, pages: 608, publisher: 'Эксмо', description: 'Журналист Микаэль Блумквист и хакер Лисбет Саландер расследуют исчезновение наследницы клана Вангеров. Шведский детектив-бестселлер.' },
  { title: 'Думай медленно… решай быстро', author: 'Даниэль Канеман', genre: 'Психология', year: 2011, pages: 656, publisher: 'АСТ', description: 'Две системы мышления: быстрая интуиция и медленная логика. Нобелевский лауреат объясняет, почему мы ошибаемся в оценках и решениях.' },
  { title: 'Игры, в которые играют люди', author: 'Эрик Берн', genre: 'Психология', year: 1964, pages: 288, publisher: 'Эксмо', description: 'Трансактный анализ: Родитель, Взрослый и Ребёнок в каждом из нас. Классика о скрытых мотивах бытовых разговоров.' },
  { title: 'Пути во сне', author: 'Виктор Пелевин', genre: 'Фантастика', year: 2020, pages: 448, publisher: 'Эксмо', description: 'Киберпанковский фарс о digital-будущем: стартапы, концентрированные будды и первая женщина-кадры. Сатирическая фантастика современности.' },
  { title: 'Метро 2033', author: 'Дмитрий Глуховский', genre: 'Фантастика', year: 2005, pages: 480, publisher: 'Эксмо', description: 'После ядерной войны человечество выжило в московском метро. Артём идёт из ВДНХ на Полис, и по пути — мутанты, сектанты и тайна Чёрных.' },
  { title: 'Мастер-самурай: о жизни и смерти', author: 'Миямото Мусаси', genre: 'Психология', year: 1645, pages: 224, publisher: 'Альпина', description: 'Книга пяти колец великого мечника: стратегия, состояние потока и путь воина, применимый к любой дисциплине.' },
  { title: 'Цветы для Элджернона', author: 'Дэниел Киз', genre: 'Роман', year: 1966, pages: 384, publisher: 'Эксмо', description: 'Чарли Гордон с низким IQ становится гением после эксперимента — и пишет отчёты, по которым мы видим его путь и падение. Самый добрый грустный роман о разуме.' },
  { title: 'Зелёная миля', author: 'Стивен Кинг', genre: 'Ужасы', year: 1996, pages: 416, publisher: 'АСТ', description: 'Блок смерти тюрьмы «Холодная гора», надзиратель Пол Эджкомб и заключённый Джон Коффи с исцеляющим даром. История о чуде в безнадёжном месте.' },
  { title: 'Лев, колдунья и платяной шкаф', author: 'Клайв Льюис', genre: 'Фэнтези', year: 1950, pages: 256, publisher: 'Махаон', description: 'Четверо детей попадают из Лондона военных лет в Нарнию, где вечная зима и нет Рождества. Первая книга цикла «Хроники Нарнии».' }
];

const CATEGORIES = [
  { name: 'Обсуждение книг', description: 'Обсуждаем прочитанное и делимся впечатлениями', icon: 'fa-book' },
  { name: 'Рекомендации', description: 'Советуем книги друг другу', icon: 'fa-star' },
  { name: 'Книжный клуб', description: 'Книга месяца и совместное чтение', icon: 'fa-users' },
  { name: 'Вопросы и помощь', description: 'Спрашиваем и отвечаем', icon: 'fa-circle-question' }
];

const REVIEWS = [
  { book: 'Война и мир', email: 'user@test.ru', rating: 5, content: 'Великолепный роман, который стоит прочитать каждому. Толстой мастерски переплетает сотни судеб, а сцены Бородинского сражения просто завораживают. Да, объём пугает, но история того стоит!' },
  { book: 'Война и мир', email: 'user2@test.ru', rating: 4, content: 'Масштабно, глубоко, местами тяжело из-за философских отступлений. Семейные линии Болконских и Ростовых — лучшее, что есть в русской прозе.' },
  { book: 'Война и мир', email: 'mod@test.ru', rating: 5, content: 'Перечитываю третий раз и каждый раз нахожу новое. Князь Андрей и небо Аустерлица — сцена, которую помнишь всю жизнь.' },
  { book: 'Преступление и наказание', email: 'mod@test.ru', rating: 5, content: 'Раскольников сдаётся только в эпилоге — и это правильно: совесть должна сама его сломать. Соня проходит путь от жертвы к опоре. Финал с побережьем Иртыша даёт надежду на возрождение.', spoiler: true },
  { book: 'Мастер и Маргарита', email: 'user@test.ru', rating: 5, content: '«Рукописи не горят» — фраза, ставшая частью нашей жизни. Воланд и его свита, бал сатаны, линия Пилата — роман-парадокс, который невозможно забыть.' },
  { book: 'Мастер и Маргарита', email: 'user2@test.ru', rating: 5, content: 'Читала в школе, перечитала во взрослом возрасте — это две разные книги. В 30+ понимаешь про любовь и покой совсем другое.' },
  { book: 'Мастер и Маргарита', email: 'mod@test.ru', rating: 4, content: 'Московские главы смешнее и живее ершалаимских, но вместе они — гениальный целостный организм.' },
  { book: 'Дюна', email: 'user2@test.ru', rating: 5, content: 'Мир настолько детально продуман, что веришь в каждый песчаник Арракиса. Политика, религия, экология — фантастика уровня взрослой литературы.' },
  { book: 'Дюна', email: 'user@test.ru', rating: 4, content: 'Первые сто страниц тяжёлые — столько терминов и названий. Но потом не оторваться. Читайте продолжение только после первого.' },
  { book: '1984', email: 'mod@test.ru', rating: 5, content: 'Пронзительно актуально и сегодня. Двойное мышление, новояз, телекраны — Оруэлл предупреждал. Каждый должен прочитать.' },
  { book: 'Десять негритят', email: 'user@test.ru', rating: 5, content: 'Лучший детектив Агаты Кристи. Атмосфера безысходности накапливается с каждой главой, а финал переворачивает всё с ног на голову.' },
  { book: 'Психология влияния', email: 'user2@test.ru', rating: 4, content: 'Каждый принцип подтверждён экспериментами. После книги ловишь себя на том, что видишь манипуляции в каждом рекламном ролике.' },
  { book: 'Атомные привычки', email: 'user@test.ru', rating: 5, content: 'Практичная книга без воды. Правило двух минут и привязка привычек реально работают — уже месяц держусь нового режима.' },
  { book: 'Три товарища', email: 'user2@test.ru', rating: 5, content: 'Плакала над финалом. Ремарк пишет о дружбе и любви так, как больше не пишет никто. «Мы не будем об этом вспоминать» — а помнишь всегда.' },
  { book: 'Оно', email: 'mod@test.ru', rating: 4, content: 'Кинг на пике формы: детство, дружба, страхи, маленький город с большим кошмаром. Объём огромный, но страницы летят.' },
  { book: 'Гордость и предубеждение', email: 'user@test.ru', rating: 5, content: 'Ум и ирония Остина безупречны. Дарси — эталон книжного героя. Читается на одном дыхании, хотя ей двести лет.' }
];

const TOPICS = [
  { category: 'Обсуждение книг', email: 'user@test.ru', title: 'Классика, которую правда стоит перечитать во взрослом возрасте', book: 'Война и мир', content: 'Недавно перечитала «Войну и мир» — в 15 лет казалась скучной, а теперь не могу оторваться. Какая классика изменилась для вас с возрастом?', posts: ['Согласен! «Преступление и наказание» в школе — пытка, в 30 — шедевр.', '«Мастер и Маргарита» тоже так работает. Две книги в одной.'] },
  { category: 'Рекомендации', email: 'user2@test.ru', title: 'Что почитать после «Дюны»?', book: 'Дюна', content: 'Закончил первую книгу Герберта, хочу ещё подобной космической политики. Советы?', posts: ['Цикл «Основание» Азимова — в ту же лигу.', '«Гиперион» Симмонса, однозначно.'] },
  { category: 'Книжный клуб', email: 'mod@test.ru', title: 'Книга месяца: выбираем декабрьское чтение', content: 'Предлагаю варианты: «Оно» Кинга, «Граф Монте-Кристо» или «Атомные привычки». Голосуем в комментариях!', posts: ['Голосую за Монте-Кристо, давно хотел.', 'Оно! Хочется зимнего хоррора.'] },
  { category: 'Вопросы и помощь', email: 'user@test.ru', title: 'Как ведёте списки прочитанного?', content: 'Пользуюсь полкой на сайте — удобно ставить статусы и оценки. Кто как трекает чтение?', posts: ['Тоже полкой здесь, плюс бумажный дневник чтения.'] }
];

const USERBOOKS = [
  { email: 'user@test.ru', book: 'Три товарища', status: 'reading', started_at: '2026-11-20', pages_read: 186, note: 'Читаю в метро по главе в день. Гимар и Лене — лучшие друзья в литературе.' },
  { email: 'user@test.ru', book: 'Психология влияния', status: 'read', started_at: '2026-11-02', finished_at: '2026-11-16', pages_read: 416, user_rating: 4, note: 'Взаимность и дефицит — объяснение половины моих импульсивных покупок.' },
  { email: 'user@test.ru', book: 'Дюна', status: 'want_to_read' },
  { email: 'user@test.ru', book: 'Оно', status: 'dropped', started_at: '2026-10-05', pages_read: 340, note: 'Тяжело на ночь читать, дошёл до второго флешбэка — отложил до отпуска.' },
  { email: 'user2@test.ru', book: 'Игра престолов', status: 'reading', started_at: '2026-11-25', pages_read: 512, user_rating: 5 },
  { email: 'user2@test.ru', book: 'Оно', status: 'read', finished_at: '2026-11-10', pages_read: 1248, user_rating: 5, note: 'Дети против зла — формула, которая всегда работает.' },
  { email: 'user2@test.ru', book: 'Гордость и предубеждение', status: 'read', finished_at: '2026-10-22', pages_read: 432, user_rating: 5 },
  { email: 'mod@test.ru', book: 'Война и мир', status: 'read', finished_at: '2026-09-30', pages_read: 1225, user_rating: 5, note: 'Третий круг прочитания завершён.' }
];

async function seedDemo({ sequelize: targetSequelize, mode = 'seed' } = {}) {
  const db = targetSequelize || sequelize;
  await db.authenticate();
  if (mode === 'seed') {
    const useAlter = process.env.DB_SYNC_ALTER !== 'false';
    await db.sync({ alter: useAlter });
    console.log(`Схема базы синхронизирована (sync ${useAlter ? 'alter' : 'без alter'}).`);
  } else {
    // 'demo' (pg-mem) и 'demo-reset' (seed:reset на реальной БД) — пересоздание с нуля
    await db.sync({ force: true });
    console.log(mode === 'demo'
      ? 'Демо-база создана (pg-mem, в памяти процесса).'
      : 'Схема базы пересоздана с нуля (sync force).');
  }

  const hash = await bcrypt.hash('password123', 10);

  const admin = await User.create({ name: 'Администратор', email: 'admin@test.ru', password_hash: hash, role: 'admin', views_count: 0 });
  const mod = await User.create({ name: 'Модератор Мария', email: 'mod@test.ru', password_hash: hash, role: 'moderator' });
  const user = await User.create({ name: 'Читатель Валера', email: 'user@test.ru', password_hash: hash, role: 'user' });
  const user2 = await User.create({ name: 'Читатель Аня', email: 'user2@test.ru', password_hash: hash, role: 'user', profile_public: false });

  const genreByName = {};
  for (const name of GENRES) {
    genreByName[name] = await Genre.create({ name });
  }

  const covers = ['cover1.jpg', 'cover2.jpg', 'cover3.jpg', 'cover4.jpg'];
  const bookByTitle = {};
  let idx = 0;
  for (const data of BOOKS) {
    const createdBook = await Book.create({
      title: data.title,
      author: data.author,
      genre_id: genreByName[data.genre].id,
      year: data.year,
      pages: data.pages,
      publisher: data.publisher,
      description: data.description,
      cover_image: coverFileFor(data.title, data.genre),
      views_count: 150 + ((idx * 37) % 320)
    });
    bookByTitle[data.title] = createdBook;
    idx += 1;
  }

  // ===== Авторы (Фаза E): записи + связка book.author_id + биографии =====
  const AUTHOR_BIOS = {
    'Михаил Булгаков': 'Русский писатель и врач, автор «Мастера и Маргариты». Родился в Киеве, служил земским врачом в Смоленской губернии, а вечерами работал в театре — этот опыт лёг в основу «Записок юного врача» и театрального романа.',
    'Лев Толстой': 'Граф, классик мировой литературы, автор «Войны и мира» и «Анны Карениной». В последние годы жизни — проповедник простоты и ненасилия, повлиявший на Ганди.',
    'Фёдор Достоевский': 'Писатель-психолог, автор «Преступления и наказания» и «Братьев Карамазовых». Пережил каторгу и расстрел на Семёновском плацу — отсюда экзистенциальная глубина его романов.',
    'Фрэнк Герберт': 'Американский фантаст, создатель вселенной «Дюны». Пять лет работал над романом, изучая пустыни, экологию и политику Ближнего Востока.',
    'Стивен Кинг': 'Король хоррора, автор более 60 романов. Начинал учителем английского, гонял рукописи в ящик стола, пока жена не выудила «Кэрри».'
  };
  for (const data of BOOKS) {
    let author = await Author.findOne({ where: { name: data.author } });
    if (!author) {
      const slugify = require('slugify');
      let slug = slugify(data.author, { lower: true, locale: 'ru', strict: true }) || 'author';
      slug = slug.slice(0, 110);
      author = await Author.create({ name: data.author, slug, bio: AUTHOR_BIOS[data.author] || null });
    }
    await Book.update({ author_id: author.id }, { where: { author: data.author } });
  }
  console.log('Авторы созданы и связаны с книгами.');

  const userByEmail = { 'admin@test.ru': admin, 'mod@test.ru': mod, 'user@test.ru': user, 'user2@test.ru': user2 };

  for (const r of REVIEWS) {
    await Review.create({
      user_id: userByEmail[r.email].id,
      book_id: bookByTitle[r.book].id,
      rating: r.rating,
      content: r.content,
      likes_count: Math.floor(Math.random() * 12),
      dislikes_count: Math.floor(Math.random() * 3),
      is_spoiler: Boolean(r.spoiler),
      is_moderated: true
    });
  }

  for (const ub of USERBOOKS) {
    await UserBook.create({
      user_id: userByEmail[ub.email].id,
      book_id: bookByTitle[ub.book].id,
      status: ub.status,
      started_at: ub.started_at || null,
      finished_at: ub.finished_at || null,
      pages_read: ub.pages_read || null,
      user_rating: ub.user_rating || null,
      note: ub.note || null
    });
  }

  let catIdx = 0;
  const catByName = {};
  for (const cat of CATEGORIES) {
    catByName[cat.name] = await ForumCategory.create({ ...cat, sort_order: catIdx, created_by: admin.id });
    catIdx += 1;
  }

  let topicId = 1;
  for (const t of TOPICS) {
    const author = userByEmail[t.email];
    const topic = await ForumTopic.create({
      category_id: catByName[t.category].id,
      user_id: author.id,
      title: t.title,
      slug: 'demo-topic-' + topicId,
      content: t.content,
      book_id: t.book ? bookByTitle[t.book].id : null,
      is_pinned: topicId === 1,
      is_moderated: true,
      views: 40 + topicId * 17,
      replies_count: t.posts.length,
      last_reply_at: new Date(),
      last_reply_user_id: user.id
    });
    for (const [pi, content] of t.posts.entries()) {
      await ForumPost.create({
        topic_id: topic.id,
        user_id: pi % 2 === 0 ? user2.id : mod.id,
        content,
        is_moderated: true
      });
    }
    topicId += 1;
  }

  // Пересчитать денормализованные рейтинги после сидирования
  for (const book of Object.values(bookByTitle)) {
    await recalcBookRating(book.id);
  }

  // ===== Обсуждение книг =====
  const margarita = bookByTitle['Мастер и Маргарита'];
  const dune = bookByTitle['Дюна'];

  const disc1 = await BookDiscussion.create({
    book_id: margarita.id, user_id: user.id,
    content: 'Кто для вас Воланд — судья, дьявол-искуситель или просто storyteller, ради которого всё и написано? Мне кажется, Булгаков не даёт однозначного ответа специально.',
    likes_count: 3, is_moderated: true
  });
  await BookDiscussion.create({
    book_id: margarita.id, user_id: user2.id, parent_id: disc1.id,
    content: 'Скорее судья, который видит людей насквозь. Помнишь сцену в варьете? Он не創 зла — он лишь даёт маскам упасть.',
    likes_count: 2, is_moderated: true
  });
  await BookDiscussion.create({
    book_id: margarita.id, user_id: mod.id,
    content: 'А Маргарита — про то, что любовь сильнее дьявола. Бал сатаны ради спасения Мастера — лучшее доказательство.',
    likes_count: 1, is_moderated: true
  });
  const disc2 = await BookDiscussion.create({
    book_id: dune.id, user_id: user2.id,
    content: 'Дочитала первую треть. Пол слишком «правильный» герой? Или это задел под падение в следующих книгах?',
    likes_count: 1, is_moderated: true
  });
  await BookDiscussion.create({
    book_id: dune.id, user_id: user.id, parent_id: disc2.id,
    content: 'Это именно задел. Дюна — история про опасность мессий, а не про восхождение героя. Дальше поймёшь.',
    likes_count: 2, is_moderated: true
  });

  // ===== Личные чаты =====
  await DirectMessage.create({ sender_id: user.id, recipient_id: user2.id, content: 'Привет! Твой совет по «Основанию» был точным — затянуло с первых страниц.', is_read: true });
  await DirectMessage.create({ sender_id: user2.id, recipient_id: user.id, content: 'О, приятно слышать! Тогда после него бери «Гиперион» — структурой похож.', is_read: true });
  await DirectMessage.create({ sender_id: user2.id, recipient_id: user.id, content: 'И кстати, мы с Марьей собираем клуб по классике — ты с нами?', is_read: false });

  // ===== Клубы =====
  const club1 = await Club.create({
    name: 'Ночная фантастика',
    description: 'Читаем фантастику и фэнтези по книге в месяц. Обсуждаем на стене и в треде книги. Дедлайны мягкие, участие бесплатное.',
    icon: 'fa-rocket',
    owner_id: user2.id,
    book_of_month_id: dune.id,
    is_private: false
  });
  await ClubMember.create({ club_id: club1.id, user_id: user2.id, status: 'active' });
  await ClubMember.create({ club_id: club1.id, user_id: user.id, status: 'active' });
  await ClubMember.create({ club_id: club1.id, user_id: mod.id, status: 'active' });
  await ClubPost.create({ club_id: club1.id, user_id: user2.id, content: 'Всем привет! Декабрьская книга — «Дюна». Читаем первую треть до 15 числа, обсуждаем в треде книги.' });
  await ClubPost.create({ club_id: club1.id, user_id: user.id, content: 'Уже начал: первые сто страниц плотные, но потом не оторваться. Кто на какой главе?' });

  const club2 = await Club.create({
    name: 'Закрытый клуб классики',
    description: 'Приватный клуб для медленного чтения русской классики. Вступление по заявке.',
    icon: 'fa-feather-pointed',
    owner_id: mod.id,
    is_private: true
  });
  await ClubMember.create({ club_id: club2.id, user_id: mod.id, status: 'active' });
  await ClubMember.create({ club_id: club2.id, user_id: user.id, status: 'pending' });

  // ===== Подборки (Фаза E) =====
  const collectionDefs = [
    {
      title: 'Топ-100 классики', slug: 'top-classics', icon: 'fa-crown', sort_order: 10, is_published: true,
      description: 'Вечная классика, которая не пылится на полке: от русского романа XIX века до модернизма XX. Начните с этих книг, если хотите понимать о чём шумят книжные клубы.',
      books: ['Война и мир', 'Преступление и наказание', 'Мастер и Маргарита', 'Гордость и предубеждение']
    },
    {
      title: 'Фантастика для зимних вечеров', slug: 'winter-scifi', icon: 'fa-rocket', sort_order: 20, is_published: true,
      description: 'Плотная космическая опера и мрачные мегаструктуры: идеальный выбор для длинных декабрьских ночей.',
      books: ['Дюна', 'Игра престолов', 'Оно']
    },
    {
      title: 'Книга месяца: архив', slug: 'book-of-month', icon: 'fa-calendar-days', sort_order: 30, is_published: true,
      description: 'Все прошлые «Книги месяца» наших клубов — можно всегда догнать и подключиться к обсуждению.',
      books: ['Дюна', 'Оно', 'Психология влияния']
    },
    {
      title: 'Готовится: новинки декабря', slug: 'december-fresh', icon: 'fa-clock', sort_order: 40, is_published: false,
      description: 'Черновик подборки — редакция ещё согласовывает состав.',
      books: []
    }
  ];
  let collectionPosition = 0;
  for (const def of collectionDefs) {
    const collection = await Collection.create({
      title: def.title,
      slug: def.slug,
      description: def.description,
      icon: def.icon,
      is_published: def.is_published,
      sort_order: def.sort_order
    });
    for (const title of def.books) {
      const book = bookByTitle[title];
      if (!book) continue;
      collectionPosition += 1;
      await CollectionBook.create({ collection_id: collection.id, book_id: book.id, position: collectionPosition, note: null });
    }
  }
  console.log('Подборки созданы (4 шт, 1 черновик).');

  // ===== Тикет поддержки + жалоба на пользователя =====
  await SupportTicket.create({
    user_id: user.id,
    subject: 'Обложка книги не загружается на телефоне',
    message: 'Открываю каталог с телефона (Safari, iPhone), у половины книг вместо обложки серый квадрат. На компьютере всё работает. Что можно сделать?',
    status: 'pending'
  });
  await SupportTicket.create({
    user_id: user2.id,
    subject: 'Как удалить заметку с полки?',
    message: 'Отметила книгу как «бросила», написала заметку, теперь хочу её стереть, но не нашла кнопку.',
    status: 'resolved',
    admin_reply: 'Откройте карточку книги на полке «Редактировать запись» — поле «Заметка» очищается кнопкой со крестиком, затем сохраните. Если не получится — пришлите скриншот, разберёмся.',
    resolved_by: admin.id,
    resolved_at: new Date()
  });
  await UserReport.create({
    reporter_id: user.id,
    reported_user_id: user2.id,
    reason: 'Пример жалобы из демо-данных: пользователь рассылает рекламу стороннего сайта в личных сообщениях.',
    status: 'pending'
  });
  console.log('Тикеты поддержки (2) и жалоба (1) созданы.');

  console.log('Тестовые данные готовы: 4 пользователя, 8 жанров, 50 книг, рецензии, полки-память, форум, обсуждения, чаты, клубы, авторы, подборки, поддержка.');
  console.log('Тестовые аккаунты (пароль password123):');
  console.log('  admin@test.ru — администратор');
  console.log('  mod@test.ru   — модератор');
  console.log('  user@test.ru  — читатель');
  console.log('  user2@test.ru — читатель 2');
}


module.exports = { seedDemo, GENRES, BOOKS, REVIEWS };
