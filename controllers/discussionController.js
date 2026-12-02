const { Book, BookDiscussion, BookDiscussionLike, Notification } = require('../models');
const { validatePlainText } = require('../utils/validators');
const { getAvatarUrl } = require('../utils/imageUrls');

const MAX_DEPTH = 1; // тред: сообщения + ответы на сообщения (без вложенных ответов)

/**
 * Обсуждение книги = тред на каждую книгу. Первое сообщение «создаёт» тред,
 * отдельная таблица тредов не нужна: группировка по book_id.
 */

// Уведомление автору сообщения о новом ответе
const notifyReply = async (parent, reply, replierName) => {
  if (parent.user_id === reply.user_id) return;
  try {
    await Notification.create({
      user_id: parent.user_id,
      type: 'discussion_reply',
      title: 'Ответ в обсуждении книги',
      message: `${replierName} ответил на ваше сообщение в обсуждении.`,
      link: `/books/${reply.book_id}#discussion-message-${parent.id}`
    });
  } catch (error) {
    console.error('Ошибка уведомления о ответе:', error);
  }
};

exports.postDiscussionMessage = async (req, res) => {
  try {
    const bookId = parseInt(req.params.id, 10);
    const userId = req.session.user.id;
    const { content, parent_id } = req.body;

    const book = await Book.findByPk(bookId);
    if (!book) {
      req.flash('error', 'Книга не найдена');
      return res.redirect('/books');
    }

    const contentCheck = validatePlainText(content, 'Сообщение', { required: true, min: 2, max: 3000 });
    if (contentCheck.error) {
      req.flash('error', contentCheck.error);
      return res.redirect(`/books/${bookId}#discussion`);
    }

    // Ответ на сообщение
    let parent = null;
    if (parent_id) {
      parent = await BookDiscussion.findOne({
        where: { id: parseInt(parent_id, 10), book_id: bookId }
      });
      if (parent && parent.parent_id) {
        // не даём углубляться дальше первого уровня
        parent = await BookDiscussion.findByPk(parent.parent_id);
      }
    }

    const message = await BookDiscussion.create({
      book_id: bookId,
      user_id: userId,
      parent_id: parent ? parent.id : null,
      content: contentCheck.value,
      is_moderated: true
    });

    if (parent) {
      await notifyReply(parent, message, req.session.user.name);
    }

    req.flash('success', parent ? 'Ответ добавлен' : 'Сообщение добавлено в обсуждение');
    res.redirect(`/books/${bookId}#discussion`);

  } catch (error) {
    console.error('Ошибка при добавлении сообщения обсуждения:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/books/${req.params.id || ''}#discussion`);
  }
};

exports.rateDiscussionMessage = async (req, res) => {
  try {
    const messageId = parseInt(req.params.messageId, 10);
    const userId = req.session.user.id;
    const { type } = req.body;

    if (!['like', 'dislike'].includes(type)) {
      return res.status(400).json({ error: 'Некорректный тип реакции' });
    }

    const message = await BookDiscussion.findByPk(messageId);
    if (!message) {
      return res.status(404).json({ error: 'Сообщение не найдено' });
    }

    if (message.user_id === userId && type === 'like') {
      return res.status(400).json({ error: 'Нельзя лайкать свои сообщения' });
    }

    const existing = await BookDiscussionLike.findOne({
      where: { message_id: messageId, user_id: userId }
    });

    let myReaction = null;
    if (existing && existing.type === type) {
      // Повторное нажатие — снять реакцию
      await existing.destroy();
      if (type === 'like') {
        await message.update({ likes_count: Math.max(0, message.likes_count - 1) });
      } else {
        await message.update({ dislikes_count: Math.max(0, message.dislikes_count - 1) });
      }
    } else if (existing) {
      // Смена реакции
      await existing.update({ type });
      await message.update({
        likes_count: Math.max(0, message.likes_count + (type === 'like' ? 1 : -1)),
        dislikes_count: Math.max(0, message.dislikes_count + (type === 'dislike' ? 1 : -1))
      });
      myReaction = type;
    } else {
      await BookDiscussionLike.create({ message_id: messageId, user_id: userId, type });
      await message.update({
        likes_count: message.likes_count + (type === 'like' ? 1 : 0),
        dislikes_count: message.dislikes_count + (type === 'dislike' ? 1 : 0)
      });
      myReaction = type;
    }

    const fresh = await BookDiscussion.findByPk(messageId);

    res.json({
      success: true,
      likes: fresh.likes_count,
      dislikes: fresh.dislikes_count,
      myReaction
    });
  } catch (error) {
    console.error('Ошибка реакции на сообщение обсуждения:', error);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
};

// Удаление своего сообщения (владелец или админ/модератор)
exports.deleteDiscussionMessage = async (req, res) => {
  try {
    const messageId = parseInt(req.params.messageId, 10);
    const userId = req.session.user.id;
    const role = req.session.user.role;

    const message = await BookDiscussion.findByPk(messageId);
    if (!message) {
      req.flash('error', 'Сообщение не найдено');
      return res.redirect(`/books/${req.params.id}#discussion`);
    }

    const isOwner = message.user_id === userId;
    const isStaff = role === 'admin' || role === 'moderator';

    if (!isOwner && !isStaff) {
      req.flash('error', 'Недостаточно прав');
      return res.redirect(`/books/${req.params.id}#discussion`);
    }

    // Ответы при удалении корневого сообщения остаются: переводим в корень
    await BookDiscussion.update(
      { parent_id: null },
      { where: { parent_id: messageId } }
    );
    await message.destroy();

    req.flash('success', 'Сообщение удалено');
    res.redirect(`/books/${req.params.id}#discussion`);
  } catch (error) {
    console.error('Ошибка удаления сообщения обсуждения:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/books/${req.params.id}#discussion`);
  }
};
