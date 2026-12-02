const sequelize = require('../config/database');

const User = require('./User');
const Author = require('./Author');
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
const LoginAttempt = require('./LoginAttempt');
const PasswordReset = require('./PasswordReset');
const Notification = require('./Notification');
const ForumCategory = require('./ForumCategory');
const ForumTopic = require('./ForumTopic');
const ForumPost = require('./ForumPost');
const ForumPostLike = require('./ForumPostLike');
const ForumSubscription = require('./ForumSubscription');
const ForumPostModeration = require('./ForumPostModeration');
const EmailChangeRequest = require('./EmailChangeRequest');
const Collection = require('./Collection');
const CollectionBook = require('./CollectionBook');
const SupportTicket = require('./SupportTicket');

require('./associations');

module.exports = {
  Author, Collection, CollectionBook, SupportTicket,
  sequelize,
  User,
  Genre,
  Book,
  Review,
  UserBook,
  ReviewLike,
  BookDiscussion,
  BookDiscussionLike,
  DirectMessage,
  UserBlock,
  UserReport,
  Club,
  ClubMember,
  ClubPost,
  LoginAttempt,
  PasswordReset,
  Notification,
  ForumCategory,
  ForumTopic,
  ForumPost,
  ForumPostLike,
  ForumSubscription,
  ForumPostModeration,
  EmailChangeRequest
};
