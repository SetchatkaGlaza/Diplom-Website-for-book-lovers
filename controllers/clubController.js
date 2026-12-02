const { Club, ClubMember, ClubPost, Book, User, Notification } = require('../models');
const { Op } = require('sequelize');
const { validatePlainText, validateSearchQuery } = require('../utils/validators');
const { getAvatarUrl, getCoverUrl } = require('../utils/imageUrls');

const decorateBook = (book) => book
  ? { ...book.toJSON(), coverUrl: getCoverUrl(book.cover_image, book.cover_public_id) }
  : null;

const decorateUser = (user) => user
  ? { ...user.toJSON(), avatarUrl: getAvatarUrl(user.avatar, user.avatar_public_id) }
  : null;

const getMembership = (clubId, userId, memberships) =>
  (memberships || []).find((m) => m.user_id === userId && m.club_id === clubId);

exports.getClubs = async (req, res) => {
  try {
    const userId = req.session.user ? req.session.user.id : null;

    const clubs = await Club.findAll({
      include: [
        { model: User, as: 'owner', attributes: ['id', 'name'] },
        { model: Book, as: 'bookOfMonth', attributes: ['id', 'title', 'author', 'cover_image', 'cover_public_id'] },
        { model: ClubMember, as: 'memberships' }
      ],
      order: [['createdAt', 'DESC']]
    });

    const myMemberships = userId
      ? await ClubMember.findAll({ where: { user_id: userId } })
      : [];

    const clubList = clubs.map((club) => {
      const activeMembers = (club.memberships || []).filter((m) => m.status === 'active');
      const myMembership = myMemberships.find((m) => m.club_id === club.id);
      return {
        ...club.toJSON(),
        membersCount: activeMembers.length,
        bookOfMonth: decorateBook(club.bookOfMonth),
        owner: decorateUser(club.owner),
        isOwner: userId ? club.owner_id === userId : false,
        myStatus: myMembership ? myMembership.status : null,
        isMember: myMembership ? myMembership.status === 'active' : false
      };
    });

    res.render('clubs/index', {
      title: 'Клубы читателей',
      clubs: clubList
    });
  } catch (error) {
    console.error('Ошибка при загрузке клубов:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/');
  }
};

exports.getNewClub = (req, res) => {
  res.render('clubs/new', { title: 'Создать клуб' });
};

exports.postNewClub = async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { name, description, is_private } = req.body;

    const nameCheck = validateSearchQuery(name, 'Название клуба');
    const errors = [];
    if (nameCheck.error || !name || name.trim().length < 3 || name.trim().length > 100) {
      errors.push('Название клуба: 3–100 символов, без HTML и спецсимволов');
    }

    const descCheck = validatePlainText(description, 'Описание', { required: false, min: 0, max: 2000 });
    if (descCheck.error) errors.push(descCheck.error);

    if (errors.length > 0) {
      req.flash('error', errors.join('. '));
      return res.redirect('/clubs/new');
    }

    const club = await Club.create({
      name: name.trim(),
      description: descCheck.value || null,
      is_private: is_private === 'on',
      owner_id: userId
    });

    await ClubMember.create({
      club_id: club.id,
      user_id: userId,
      status: 'active'
    });

    req.flash('success', `Клуб «${club.name}» создан. Вы — его владелец.`);
    res.redirect(`/clubs/${club.id}`);
  } catch (error) {
    console.error('Ошибка при создании клуба:', error);
    req.flash('error', 'Не удалось создать клуб');
    res.redirect('/clubs/new');
  }
};

