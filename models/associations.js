const User = require('./User');
const Genre = require('./Genre');
const Book = require('./Book');
const Review = require('./Review');
const UserBook = require('./UserBook');
const ReviewLike = require('./ReviewLike');
const BookDiscussion = require('./BookDiscussion');
const BookDiscussionLike = require('./BookDiscussionLike');
const DirectMessage = require('./DirectMessage');
const UserBlock = require('./UserBlock');
const UserReport = require('./UserReport');
const Club = require('./Club');
const ClubMember = require('./ClubMember');
const ClubPost = require('./ClubPost');
const PasswordReset = require('./PasswordReset');
const LoginAttempt = require('./LoginAttempt');
const Notification = require('./Notification');
const ForumCategory = require('./ForumCategory');
const ForumTopic = require('./ForumTopic');
const ForumPost = require('./ForumPost');
const ForumPostLike = require('./ForumPostLike');
const ForumSubscription = require('./ForumSubscription');
const ForumPostModeration = require('./ForumPostModeration');
const EmailChangeRequest = require('./EmailChangeRequest');

/**
 * Этот файл устанавливает связи между моделями
 * Важно: все модели уже должны быть импортированы!
 */
PasswordReset.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

ForumCategory.hasMany(ForumTopic, {
  foreignKey: 'category_id',
  as: 'topics',
  onDelete: 'CASCADE'
});

ForumTopic.belongsTo(ForumCategory, {
  foreignKey: 'category_id',
  as: 'category'
});

// Пользователь - Темы
User.hasMany(ForumTopic, {
  foreignKey: 'user_id',
  as: 'forumTopics',
  onDelete: 'CASCADE'
});

ForumTopic.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user'
});

// Пользователь - Последний ответ в теме
ForumTopic.belongsTo(User, {
  foreignKey: 'last_reply_user_id',
  as: 'lastReplyUser'
});

// Тема - Сообщения
ForumTopic.hasMany(ForumPost, {
  foreignKey: 'topic_id',
  as: 'posts',
  onDelete: 'CASCADE'
});

ForumPost.belongsTo(ForumTopic, {
  foreignKey: 'topic_id',
  as: 'topic'
});

// Пользователь - Сообщения
User.hasMany(ForumPost, {
  foreignKey: 'user_id',
  as: 'forumPosts',
  onDelete: 'CASCADE'
});

ForumPost.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user'
});

// Кто редактировал сообщение
ForumPost.belongsTo(User, {
  foreignKey: 'edited_by',
  as: 'editor'
});

// Лайки сообщений
ForumPost.hasMany(ForumPostLike, {
  foreignKey: 'post_id',
  as: 'likes',
  onDelete: 'CASCADE'
});

ForumPostLike.belongsTo(ForumPost, {
  foreignKey: 'post_id',
  as: 'post'
});

User.hasMany(ForumPostLike, {
  foreignKey: 'user_id',
  as: 'forumPostLikes',
  onDelete: 'CASCADE'
});

ForumPostLike.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user'
});

// Подписки на темы
ForumTopic.hasMany(ForumSubscription, {
  foreignKey: 'topic_id',
  as: 'subscriptions',
  onDelete: 'CASCADE'
});

ForumSubscription.belongsTo(ForumTopic, {
  foreignKey: 'topic_id',
  as: 'topic'
});

User.hasMany(ForumSubscription, {
  foreignKey: 'user_id',
  as: 'forumSubscriptions',
  onDelete: 'CASCADE'
});

ForumSubscription.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user'
});

ForumTopic.hasMany(ForumPostModeration, {
  foreignKey: 'topic_id',
  as: 'moderationCases',
  onDelete: 'CASCADE'
});

ForumPostModeration.belongsTo(ForumTopic, {
  foreignKey: 'topic_id',
  as: 'topic'
});

User.hasMany(ForumPostModeration, {
  foreignKey: 'user_id',
  as: 'forumPostModerations',
  onDelete: 'CASCADE'
});

ForumPostModeration.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user'
});

ForumPostModeration.belongsTo(User, {
  foreignKey: 'moderator_id',
  as: 'moderator'
});

ForumPostModeration.belongsTo(User, {
  foreignKey: 'reviewed_by',
  as: 'reviewer'
});

Notification.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

