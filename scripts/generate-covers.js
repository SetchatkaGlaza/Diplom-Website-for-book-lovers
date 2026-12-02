/**
 * Генератор процедурных SVG-обложек для каталога (финальный визуал).
 *
 * Каждая книга получает уникальную обложку: градиент по жанру, декоративный
 * орнамент, водяной знак-буква, типографика (название + автор).
 * Файлы: public/images/covers/svg/<slug>.svg
 *
 * Запуск: node scripts/generate-covers.js
 */
const fs = require('fs');
const path = require('path');
const slugify = require('slugify');
const { BOOKS } = require('./seed-data');

const OUT_DIR = path.join(__dirname, '..', 'public', 'images', 'covers', 'svg');

// Палитры по жанрам: [from, to, accent, text]
const GENRE_PALETTES = {
  'Классика': ['#1e3a5f', '#2d5a88', '#d4a855', '#f5efe0'],
  'Фантастика': ['#1a1a2e', '#16213e', '#e94560', '#eaeaea'],
  'Фэнтези': ['#0f3421', '#1d5c3a', '#c9a227', '#f3ead8'],
  'Детектив': ['#1b1b1b', '#3a2f2f', '#c0392b', '#f2ead9'],
  'Роман': ['#4a1942', '#7b2d5e', '#e8b4bc', '#fdf0f2'],
  'Психология': ['#191970', '#3f51b5', '#64ffda', '#e8eaf6'],
  'Приключения': ['#1f4520', '#2e7d32', '#f9a825', '#f1f8e9'],
  'Ужасы': ['#0d0d0d', '#262626', '#8b0000', '#e5e5e5']
};

const GENRE_ICONS = {
  'Классика': 'fa-feather-pointed',
  'Фантастика': 'fa-rocket',
  'Фэнтези': 'fa-hat-wizard',
  'Детектив': 'fa-magnifying-glass',
  'Роман': 'fa-heart',
  'Психология': 'fa-brain',
  'Приключения': 'fa-compass',
  'Ужасы': 'fa-ghost'
};

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapTitle(title, maxChars = 12) {
  const words = title.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars && current) {
      lines.push(current.trim());
      current = word;
    } else {
      current = (current + ' ' + word).trim();
    }
  }
  if (current) lines.push(current.trim());
  return lines.slice(0, 4);
}

function buildCover(book, index) {
  const palette = GENRE_PALETTES[book.genre] || GENRE_PALETTES['Классика'];
  const [from, to, accent, text] = palette;
  const icon = GENRE_ICONS[book.genre] || 'fa-book';
  const slug = slugify(book.title, { lower: true, locale: 'ru', strict: true }) || `book-${index}`;
  const fileName = `cover-${slug}.svg`;

  // Детерминированная вариация узора
  const seed = (index * 9301 + 49297) % 233280;
  const rnd = (n) => ((seed * (n + 3)) % 97) / 97;

  const titleLines = wrapTitle(book.title);
  const startY = 430;
  const lineHeight = 64;
  const titleSize = titleLines.some((l) => l.length > 10) ? 56 : 68;

  // Орнаментальные кольца
  const rings = Array.from({ length: 5 }, (_, i) => {
    const r = 90 + i * 55 + Math.round(rnd(i) * 30);
    const opacity = 0.05 + (i % 3) * 0.03;
    return `<circle cx="${520 + Math.round(rnd(i + 7) * 60)}" cy="${150 + Math.round(rnd(i + 2) * 80)}" r="${r}" fill="none" stroke="${accent}" stroke-opacity="${opacity.toFixed(2)}" stroke-width="1.5"/>`;
  }).join('\n    ');

  // Сетка точек
  const dots = Array.from({ length: 40 }, (_, i) => {
    const x = 40 + (i % 8) * 62 + Math.round(rnd(i) * 14);
    const y = 660 + Math.floor(i / 8) * 46;
    return `<circle cx="${x}" cy="${y}" r="${1.4 + rnd(i + 11) * 1.6}" fill="${accent}" fill-opacity="0.22"/>`;
  }).join('\n    ');

  const titleText = titleLines
    .map((line, i) => `<tspan x="60" dy="${i === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`)
    .join('\n      ');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900" role="img" aria-label="${escapeXml(book.title)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/>
      <stop offset="1" stop-color="${to}"/>
    </linearGradient>
    <linearGradient id="band" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.9"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0.25"/>
    </linearGradient>
  </defs>
  <rect width="600" height="900" fill="url(#bg)"/>
  <g>
    ${rings}
  </g>
  <rect x="0" y="0" width="600" height="900" fill="url(#bg)" opacity="0.25"/>
  <g>
    ${dots}
  </g>
  <text x="500" y="620" font-family="Georgia, 'Times New Roman', serif" font-size="380" font-weight="bold" fill="${accent}" fill-opacity="0.10" text-anchor="end">${escapeXml(book.title[0] || 'К')}</text>
  <rect x="60" y="330" width="120" height="6" rx="3" fill="url(#band)"/>
  <text x="60" y="300" font-family="Arial, sans-serif" font-size="22" letter-spacing="6" fill="${accent}" fill-opacity="0.85">${escapeXml(book.genre.toUpperCase())}</text>
  <text font-family="Georgia, 'Times New Roman', serif" font-weight="bold" font-size="${titleSize}" fill="${text}">
    ${titleText}
  </text>
  <text x="60" y="${startY + titleLines.length * lineHeight + 60}" font-family="Arial, sans-serif" font-size="26" letter-spacing="3" fill="${accent}">${escapeXml(book.author.toUpperCase())}</text>
  ${book.year ? `<text x="60" y="${startY + titleLines.length * lineHeight + 106}" font-family="Arial, sans-serif" font-size="20" fill="${text}" fill-opacity="0.45">${book.year}</text>` : ''}
  <rect x="0" y="872" width="600" height="28" fill="${accent}" fill-opacity="0.28"/>
  <rect x="0" y="0" width="14" height="900" fill="#000" fill-opacity="0.35"/>
  <rect x="14" y="0" width="4" height="900" fill="#fff" fill-opacity="0.06"/>
</svg>`;

  return { fileName, svg };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const mapping = {};
  BOOKS.forEach((book, index) => {
    const { fileName, svg } = buildCover(book, index);
    fs.writeFileSync(path.join(OUT_DIR, fileName), svg);
    mapping[book.title] = fileName;
  });
  console.log(`Сгенерировано SVG-обложек: ${Object.keys(mapping).length} → ${OUT_DIR}`);
  fs.writeFileSync(path.join(__dirname, 'cover-map.json'), JSON.stringify(mapping, null, 2));
}

main();
