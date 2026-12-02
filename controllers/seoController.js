const { Book, Author, Collection, ForumCategory } = require('../models');
const { Op } = require('sequelize');

function getBaseUrl(req) {
  const configured = (process.env.APP_URL || '').replace(/\/+$/, '');
  if (configured) return configured;
  const proto = process.env.NODE_ENV === 'production' ? 'https' : req.protocol;
  return `${proto}://${req.get('host')}`;
}

/**
 * Динамический sitemap.xml (SEO, Фаза F): статические страницы + каталог,
 * авторы, опубликованные подборки, категории форума. Приватные разделы
 * (профили, чаты, поддержка, админка) не индексируются.
 */
exports.getSitemap = async (req, res) => {
  try {
    const base = getBaseUrl(req);

    const [books, authors, collections, forumCategories] = await Promise.all([
      Book.findAll({ attributes: ['id', 'updatedAt'] }),
      Author.findAll({ attributes: ['slug', 'updatedAt'] }),
      Collection.findAll({ where: { is_published: true }, attributes: ['slug', 'updatedAt'] }),
      ForumCategory.findAll({ where: { is_active: true }, attributes: ['id', 'updatedAt'] })
    ]);

    const staticPages = [
      { path: '/', priority: '1.0', changefreq: 'daily' },
      { path: '/books', priority: '0.9', changefreq: 'daily' },
      { path: '/authors', priority: '0.7', changefreq: 'weekly' },
      { path: '/collections', priority: '0.7', changefreq: 'weekly' },
      { path: '/achievements', priority: '0.5', changefreq: 'monthly' },
      { path: '/forum', priority: '0.6', changefreq: 'daily' },
      { path: '/clubs', priority: '0.6', changefreq: 'daily' },
      { path: '/about', priority: '0.4', changefreq: 'monthly' },
      { path: '/faq', priority: '0.4', changefreq: 'monthly' },
      { path: '/rules', priority: '0.4', changefreq: 'monthly' },
      { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
      { path: '/terms', priority: '0.3', changefreq: 'yearly' },
      { path: '/cookies', priority: '0.2', changefreq: 'yearly' }
    ];

    const toUrl = (path, updatedAt, priority, changefreq) => {
      const date = updatedAt ? updatedAt.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
      return [
        '  <url>',
        `    <loc>${base}${path}</loc>`,
        `    <lastmod>${date}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        '  </url>'
      ].join('\n');
    };

    const urls = [];
    for (const page of staticPages) {
      urls.push(toUrl(page.path, null, page.priority, page.changefreq));
    }
    for (const book of books) {
      urls.push(toUrl(`/books/${book.id}`, book.updatedAt, '0.8', 'weekly'));
    }
    for (const author of authors) {
      urls.push(toUrl(`/authors/${author.slug}`, author.updatedAt, '0.6', 'weekly'));
    }
    for (const collection of collections) {
      urls.push(toUrl(`/collections/${collection.slug}`, collection.updatedAt, '0.6', 'weekly'));
    }
    for (const category of forumCategories) {
      urls.push(toUrl(`/forum/category/${category.id}`, category.updatedAt, '0.5', 'daily'));
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      urls.join('\n'),
      '</urlset>'
    ].join('\n');

    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  } catch (error) {
    console.error('Ошибка генерации sitemap:', error);
    res.status(500).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  }
};

/** robots.txt: служебные разделы закрыты, sitemap указан абсолютным URL. */
exports.getRobots = (req, res) => {
  const base = getBaseUrl(req);
  const text = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /auth',
    'Disallow: /profile',
    'Disallow: /messages',
    'Disallow: /support',
    'Disallow: /notifications',
    'Disallow: /reviews',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    'Host: ' + base.replace(/^https?:\/\//, '')
  ].join('\n');

  res.set('Content-Type', 'text/plain; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.send(text);
};
