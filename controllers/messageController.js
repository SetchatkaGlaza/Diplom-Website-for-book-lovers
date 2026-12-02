const { DirectMessage, UserBlock, UserReport, User, Notification } = require('../models');
const { Op } = require('sequelize');
const { validatePlainText } = require('../utils/validators');
const { getAvatarUrl } = require('../utils/imageUrls');

const DIALOG_SCAN_LIMIT = 600; // сообщений на сканирование диалогов (дипломный объём)

const decorateUser = (user) => user
  ? { ...user.toJSON(), avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id) }
  : null;

/**
 * Список диалогов: все сообщения пользователя группируются по собеседнику.
 * Возвращает последнего собеседника, последнее сообщение и счётчик непрочитанных.
 */
const getDialogs = async (userId) => {
  const messages = await DirectMessage.findAll({
    where: {
      [Op.or]: [{ sender_id: userId }, { recipient_id: userId }]
    },
    order: [['createdAt', 'DESC']],
    limit: DIALOG_SCAN_LIMIT
  });

  const dialogsByUser = new Map();

  for (const msg of messages) {
    const counterpartId = msg.sender_id === userId ? msg.recipient_id : msg.sender_id;
    if (!dialogsByUser.has(counterpartId)) {
      dialogsByUser.set(counterpartId, {
        counterpartId,
        lastMessage: msg,
        unread: 0,
        total: 0
      });
    }
    const dialog = dialogsByUser.get(counterpartId);
    dialog.total += 1;
    if (msg.recipient_id === userId && !msg.is_read) {
      dialog.unread += 1;
    }
  }

  const counterpartIds = [...dialogsByUser.keys()];
  const counterparts = counterpartIds.length > 0
    ? await User.findAll({ where: { id: counterpartIds } })
    : [];
  const userById = Object.fromEntries(counterparts.map((u) => [u.id, u]));

  return [...dialogsByUser.values()]
    .map((dialog) => ({
      ...dialog,
      counterpart: decorateUser(userById[dialog.counterpartId]),
      lastMessage: dialog.lastMessage
    }))
    .sort((a, b) => new Date(b.lastMessage.createdAt) - new Date(a.lastMessage.createdAt));
};

exports.getMessages = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const dialogs = await getDialogs(userId);

    // Кому я могу написать впервые: поиск по имени (для нового диалога)
    const blocks = await UserBlock.findAll({
      where: { [Op.or]: [{ blocker_id: userId }, { blocked_id: userId }] }
    });
    const blockedIds = new Set(blocks.map((b) => (b.blocker_id === userId ? b.blocked_id : b.blocker_id)));
    const iBlockedIds = new Set(blocks.filter((b) => b.blocker_id === userId).map((b) => b.blocked_id));

    res.render('messages/index', {
      title: 'Сообщения',
      dialogs,
      blockedIds: [...blockedIds],
      iBlockedIds: [...iBlockedIds]
    });
  } catch (error) {
    console.error('Ошибка при загрузке сообщений:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/');
  }
};

// Проверка, можно ли вести переписку (учитываем блокировки с обеих сторон)
const assertCanMessage = async (userId, counterpartId) => {
  if (userId === counterpartId) {
    return 'Нельзя переписываться с самим собой';
  }
  const counterpart = await User.findByPk(counterpartId);
  if (!counterpart) return 'Пользователь не найден';
  if (counterpart.isBlocked) return 'Аккаунт пользователя заблокирован';

  const block = await UserBlock.findOne({
    where: {
      [Op.or]: [
        { blocker_id: userId, blocked_id: counterpartId },
        { blocker_id: counterpartId, blocked_id: userId }
      ]
    }
  });
  if (block) {
    return block.blocker_id === userId
      ? 'Вы заблокировали этого пользователя. Разблокируйте, чтобы продолжить переписку'
      : 'Пользователь ограничил переписку с вами';
  }
  return null;
};