exports.getClub = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const userId = req.session.user ? req.session.user.id : null;

    const club = await Club.findByPk(clubId, {
      include: [
        { model: User, as: 'owner', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] },
        { model: Book, as: 'bookOfMonth' },
        { model: ClubMember, as: 'memberships', include: [{ model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] }] }
      ]
    });

    if (!club) {
      req.flash('error', 'Клуб не найден');
      return res.redirect('/clubs');
    }

    const myMembership = userId ? (club.memberships || []).find((m) => m.user_id === userId) : null;
    const isMember = myMembership && myMembership.status === 'active';
    const isOwner = userId && club.owner_id === userId;
    const isStaff = req.session.user && (req.session.user.role === 'admin' || req.session.user.role === 'moderator');

    // Приватный клуб: стена и участники только для своих
    const canSeeContent = !club.is_private || isMember || isOwner || isStaff;

    let wallPosts = [];
    if (canSeeContent) {
      const wallPostRows = await ClubPost.findAll({
        where: { club_id: clubId },
        include: [{ model: User, as: 'user', attributes: ['id', 'name', 'avatar', 'avatar_public_id'] }],
        order: [['createdAt', 'DESC']],
        limit: 50
      });
      wallPosts = wallPostRows.map((post) => ({ ...post.toJSON(), user: decorateUser(post.user) }));
    }

    const activeMembers = (club.memberships || []).filter((m) => m.status === 'active');
    const pendingRequests = isOwner
      ? (club.memberships || []).filter((m) => m.status === 'pending')
      : [];

    // Каталог для выбора книги месяца (владелец)
    const allBooks = await Book.findAll({ attributes: ['id', 'title', 'author'], order: [['title', 'ASC']] });

    res.render('clubs/show', {
      title: `Клуб «${club.name}»`,
      wallPosts,
      allBooks,
      club: {
        ...club.toJSON(),
        owner: decorateUser(club.owner),
        bookOfMonth: decorateBook(club.bookOfMonth),
        membersCount: activeMembers.length,
        wallPosts,
        activeMembers: activeMembers.map((m) => ({ ...m.toJSON(), user: decorateUser(m.user) })),
        pendingRequests: pendingRequests.map((m) => ({ ...m.toJSON(), user: decorateUser(m.user) }))
      },
      isMember: Boolean(isMember),
      isOwner: Boolean(isOwner),
      canSeeContent,
      myMembership: myMembership ? myMembership.status : null
    });
  } catch (error) {
    console.error('Ошибка при загрузке клуба:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/clubs');
  }
};

exports.joinClub = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const userId = req.session.user.id;

    const club = await Club.findByPk(clubId);
    if (!club) {
      req.flash('error', 'Клуб не найден');
      return res.redirect('/clubs');
    }

    const existing = await ClubMember.findOne({ where: { club_id: clubId, user_id: userId } });
    if (existing && existing.status === 'active') {
      req.flash('error', 'Вы уже участник клуба');
      return res.redirect(`/clubs/${clubId}`);
    }

    if (club.is_private) {
      // Заявка на вступление
      if (existing && existing.status === 'pending') {
        req.flash('error', 'Ваша заявка уже отправлена и ждёт одобрения');
        return res.redirect(`/clubs/${clubId}`);
      }
      if (existing) {
        await existing.update({ status: 'pending' });
      } else {
        await ClubMember.create({ club_id: clubId, user_id: userId, status: 'pending' });
      }

      await Notification.create({
        user_id: club.owner_id,
        type: 'club_join_request',
        title: 'Заявка в клуб',
        message: `${req.session.user.name} подал заявку на вступление в клуб «${club.name}».`,
        link: `/clubs/${clubId}`
      });

      req.flash('success', 'Заявка отправлена владельцу клуба');
    } else {
      if (existing) {
        await existing.update({ status: 'active' });
      } else {
        await ClubMember.create({ club_id: clubId, user_id: userId, status: 'active' });
      }

      if (club.owner_id !== userId) {
        await Notification.create({
          user_id: club.owner_id,
          type: 'club',
          title: 'Новый участник клуба',
          message: `${req.session.user.name} вступил в клуб «${club.name}».`,
          link: `/clubs/${clubId}`
        });
      }

      req.flash('success', `Добро пожаловать в клуб «${club.name}»!`);
    }

    res.redirect(`/clubs/${clubId}`);
  } catch (error) {
    console.error('Ошибка при вступлении в клуб:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/clubs');
  }
};

