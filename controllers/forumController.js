const { 
  ForumCategory, 
  ForumTopic, 
  ForumPost, 
  ForumPostLike, 
  ForumSubscription,
  ForumPostModeration,
  Book,
  User 
} = require('../models');
const { Op } = require('sequelize');
const slugify = require('slugify');
const notificationService = require('../services/notificationService');
const { validatePlainText, validateSearchQuery } = require('../utils/validators');
const { getCoverUrl } = require('../utils/imageUrls');

exports.getIndex = async (req, res) => {
  try {
    const categories = await ForumCategory.findAll({
      where: { is_active: true },
      include: [
        {
          model: ForumTopic,
          as: 'topics',
          where: { is_moderated: true },
          required: false,
          limit: 5,
          order: [['last_reply_at', 'DESC']],
          include: [
            { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
            { model: User, as: 'lastReplyUser', attributes: ['id', 'name'] },
            { model: Book, as: 'book', attributes: ['id', 'title', 'author'] }
          ]
        }
      ],
      order: [['sort_order', 'ASC'], ['name', 'ASC']]
    });
    
    const categoriesWithStats = await Promise.all(
      categories.map(async (category) => {
        const topicsCount = await ForumTopic.count({
          where: { 
            category_id: category.id,
            is_moderated: true 
          }
        });
        
        const postsCount = await ForumPost.count({
          include: [{
            model: ForumTopic,
            as: 'topic',
            where: { 
              category_id: category.id,
              is_moderated: true 
            }
          }]
        });
        
        return {
          ...category.toJSON(),
          topicsCount,
          postsCount
        };
      })
    );
    
    const activeTopics = await ForumTopic.findAll({
      where: {
        is_moderated: true,
        last_reply_at: {
          [Op.gte]: new Date(Date.now() - 24 * 60 * 60 * 1000)
        }
      },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        { 
          model: ForumPost, 
          as: 'posts',
          limit: 1,
          order: [['createdAt', 'DESC']],
          include: [{ model: User, as: 'user', attributes: ['id', 'name'] }]
        }
      ],
      order: [['last_reply_at', 'DESC']],
      limit: 10
    });
    
    res.render('forum/index', {
      title: 'Форум',
      categories: categoriesWithStats,
      activeTopics,
      user: req.session.user || null,
      layout: 'layouts/main'
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке форума:', error);
    req.flash('error', 'Произошла ошибка при загрузке форума');
    res.redirect('/');
  }
};

exports.getCategory = async (req, res) => {
  try {
    const categoryId = req.params.id;
    const page = parseInt(req.query.page) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;
    
    const category = await ForumCategory.findByPk(categoryId);
    
    if (!category) {
      req.flash('error', 'Категория не найдена');
      return res.redirect('/forum');
    }
    
    const pinnedTopics = await ForumTopic.findAll({
      where: {
        category_id: categoryId,
        is_pinned: true,
        is_moderated: true
      },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        { model: User, as: 'lastReplyUser', attributes: ['id', 'name'] },
        { model: Book, as: 'book', attributes: ['id', 'title', 'author'] }
      ],
      order: [['last_reply_at', 'DESC']]
    });
    
    const { count, rows: topics } = await ForumTopic.findAndCountAll({
      where: {
        category_id: categoryId,
        is_pinned: false,
        is_moderated: true
      },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        { model: User, as: 'lastReplyUser', attributes: ['id', 'name'] },
        { model: Book, as: 'book', attributes: ['id', 'title', 'author'] },
        {
          model: ForumPost,
          as: 'posts',
          attributes: ['id'],
          limit: 1,
          order: [['createdAt', 'DESC']]
        }
      ],
      order: [['last_reply_at', 'DESC']],
      limit,
      offset
    });
    
    res.render('forum/category', {
      title: category.name,
      category,
      pinnedTopics,
      topics,
      currentPage: page,
      totalPages: Math.ceil(count / limit),
      totalTopics: count,
      user: req.session.user || null,
      layout: 'layouts/main'
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке категории:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/forum');
  }
};

exports.getTopic = async (req, res) => {
  try {
    const topicId = req.params.id;
    const page = parseInt(req.query.page) || 1;
    const limit = 3;
    const offset = (page - 1) * limit;
    
    // Автор видит свою тему до прохождения модерации; чужие — только одобренные
    const topicWhere = { id: topicId };
    if (req.session.user) {
      const { sequelize } = require('../models');
      topicWhere[require('sequelize').Op.or] = [
        { is_moderated: true },
        { user_id: req.session.user.id }
      ];
    } else {
      topicWhere.is_moderated = true;
    }

    const topic = await ForumTopic.findOne({
      where: topicWhere,
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id', 'role'] },
        { model: ForumCategory, as: 'category', attributes: ['id', 'name'] },
        { model: Book, as: 'book', attributes: ['id', 'title', 'author', 'cover_image', 'cover_public_id'] }
      ]
    });
    
    if (!topic) {
      req.flash('error', 'Тема не найдена или находится на модерации');
      return res.redirect('/forum');
    }

    // Автор видит собственные не одобренные посты
    const postsWhere = { topic_id: topicId };
    if (req.session.user) {
      postsWhere[require('sequelize').Op.or] = [
        { is_moderated: true },
        { user_id: req.session.user.id }
      ];
    } else {
      postsWhere.is_moderated = true;
    }
    
    await topic.increment('views');

    const { count, rows: posts } = await ForumPost.findAndCountAll({
      where: postsWhere,
      include: [
        { 
          model: User, 
          as: 'user', 
          attributes: ['id', 'name', 'avatar', 'avatar_public_id', 'role', 'createdAt'] 
        },
        {
          model: ForumPostLike,
          as: 'likes',
          attributes: ['user_id']
        }
      ],
      order: [['createdAt', 'ASC']],
      limit,
      offset
    });
    
    let isSubscribed = false;
    let userLikes = new Set();
    
    if (req.session.user) {
      const subscription = await ForumSubscription.findOne({
        where: {
          topic_id: topicId,
          user_id: req.session.user.id
        }
      });
      isSubscribed = !!subscription;
      
      posts.forEach(post => {
        const userLiked = post.likes.some(like => like.user_id === req.session.user.id);
        if (userLiked) {
          userLikes.add(post.id);
        }
      });
    }
    
    res.render('forum/topic', {
      title: topic.title,
      topic,
      posts,
      topicBook: topic.book
        ? { ...topic.book.toJSON(), coverUrl: getCoverUrl(topic.book.cover_image, topic.book.cover_public_id) }
        : null,
      userLikes: Array.from(userLikes),
      isSubscribed,
      currentPage: page,
      totalPages: Math.ceil(count / limit),
      totalPosts: count,
      user: req.session.user || null,
      layout: 'layouts/main'
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке темы:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/forum');
  }
};

exports.getNewTopic = async (req, res) => {
  try {
    const categories = await ForumCategory.findAll({
      where: { is_active: true },
      order: [['name', 'ASC']]
    });

    // Книги для привязки темы (book_thread)
    const books = await Book.findAll({
      attributes: ['id', 'title', 'author'],
      order: [['title', 'ASC']]
    });

    res.render('forum/new-topic', {
      title: 'Создать тему',
      categories,
      books,
      bookId: req.query.book || null,
      errors: [],
      formData: null,
      user: req.session.user,
      layout: 'layouts/main'
    });

  } catch (error) {
    console.error('Ошибка при загрузке формы:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/forum');
  }
};
exports.postNewTopic = async (req, res) => {
  try {
    const { category_id, title, content, book_id } = req.body;
    const userId = req.session.user.id;

    const errors = [];

    if (!category_id) {
      errors.push({ msg: 'Выберите категорию' });
    }

    const titleValidation = validatePlainText(title, 'Заголовок', { required: true, min: 5, max: 120 });
    const contentValidation = validatePlainText(content, 'Сообщение', { required: true, min: 10, max: 10000 });

    if (titleValidation.error) {
      errors.push({ msg: titleValidation.error });
    }

    if (contentValidation.error) {
      errors.push({ msg: contentValidation.error });
    }

    // Привязка к книге: book_id должен существовать
    let linkedBook = null;
    if (book_id && String(book_id).trim() !== '') {
      linkedBook = await Book.findByPk(parseInt(book_id, 10));
      if (!linkedBook) {
        errors.push({ msg: 'Указанная книга не найдена' });
      }
    }

    if (errors.length > 0) {
      const categories = await ForumCategory.findAll({
        where: { is_active: true },
        order: [['name', 'ASC']]
      });
      const books = await Book.findAll({ attributes: ['id', 'title', 'author'], order: [['title', 'ASC']] });

      return res.render('forum/new-topic', {
        title: 'Создать тему',
        categories,
        books,
        bookId: null,
        errors,
        formData: { category_id, title: titleValidation.value, content: contentValidation.value, book_id: book_id || '' },
        user: req.session.user,
        layout: 'layouts/main'
      });
    }

    const slug = slugify(titleValidation.value, { lower: true, strict: true }) + '-' + Date.now();

    const topic = await ForumTopic.create({
      category_id,
      user_id: userId,
      title: titleValidation.value,
      slug,
      content: contentValidation.value,
      book_id: linkedBook ? linkedBook.id : null,
      last_reply_user_id: userId,
      is_moderated: false
    });
    
    await ForumPost.create({
      topic_id: topic.id,
      user_id: userId,
      content: contentValidation.value,
      is_moderated: false,
      ip_address: req.ip
    });
    
    req.flash('success', 'Тема создана и отправлена на модерацию');
    res.redirect('/forum');
    
  } catch (error) {
    console.error('Ошибка при создании темы:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/forum/new');
  }
};

exports.postReply = async (req, res) => {
  try {
    const topicId = req.params.id;
    let { content } = req.body;
    const userId = req.session.user.id;
    
    const topic = await ForumTopic.findByPk(topicId);
    
    if (!topic) {
      req.flash('error', 'Тема не найдена');
      return res.redirect('/forum');
    }
    
    if (topic.is_locked) {
      req.flash('error', 'Тема закрыта для ответов');
      return res.redirect(`/forum/topic/${topicId}`);
    }
    
    const contentValidation = validatePlainText(content, 'Сообщение', { required: true, min: 2, max: 10000 });
    if (contentValidation.error) {
      req.flash('error', contentValidation.error);
      return res.redirect(`/forum/topic/${topicId}`);
    }
    
    content = contentValidation.value;
    
    const post = await ForumPost.create({
      topic_id: topicId,
      user_id: userId,
      content: content,  // Сохраняем с \n
      is_moderated: true,
      ip_address: req.ip
    });
    
    await topic.update({
      last_reply_at: new Date(),
      last_reply_user_id: userId,
      replies_count: topic.replies_count + 1
    });
    
    const subscribers = await ForumSubscription.findAll({
      where: { topic_id: topicId },
      include: [{ model: User, as: 'user' }]
    });
    
    for (const sub of subscribers) {
      if (sub.user_id !== userId) {
        await notificationService.forumNewReply(
          sub.user_id,
          topic,
          post,
          req.session.user.name
        );
      }
    }
    
    req.flash('success', 'Ответ добавлен');
    res.redirect(`/forum/topic/${topicId}#post-${post.id}`);
    
  } catch (error) {
    console.error('Ошибка при ответе:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/forum/topic/${req.params.id}`);
  }
};

exports.likePost = async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.session.user.id;
    
    if (!userId) {
      return res.status(401).json({ error: 'Требуется авторизация' });
    }
    
    const post = await ForumPost.findByPk(postId);
    
    if (!post) {
      return res.status(404).json({ error: 'Сообщение не найдено' });
    }

    const topic = await ForumTopic.findByPk(post.topic_id);
    if (!topic) {
      return res.status(404).json({ error: 'Топик не найден' });
    }

    if (topic.is_locked) {
      return res.status(403).json({ error: 'Тема закрыта. Реакции отключены.' });
    }
    
    const existingLike = await ForumPostLike.findOne({
      where: { 
        post_id: postId, 
        user_id: userId 
      }
    });
    
    let newLikesCount;
    let action;
    
    if (existingLike) {
      await existingLike.destroy();
      newLikesCount = post.likes_count - 1;
      action = 'unliked';
      
      await post.update({ likes_count: newLikesCount });
      
    } else {
      await ForumPostLike.create({ 
        post_id: postId, 
        user_id: userId 
      });
      
      newLikesCount = post.likes_count + 1;
      action = 'liked';
      
      await post.update({ likes_count: newLikesCount });
      
      if (post.user_id !== userId) {
        const liker = await User.findByPk(userId, { attributes: ['name'] });
        
        await notificationService.forumPostLiked(
          post.user_id,
          topic,
          post,
          liker.name
        );
      }
    }
    
    res.json({ 
      success: true, 
      action: action,
      likesCount: newLikesCount
    });
    
  } catch (error) {
    console.error('Ошибка при лайке:', error);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
};

exports.toggleSubscription = async (req, res) => {
  try {
    const topicId = req.params.id;
    const userId = req.session.user.id;
    
    const existingSub = await ForumSubscription.findOne({
      where: { topic_id: topicId, user_id: userId }
    });
    
    if (existingSub) {
      await existingSub.destroy();
      res.json({ success: true, action: 'unsubscribed' });
    } else {
      await ForumSubscription.create({ topic_id: topicId, user_id: userId });
      res.json({ success: true, action: 'subscribed' });
    }
    
  } catch (error) {
    console.error('Ошибка при подписке:', error);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
};

exports.getEditPost = async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.session.user.id;
    
    const post = await ForumPost.findOne({
      where: { id: postId },
      include: [{ model: ForumTopic, as: 'topic' }]
    });
    
    if (!post) {
      req.flash('error', 'Сообщение не найдено');
      return res.redirect('/forum');
    }
    
    const isAuthor = post.user_id === userId;
    const isModerator = req.session.user.role === 'moderator' || req.session.user.role === 'admin';
    
    if (!isAuthor && !isModerator) {
      req.flash('error', 'У вас нет прав для редактирования этого сообщения');
      return res.redirect(`/forum/topic/${post.topic_id}`);
    }
    
    res.render('forum/edit-post', {
      title: 'Редактирование сообщения',
      post,
      user: req.session.user,
      layout: 'layouts/main'
    });
    
  } catch (error) {
    console.error('Ошибка при загрузке формы редактирования:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/forum');
  }
};

exports.postEditPost = async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.session.user.id;
    const { content } = req.body;
    
    const post = await ForumPost.findByPk(postId);
    
    if (!post) {
      req.flash('error', 'Сообщение не найдено');
      return res.redirect('/forum');
    }
    
    const isAuthor = post.user_id === userId;
    const isModerator = req.session.user.role === 'moderator' || req.session.user.role === 'admin';
    
    if (!isAuthor && !isModerator) {
      req.flash('error', 'У вас нет прав для редактирования этого сообщения');
      return res.redirect(`/forum/topic/${post.topic_id}`);
    }
    
    const contentValidation = validatePlainText(content, 'Сообщение', { required: true, min: 2, max: 10000 });
    if (contentValidation.error) {
      req.flash('error', contentValidation.error);
      return res.redirect(`/forum/post/${postId}/edit`);
    }
    
    await post.update({
      content: contentValidation.value,
      is_edited: true,
      edited_by: userId,
      edited_at: new Date()
    });
    
    req.flash('success', 'Сообщение обновлено');
    res.redirect(`/forum/topic/${post.topic_id}#post-${postId}`);
    
  } catch (error) {
    console.error('Ошибка при редактировании:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/forum/post/${req.params.id}/edit`);
  }
};

exports.search = async (req, res) => {
  try {
    const queryValidation = validateSearchQuery(req.query.q || '', 'Поисковый запрос');
    const query = queryValidation.value;
    const page = parseInt(req.query.page) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;
    
    if (queryValidation.error || !query || query.length < 3) {
      return res.render('forum/search', {
        title: 'Поиск по форуму',
        query,
        results: [],
        errors: queryValidation.error ? [{ msg: queryValidation.error }] : [],
        user: req.session.user || null,
        layout: 'layouts/main'
      });
    }
    
    const { count, rows: topics } = await ForumTopic.findAndCountAll({
      where: {
        [Op.or]: [
          { title: { [Op.iLike]: `%${query}%` } },
          { content: { [Op.iLike]: `%${query}%` } }
        ],
        is_moderated: true
      },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        { model: ForumCategory, as: 'category', attributes: ['id', 'name'] }
      ],
      order: [['last_reply_at', 'DESC']],
      limit,
      offset
    });
    
    const posts = await ForumPost.findAll({
      where: {
        content: { [Op.iLike]: `%${query}%` },
        is_moderated: true
      },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name'] },
        { 
          model: ForumTopic, 
          as: 'topic',
          where: { is_moderated: true },
          required: true,
          include: [{ model: ForumCategory, as: 'category' }]
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: 10
    });
    
    res.render('forum/search', {
      title: 'Поиск по форуму',
      query,
      topics,
      posts,
      currentPage: page,
      totalPages: Math.ceil(count / limit),
      totalResults: count,
      user: req.session.user || null,
      layout: 'layouts/main'
    });
    
  } catch (error) {
    console.error('Ошибка при поиске:', error);
    req.flash('error', 'Произошла ошибка при поиске');
    res.redirect('/forum');
  }
};

exports.getPostAppealForm = async (req, res) => {
  try {
    const caseId = req.params.id;
    const userId = req.session.user.id;

    const moderationCase = await ForumPostModeration.findOne({
      where: { id: caseId, user_id: userId },
      include: [{ model: ForumTopic, as: 'topic', attributes: ['id', 'title'] }]
    });

    if (!moderationCase) {
      req.flash('error', 'Обращение не найдено');
      return res.redirect('/forum');
    }

    if (moderationCase.status !== 'deleted' && moderationCase.status !== 'appealed') {
      req.flash('error', 'По этому сообщению обращение уже обработано');
      return res.redirect(`/forum/topic/${moderationCase.topic_id}`);
    }

    res.render('forum/post-appeal', {
      title: 'Обращение по удалённому сообщению',
      moderationCase,
      user: req.session.user,
      layout: 'layouts/main'
    });
  } catch (error) {
    console.error('Ошибка при загрузке формы обращения:', error);
    req.flash('error', 'Не удалось открыть форму обращения');
    res.redirect('/forum');
  }
};

exports.postPostAppealForm = async (req, res) => {
  try {
    const caseId = req.params.id;
    const userId = req.session.user.id;
    const explanation = (req.body.explanation || '').trim();

    const explanationValidation = validatePlainText(explanation, 'Объяснение', { required: true, min: 10, max: 2000 });
    if (explanationValidation.error) {
      req.flash('error', explanationValidation.error);
      return res.redirect(`/forum/post-moderation/${caseId}/appeal`);
    }

    const moderationCase = await ForumPostModeration.findOne({
      where: { id: caseId, user_id: userId }
    });

    if (!moderationCase) {
      req.flash('error', 'Обращение не найдено');
      return res.redirect('/forum');
    }

    if (moderationCase.status !== 'deleted' && moderationCase.status !== 'appealed') {
      req.flash('error', 'По этому сообщению обращение уже обработано');
      return res.redirect(`/forum/topic/${moderationCase.topic_id}`);
    }

    await moderationCase.update({
      user_explanation: explanationValidation.value,
      status: 'appealed'
    });

    req.flash('success', 'Обращение отправлено администратору');
    res.redirect(`/forum/topic/${moderationCase.topic_id}`);
  } catch (error) {
    console.error('Ошибка при отправке обращения:', error);
    req.flash('error', 'Не удалось отправить обращение');
    res.redirect('/forum');
  }
};