User.hasMany(Notification, {
  foreignKey: 'user_id',
  as: 'notifications',
  onDelete: 'CASCADE'
});

User.hasMany(PasswordReset, {
  foreignKey: 'user_id',
  as: 'passwordResets',
  onDelete: 'CASCADE'
});

LoginAttempt.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

User.hasMany(LoginAttempt, {
  foreignKey: 'user_id',
  as: 'loginAttempts',
  onDelete: 'CASCADE'
});

Book.belongsTo(Genre, {
  foreignKey: 'genre_id',
  as: 'genre'
});

Genre.hasMany(Book, {
  foreignKey: 'genre_id',
  as: 'books'
});

Review.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

Review.belongsTo(Book, {
  foreignKey: 'book_id',
  as: 'book',
  onDelete: 'CASCADE'
});

User.hasMany(Review, {
  foreignKey: 'user_id',
  as: 'reviews',
  onDelete: 'CASCADE'
});

Book.hasMany(Review, {
  foreignKey: 'book_id',
  as: 'reviews',
  onDelete: 'CASCADE'
});

UserBook.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

UserBook.belongsTo(Book, {
  foreignKey: 'book_id',
  as: 'book',
  onDelete: 'CASCADE'
});

User.hasMany(UserBook, {
  foreignKey: 'user_id',
  as: 'userBooks',
  onDelete: 'CASCADE'
});

Book.hasMany(UserBook, {
  foreignKey: 'book_id',
  as: 'userBooks',
  onDelete: 'CASCADE'
});

ReviewLike.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

ReviewLike.belongsTo(Review, {
  foreignKey: 'review_id',
  as: 'review',
  onDelete: 'CASCADE'
});

User.hasMany(ReviewLike, {
  foreignKey: 'user_id',
  as: 'reviewReactions',
  onDelete: 'CASCADE'
});

Review.hasMany(ReviewLike, {
  foreignKey: 'review_id',
  as: 'reactions',
  onDelete: 'CASCADE'
});

User.belongsToMany(Review, {
  through: ReviewLike,
  foreignKey: 'user_id',
  otherKey: 'review_id',
  as: 'votedReviews'
});

Review.belongsToMany(User, {
  through: ReviewLike,
  foreignKey: 'review_id',
  otherKey: 'user_id',
  as: 'voters'
});

module.exports = {
  User,
  Genre,
  Book,
  Review,
  UserBook,
  ReviewLike,
  PasswordReset,
  LoginAttempt,
  Notification,
  ForumCategory,
  ForumTopic,
  ForumPost,
  ForumPostLike,
  ForumSubscription,
  ForumPostModeration
};

User.hasMany(EmailChangeRequest, {
  foreignKey: 'user_id',
  as: 'emailChangeRequests',
  onDelete: 'CASCADE'
});

EmailChangeRequest.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user'
});

EmailChangeRequest.belongsTo(User, {
  foreignKey: 'resolved_by',
  as: 'resolver'
});

// ===== Обсуждение книг (тред на каждую книгу) =====
BookDiscussion.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

BookDiscussion.belongsTo(Book, {
  foreignKey: 'book_id',
  as: 'book',
  onDelete: 'CASCADE'
});

BookDiscussion.belongsTo(BookDiscussion, {
  foreignKey: 'parent_id',
  as: 'parent'
});

BookDiscussion.hasMany(BookDiscussion, {
  foreignKey: 'parent_id',
  as: 'replies',
  onDelete: 'CASCADE'
});

Book.hasMany(BookDiscussion, {
  foreignKey: 'book_id',
  as: 'discussionMessages',
  onDelete: 'CASCADE'
});

User.hasMany(BookDiscussion, {
  foreignKey: 'user_id',
  as: 'discussionMessages',
  onDelete: 'CASCADE'
});

BookDiscussionLike.belongsTo(BookDiscussion, {
  foreignKey: 'message_id',
  as: 'message',
  onDelete: 'CASCADE'
});

BookDiscussionLike.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

BookDiscussion.hasMany(BookDiscussionLike, {
  foreignKey: 'message_id',
  as: 'reactions',
  onDelete: 'CASCADE'
});

User.hasMany(BookDiscussionLike, {
  foreignKey: 'user_id',
  as: 'discussionReactions',
  onDelete: 'CASCADE'
});