exports.leaveClub = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const userId = req.session.user.id;

    const club = await Club.findByPk(clubId);
    if (club && club.owner_id === userId) {
      req.flash('error', 'Владелец не может покинуть клуб. Передайте права или удалите клуб');
      return res.redirect(`/clubs/${clubId}`);
    }

    await ClubMember.destroy({ where: { club_id: clubId, user_id: userId } });
    req.flash('success', 'Вы покинули клуб');
    res.redirect('/clubs');
  } catch (error) {
    console.error('Ошибка при выходе из клуба:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/clubs');
  }
};

exports.removeMember = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const memberId = parseInt(req.params.memberId, 10);
    const userId = req.session.user.id;

    const club = await Club.findByPk(clubId);
    if (!club || club.owner_id !== userId) {
      req.flash('error', 'Только владелец может удалять участников');
      return res.redirect(`/clubs/${clubId}`);
    }

    if (memberId === userId) {
      req.flash('error', 'Используйте «Покинуть клуб» для выхода');
      return res.redirect(`/clubs/${clubId}`);
    }

    await ClubMember.destroy({ where: { club_id: clubId, user_id: memberId } });
    req.flash('success', 'Участник удалён из клуба');
    res.redirect(`/clubs/${clubId}`);
  } catch (error) {
    console.error('Ошибка удаления участника:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/clubs/${req.params.id}`);
  }
};

// Владелец: одобрить / отклонить заявку
exports.handleJoinRequest = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const memberId = parseInt(req.params.memberId, 10);
    const { action } = req.body;
    const userId = req.session.user.id;

    const club = await Club.findByPk(clubId);
    if (!club || club.owner_id !== userId) {
      req.flash('error', 'Только владелец обрабатывает заявки');
      return res.redirect(`/clubs/${clubId}`);
    }

    const membership = await ClubMember.findOne({
      where: { club_id: clubId, user_id: memberId, status: 'pending' }
    });
    if (!membership) {
      req.flash('error', 'Заявка не найдена');
      return res.redirect(`/clubs/${clubId}`);
    }

    if (action === 'approve') {
      await membership.update({ status: 'active' });
      await Notification.create({
        user_id: memberId,
        type: 'club',
        title: 'Заявка одобрена',
        message: `Ваша заявка в клуб «${club.name}» одобрена. Добро пожаловать!`,
        link: `/clubs/${clubId}`
      });
      req.flash('success', 'Заявка одобрена');
    } else {
      await membership.update({ status: 'rejected' });
      req.flash('success', 'Заявка отклонена');
    }

    res.redirect(`/clubs/${clubId}`);
  } catch (error) {
    console.error('Ошибка обработки заявки:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/clubs/${req.params.id}`);
  }
};

// Владелец: назначить книгу месяца
exports.setBookOfMonth = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const userId = req.session.user.id;
    const { book_id } = req.body;

    const club = await Club.findByPk(clubId);
    if (!club || club.owner_id !== userId) {
      req.flash('error', 'Только владелец назначает книгу месяца');
      return res.redirect(`/clubs/${clubId}`);
    }

    const bookId = parseInt(book_id, 10);
    const book = Number.isInteger(bookId) ? await Book.findByPk(bookId) : null;

    if (!book) {
      req.flash('error', 'Книга не найдена');
      return res.redirect(`/clubs/${clubId}`);
    }

    await club.update({ book_of_month_id: book.id });

    // Уведомить участников о книге месяца
    const members = await ClubMember.findAll({
      where: { club_id: clubId, status: 'active' },
      attributes: ['user_id']
    });
    for (const member of members) {
      if (member.user_id === userId) continue;
      await Notification.create({
        user_id: member.user_id,
        type: 'club',
        title: 'Книга месяца выбрана',
        message: `В клубе «${club.name}» книга месяца: «${book.title}». Присоединяйтесь к обсуждению!`,
        link: `/books/${book.id}`
      });
    }

    req.flash('success', `Книга месяца: «${book.title}»`);
    res.redirect(`/clubs/${clubId}`);
  } catch (error) {
    console.error('Ошибка назначения книги месяца:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/clubs/${req.params.id}`);
  }
};

