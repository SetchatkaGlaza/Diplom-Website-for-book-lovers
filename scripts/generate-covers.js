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
  const lineHeight = 58;
  const titleSize = titleLines.some((l) => l.length > 10) ? 56 : 68;

  // === Дизайн v2: «стекло» в стиле сайта ===
  const W = 600;
  const H = 900;

  // Мягкие кольца-орбиты вокруг точки свечения
  const glowX = 430 + Math.round(rnd(3) * 80);
  const glowY = 210 + Math.round(rnd(5) * 60);
  const rings = Array.from({ length: 6 }, (_, i) => {
    const r = 70 + i * 52 + Math.round(rnd(i) * 26);
    const op = (0.16 - i * 0.02).toFixed(2);
    return `<circle cx="${glowX}" cy="${glowY}" r="${r}" fill="none" stroke="${accent}" stroke-opacity="${op}" stroke-width="1.4"/>`;
  }).join('\n    ');

  // Рассыпанные «звёзды»-точки
  const dots = Array.from({ length: 46 }, (_, i) => {
    const x = 36 + (i % 9) * 62 + Math.round(rnd(i) * 18);
    const y = 700 + Math.floor(i / 9) * 44 + Math.round(rnd(i + 4) * 18);
    const r = (1.1 + rnd(i + 11) * 1.7).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff" fill-opacity="0.16"/>`;
  }).join('\n    ');

  // Диагональный луч света
  const beam = `<polygon points="${300 + Math.round(rnd(9) * 120)},0 ${W},0 ${W},${240 + Math.round(rnd(2) * 90)} ${140 + Math.round(rnd(6) * 60)},0" fill="#ffffff" fill-opacity="0.05"/>`;

  const titleText = titleLines
    .map((line, i) => `<tspan x="64" dy="${i === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`)
    .join('\n      ');
  const titleY = startY + titleSize; // baseline первой строки

  const genreY = 268;
  const chipW = 40 + book.genre.length * 15.5;
  const authorY = startY + titleLines.length * lineHeight + 62;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(book.title)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/>
      <stop offset="0.55" stop-color="${to}"/>
      <stop offset="1" stop-color="${from}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.5"/>
      <stop offset="0.55" stop-color="${accent}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="0.5" cy="0.42" r="0.85">
      <stop offset="0.62" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.42"/>
    </radialGradient>
    <linearGradient id="band" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${accent}"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0.15"/>
    </linearGradient>
    <linearGradient id="spine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#000000" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="${glowX}" cy="${glowY}" r="300" fill="url(#glow)"/>
  <g>${rings}</g>
  ${beam}
  <g>${dots}</g>

  <text x="${W - 46}" y="640" font-family="Georgia, 'Times New Roman', serif" font-size="360" font-weight="bold" fill="${accent}" fill-opacity="0.13" text-anchor="end">${escapeXml(book.title[0] || 'К')}</text>

  <!-- жанровый чип в стиле сайта -->
  <rect x="60" y="${genreY - 30}" width="${Math.round(chipW)}" height="42" rx="21" fill="${accent}" fill-opacity="0.16"/>
  <rect x="60" y="${genreY - 30}" width="${Math.round(chipW)}" height="42" rx="21" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="1.5"/>
  <text x="80" y="${genreY}" font-family="Arial, sans-serif" font-size="19" font-weight="bold" letter-spacing="3.5" fill="${accent}">${escapeXml(book.genre.toUpperCase())}</text>

  <rect x="64" y="${genreY + 44}" width="120" height="5" rx="2.5" fill="url(#band)"/>

  <!-- название -->
  <text x="64" y="${titleY}" font-family="Georgia, 'Times New Roman', serif" font-weight="bold" font-size="${titleSize}" fill="${text}">
    ${titleText}
  </text>

  <!-- автор + год -->
  <line x1="64" y1="${authorY - 40}" x2="${W - 64}" y2="${authorY - 40}" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1"/>
  <text x="64" y="${authorY}" font-family="Arial, sans-serif" font-size="25" font-weight="bold" letter-spacing="3" fill="#ffffff" fill-opacity="0.92">${escapeXml(book.author.toUpperCase())}</text>
  ${book.year ? `<text x="64" y="${authorY + 44}" font-family="Arial, sans-serif" font-size="20" letter-spacing="2" fill="${text}" fill-opacity="0.5">${book.year}</text>` : ''}

  <!-- виньетка и «стеклянная» рамка -->
  <rect width="${W}" height="${H}" fill="url(#vignette)"/>
  <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="26" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>
  <rect x="16" y="16" width="${W - 32}" height="${H - 32}" rx="21" fill="none" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>

  <!-- корешок -->
  <rect x="0" y="0" width="14" height="${H}" fill="url(#spine)"/>
  <rect x="14" y="0" width="3" height="${H}" fill="#ffffff" fill-opacity="0.1"/>
  <rect x="0" y="${H - 26}" width="${W}" height="26" fill="${accent}" fill-opacity="0.22"/>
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