// ===== Привязка тем форума к книгам =====
Book.hasMany(ForumTopic, {
  foreignKey: 'book_id',
  as: 'bookTopics',
  onDelete: 'SET NULL'
});

ForumTopic.belongsTo(Book, {
  foreignKey: 'book_id',
  as: 'book'
});

// ===== Личные чаты =====
DirectMessage.belongsTo(User, {
  foreignKey: 'sender_id',
  as: 'sender',
  onDelete: 'CASCADE'
});

DirectMessage.belongsTo(User, {
  foreignKey: 'recipient_id',
  as: 'recipient',
  onDelete: 'CASCADE'
});

User.hasMany(DirectMessage, {
  foreignKey: 'sender_id',
  as: 'sentMessages',
  onDelete: 'CASCADE'
});

User.hasMany(DirectMessage, {
  foreignKey: 'recipient_id',
  as: 'receivedMessages',
  onDelete: 'CASCADE'
});

UserBlock.belongsTo(User, {
  foreignKey: 'blocker_id',
  as: 'blocker',
  onDelete: 'CASCADE'
});

UserBlock.belongsTo(User, {
  foreignKey: 'blocked_id',
  as: 'blockedUser',
  onDelete: 'CASCADE'
});

UserReport.belongsTo(User, {
  foreignKey: 'reporter_id',
  as: 'reporter',
  onDelete: 'CASCADE'
});

UserReport.belongsTo(User, {
  foreignKey: 'reported_user_id',
  as: 'reportedUser',
  onDelete: 'CASCADE'
});

// ===== Клубы =====
Club.belongsTo(User, {
  foreignKey: 'owner_id',
  as: 'owner',
  onDelete: 'CASCADE'
});

Club.belongsTo(Book, {
  foreignKey: 'book_of_month_id',
  as: 'bookOfMonth'
});

Club.hasMany(ClubMember, {
  foreignKey: 'club_id',
  as: 'memberships',
  onDelete: 'CASCADE'
});

Club.hasMany(ClubPost, {
  foreignKey: 'club_id',
  as: 'wallPosts',
  onDelete: 'CASCADE'
});

ClubMember.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

ClubMember.belongsTo(Club, {
  foreignKey: 'club_id',
  as: 'club',
  onDelete: 'CASCADE'
});

ClubPost.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE'
});

ClubPost.belongsTo(Club, {
  foreignKey: 'club_id',
  as: 'club',
  onDelete: 'CASCADE'
});

User.hasMany(ClubMember, {
  foreignKey: 'user_id',
  as: 'clubMemberships',
  onDelete: 'CASCADE'
});

User.hasMany(ClubPost, {
  foreignKey: 'user_id',
  as: 'clubPosts',
  onDelete: 'CASCADE'
});

Club.hasMany(ClubMember, {
  foreignKey: 'club_id',
  as: 'joinRequests'
});

// ===== Фаза E: авторы, подборки, поддержка =====
const Author = require('./Author');
const Collection = require('./Collection');
const CollectionBook = require('./CollectionBook');
const SupportTicket = require('./SupportTicket');

Author.hasMany(Book, { foreignKey: 'author_id', as: 'books', onDelete: 'SET NULL' });
Book.belongsTo(Author, { foreignKey: 'author_id', as: 'authorProfile' });

Collection.hasMany(CollectionBook, { foreignKey: 'collection_id', as: 'items', onDelete: 'CASCADE' });
CollectionBook.belongsTo(Collection, { foreignKey: 'collection_id', as: 'collection' });
CollectionBook.belongsTo(Book, { foreignKey: 'book_id', as: 'book' });
Collection.belongsToMany(Book, {
  through: CollectionBook,
  foreignKey: 'collection_id',
  otherKey: 'book_id',
  as: 'books'
});
Book.belongsToMany(Collection, {
  through: CollectionBook,
  foreignKey: 'book_id',
  otherKey: 'collection_id',
  as: 'collections'
});

User.hasMany(SupportTicket, { foreignKey: 'user_id', as: 'supportTickets', onDelete: 'CASCADE' });
SupportTicket.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
SupportTicket.belongsTo(User, { foreignKey: 'resolved_by', as: 'resolver' });
