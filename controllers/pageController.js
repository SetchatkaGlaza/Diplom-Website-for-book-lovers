const emailService = require('../config/email');
const { validateEmail, validatePersonName, validatePlainText } = require('../utils/validators');

exports.getAbout = (req, res) => {
  res.render('pages/about', {
    title: 'О проекте'
  });
};

exports.getFaq = (req, res) => {
  const faqItems = [
    {
      id: 'how-to',
      question: 'Как написать рецензию?',
      answer: 'Чтобы написать рецензию, нужно быть авторизованным пользователем. Перейдите на страницу книги, которую вы прочитали, и нажмите кнопку "Написать рецензию". Заполните форму с оценкой и текстом. Рецензия будет отправлена на модерацию.'
    },
    {
      id: 'moderation',
      question: 'Как проходит модерация рецензий?',
      answer: 'Все рецензии проходят проверку модераторами. Обычно это занимает не более 24 часов. Рецензии, нарушающие правила сайта, могут быть отклонены.'
    },
    {
      id: 'bookshelves',
      question: 'Что такое "полки с книгами"?',
      answer: 'Вы можете добавлять книги в три списка: "Хочу прочитать", "Читаю сейчас" и "Прочитано". Это помогает отслеживать ваш прогресс и делиться им с другими.'
    },
    {
      id: 'rating',
      question: 'Как формируется рейтинг книг?',
      answer: 'Рейтинг книги рассчитывается как среднее арифметическое всех оценок, оставленных пользователями. Учитываются только оценки от пользователей, чьи рецензии прошли модерацию.'
    },
    {
      id: 'profile',
      question: 'Как изменить информацию в профиле?',
      answer: 'Зайдите в личный кабинет, нажмите "Редактировать профиль". Там вы можете изменить имя, биографию, аватарку и пароль.'
    },
    {
      id: 'privacy',
      question: 'Кто видит мои полки с книгами?',
      answer: 'Сейчас все полки публичны – другие пользователи могут видеть, какие книги вы добавили. В будущем мы добавим настройки приватности.'
    }
  ];
  
  res.render('pages/faq', {
    title: 'Часто задаваемые вопросы',
    faqItems
  });
};

exports.getRules = (req, res) => {
  res.render('pages/rules', {
    title: 'Правила сайта'
  });
};

exports.getContact = (req, res) => {
  res.render('pages/contact', {
    title: 'Контакты'
  });
};

exports.postContact = async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim();
  const message = String(req.body.message || '').trim();

  const nameCheck = validatePersonName(name, 'Имя');
  const emailCheck = validateEmail(email);
  const messageCheck = validatePlainText(message, 'Сообщение', { required: true, min: 10, max: 5000 });

  const errors = [nameCheck.error, emailCheck.error, messageCheck.error].filter(Boolean);
  if (errors.length > 0) {
    req.flash('error', errors.join(' '));
    return res.redirect('/contact');
  }

  const result = await emailService.sendContactEmail(
    nameCheck.value,
    emailCheck.value,
    'Сообщение с сайта',
    messageCheck.value
  );

  if (result && result.success) {
    req.flash('success', 'Спасибо! Ваше сообщение отправлено, мы ответим на email в ближайшее время.');
  } else {
    console.error('Не удалось отправить письмо с формы контактов');
    req.flash('error', 'Не удалось отправить сообщение. Напишите нам напрямую: BookLoversOfficial@yandex.ru');
  }
  res.redirect('/contact');
};

// ===== Фаза E: правовые страницы (152-ФЗ) =====
exports.getPrivacy = (req, res) => {
  res.render('pages/privacy', {
    title: 'Политика конфиденциальности'
  });
};

exports.getTerms = (req, res) => {
  res.render('pages/terms', {
    title: 'Пользовательское соглашение'
  });
};

exports.getCookies = (req, res) => {
  res.render('pages/cookies', {
    title: 'Использование cookies'
  });
};
