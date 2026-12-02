const crypto = require('crypto');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function generateToken(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  return req.session.csrfToken;
}

function tokensMatch(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function csrfProtection(req, res, next) {
  const token = generateToken(req);
  res.locals.csrfToken = token;

  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const provided =
    (req.body && req.body._csrf) ||
    req.get('x-csrf-token') ||
    req.get('x-xsrf-token');

  if (!tokensMatch(provided, token)) {
    if (req.is('application/json')) {
      return res.status(403).json({ error: 'Недействительный CSRF-токен' });
    }
    req.flash('error', 'Форма устарела. Обновите страницу и попробуйте снова.');
    return res.redirect(req.get('referer') || '/');
  }

  return next();
}

module.exports = { csrfProtection, generateToken };
