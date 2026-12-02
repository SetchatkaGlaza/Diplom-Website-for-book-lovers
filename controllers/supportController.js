const { SupportTicket, User } = require('../models');
const { Op } = require('sequelize');

/** Страница поддержки: форма тикета + мои обращения со статусами. */
exports.getSupport = async (req, res) => {
  try {
    const myTickets = await SupportTicket.findAll({
      where: { user_id: req.session.user.id },
      order: [['createdAt', 'DESC']],
      limit: 50
    });

    const STATUS_LABELS = {
      pending: 'На рассмотрении',
      in_progress: 'В работе',
      resolved: 'Решено',
      rejected: 'Отклонено'
    };

    res.render('support/index', {
      title: 'Помощь и поддержка',
      tickets: myTickets,
      STATUS_LABELS,
      formData: null
    });
  } catch (error) {
    console.error('Ошибка при загрузке поддержки:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/');
  }
};

exports.postSupport = async (req, res) => {
  const { subject, message } = req.body;
  const errors = [];

  if (!subject || subject.trim().length < 3 || subject.trim().length > 150) {
    errors.push({ msg: 'Тема обращения: от 3 до 150 символов' });
  }
  if (!message || message.trim().length < 10 || message.trim().length > 3000) {
    errors.push({ msg: 'Описание проблемы: от 10 до 3000 символов' });
  }

  try {
    if (errors.length > 0) {
      const myTickets = await SupportTicket.findAll({
        where: { user_id: req.session.user.id },
        order: [['createdAt', 'DESC']],
        limit: 50
      });
      return res.render('support/index', {
        title: 'Помощь и поддержка',
        tickets: myTickets,
        STATUS_LABELS: {
          pending: 'На рассмотрении',
          in_progress: 'В работе',
          resolved: 'Решено',
          rejected: 'Отклонено'
        },
        formData: { subject, message },
        errors
      });
    }

    await SupportTicket.create({
      user_id: req.session.user.id,
      subject: subject.trim(),
      message: message.trim(),
      status: 'pending'
    });

    req.flash('success', 'Обращение отправлено — ответ появится в этом списке и в уведомлениях');
    res.redirect('/support');
  } catch (error) {
    console.error('Ошибка при создании тикета:', error);
    req.flash('error', 'Не удалось отправить обращение');
    res.redirect('/support');
  }
};