exports.postWallMessage = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const userId = req.session.user.id;
    const { content } = req.body;

    const membership = await ClubMember.findOne({
      where: { club_id: clubId, user_id: userId, status: 'active' }
    });
    const club = await Club.findByPk(clubId);
    const isOwner = club && club.owner_id === userId;

    if (!membership && !isOwner) {
      req.flash('error', 'Писать на стене могут только участники клуба');
      return res.redirect(`/clubs/${clubId}`);
    }

    const contentCheck = validatePlainText(content, 'Сообщение', { required: true, min: 2, max: 2000 });
    if (contentCheck.error) {
      req.flash('error', contentCheck.error);
      return res.redirect(`/clubs/${clubId}`);
    }

    await ClubPost.create({
      club_id: clubId,
      user_id: userId,
      content: contentCheck.value
    });

    // Уведомить участников (кроме автора)
    if (club) {
      const members = await ClubMember.findAll({
        where: { club_id: clubId, status: 'active' },
        attributes: ['user_id']
      });
      const notifyIds = new Set(members.map((m) => m.user_id));
      notifyIds.delete(userId);
      if (club.owner_id !== userId) notifyIds.add(club.owner_id);
      for (const notifyId of notifyIds) {
        await Notification.create({
          user_id: notifyId,
          type: 'club_post',
          title: 'Новое сообщение в клубе',
          message: `${req.session.user.name} написал на стене клуба «${club.name}».`,
          link: `/clubs/${clubId}`
        });
      }
    }

    req.flash('success', 'Сообщение добавлено на стену');
    res.redirect(`/clubs/${clubId}`);
  } catch (error) {
    console.error('Ошибка поста на стене клуба:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/clubs/${req.params.id}`);
  }
};

exports.deleteWallMessage = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const postId = parseInt(req.params.postId, 10);
    const userId = req.session.user.id;

    const club = await Club.findByPk(clubId);
    const post = await ClubPost.findByPk(postId);
    const isOwner = club && club.owner_id === userId;
    const isStaff = req.session.user.role === 'admin' || req.session.user.role === 'moderator';

    if (!post || post.club_id !== clubId) {
      req.flash('error', 'Сообщение не найдено');
      return res.redirect(`/clubs/${clubId}`);
    }

    if (post.user_id !== userId && !isOwner && !isStaff) {
      req.flash('error', 'Недостаточно прав');
      return res.redirect(`/clubs/${clubId}`);
    }

    await post.destroy();
    req.flash('success', 'Сообщение удалено');
    res.redirect(`/clubs/${clubId}`);
  } catch (error) {
    console.error('Ошибка удаления поста клуба:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect(`/clubs/${req.params.id}`);
  }
};

exports.deleteClub = async (req, res) => {
  try {
    const clubId = parseInt(req.params.id, 10);
    const userId = req.session.user.id;

    const club = await Club.findByPk(clubId);
    if (!club) {
      req.flash('error', 'Клуб не найден');
      return res.redirect('/clubs');
    }

    const isStaff = req.session.user.role === 'admin';
    if (club.owner_id !== userId && !isStaff) {
      req.flash('error', 'Только владелец может удалить клуб');
      return res.redirect(`/clubs/${clubId}`);
    }

    await club.destroy();
    req.flash('success', `Клуб «${club.name}» удалён`);
    res.redirect('/clubs');
  } catch (error) {
    console.error('Ошибка удаления клуба:', error);
    req.flash('error', 'Произошла ошибка');
    res.redirect('/clubs');
  }
};