exports.getDialog = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const counterpartId = parseInt(req.params.userId, 10);

    const counterpart = await User.findByPk(counterpartId, {
      attributes: ['id', 'name', 'avatar', 'avatar_public_id', 'role', 'createdAt']
    });
    if (!counterpart) {
      req.flash('error', 'Пользователь не найден');
      return res.redirect('/messages');
    }

    const messages = await DirectMessage.findAll({
      where: {
        [Op.or]: [
          { sender_id: userId, recipient_id: counterpartId },
          { sender_id: counterpartId, recipient_id: userId }
        ]
      },
      order: [['createdAt', 'ASC']],
      limit: 200
    });

    // Пометить входящие как прочитанные
    await DirectMessage.update(
      { is_read: true },
      { where: { sender_id: counterpartId, recipient_id: userId, is_read: false } }
    );

    const myBlocks = await UserBlock.findAll({ where: { blocker_id: userId }, attributes: ['blocked_id'] });
    const theirBlocks = await UserBlock.findAll({ where: { blocker_id: counterpartId }, attributes: ['blocked_id'] });
    const isBlockedByMe = myBlocks.some((b) => b.blocked_id === counterpartId);
    const isBlockedByCounterpart = theirBlocks.some((b) => b.blocked_id === userId);

    res.render('messages/dialog', {
      title: `Диалог с ${counterpart.name}`,
      counterpart: decorateUser(counterpart),
      messages,
      isBlockedByMe,
      canSend: !isBlockedByMe && !isBlockedByCounterpart
    });
  } catch (error) {
    console.error('Ошибка при загрузке диалога:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/messages');
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const counterpartId = parseInt(req.params.userId, 10);
    const { content } = req.body;

    const blockError = await assertCanMessage(userId, counterpartId);
    if (blockError) {
      req.flash('error', blockError);
      return res.redirect('/messages');
    }

    const contentCheck = validatePlainText(content, 'Сообщение', { required: true, min: 1, max: 3000 });
    if (contentCheck.error) {
      req.flash('error', contentCheck.error);
      return res.redirect(`/messages/${counterpartId}`);
    }

    const message = await DirectMessage.create({
      sender_id: userId,
      recipient_id: counterpartId,
      content: contentCheck.value
    });

    // Уведомление получателю
    await Notification.create({
      user_id: counterpartId,
      type: 'message',
      title: 'Новое личное сообщение',
      message: `${req.session.user.name} отправил вам сообщение.`,
      link: `/messages/${userId}`
    });

    req.flash('success', 'Сообщение отправлено');
    res.redirect(`/messages/${counterpartId}`);
  } catch (error) {
    console.error('Ошибка при отправке сообщения:', error);
    req.flash('error', 'Не удалось отправить сообщение');
    res.redirect('/messages');
  }
};

exports.toggleBlock = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const counterpartId = parseInt(req.params.userId, 10);

    if (userId === counterpartId) {
      req.flash('error', 'Нельзя заблокировать себя');
      return res.redirect('/messages');
    }

    const existing = await UserBlock.findOne({
      where: { blocker_id: userId, blocked_id: counterpartId }
    });

    if (existing) {
      await existing.destroy();
      req.flash('success', 'Пользователь разблокирован');
    } else {
      await UserBlock.create({ blocker_id: userId, blocked_id: counterpartId });
      req.flash('success', 'Пользователь заблокирован: он больше не может вам писать');
    }

    res.redirect(req.get('referer') || '/messages');
  } catch (error) {
    console.error('Ошибка блокировки:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/messages');
  }
};

exports.reportUser = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const reportedUserId = parseInt(req.params.userId, 10);
    const { reason, message_id } = req.body;

    if (userId === reportedUserId) {
      req.flash('error', 'Нельзя пожаловаться на себя');
      return res.redirect('/messages');
    }

    const reasonCheck = validatePlainText(reason, 'Причина', { required: true, min: 5, max: 1000 });
    if (reasonCheck.error) {
      req.flash('error', reasonCheck.error);
      return res.redirect(`/messages/${reportedUserId}`);
    }

    await UserReport.create({
      reporter_id: userId,
      reported_user_id: reportedUserId,
      message_id: message_id ? parseInt(message_id, 10) : null,
      reason: reasonCheck.value
    });

    // Уведомить всех админов
    const admins = await User.findAll({ where: { role: 'admin' }, attributes: ['id'] });
    for (const admin of admins) {
      await Notification.create({
        user_id: admin.id,
        type: 'system',
        title: 'Новая жалоба',
        message: `Жалоба от ${req.session.user.name}: ${reasonCheck.value.substring(0, 100)}`,
        link: '/admin/reports'
      });
    }

    req.flash('success', 'Жалоба отправлена модераторам');
    res.redirect(`/messages/${reportedUserId}`);
  } catch (error) {
    console.error('Ошибка при отправке жалобы:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/messages');
  }
};
