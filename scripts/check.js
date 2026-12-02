const { execSync } = require('child_process');
const fs = require('fs');
const ejs = require('ejs');

// 1. Синтаксис всех JS (кроме node_modules)
const jsFiles = execSync('find . -name "*.js" -not -path "./node_modules/*" -not -path "./.git/*"', { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean);
for (const file of jsFiles) {
  execSync(`node -c "${file}"`, { stdio: 'inherit' });
}
console.log(`JS syntax ok: ${jsFiles.length} files`);

// 2. Компиляция всех EJS
const ejsFiles = execSync('find views -name "*.ejs"', { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean);
for (const file of ejsFiles) {
  ejs.compile(fs.readFileSync(file, 'utf8'), { filename: file });
}
console.log(`EJS compile ok: ${ejsFiles.length} files`);
