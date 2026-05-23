const sanitizeHtml = require('sanitize-html');
const { v4: uuidv4 } = require('uuid');
const { db } = require('./database');
const { isAllowedEmail } = require('./accounts');

const SANITIZE_OPTIONS = {
  allowedTags: ['b', 'i', 'em', 'strong', 'p', 'br', 'ul', 'ol', 'li', 'a'],
  allowedAttributes: { a: ['href', 'title'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  disallowedTagsMode: 'discard',
};

function sanitizeBody(text) {
  const plain = String(text || '').trim();
  if (!plain) return '';
  return sanitizeHtml(plain, SANITIZE_OPTIONS);
}

function findUserByEmail(email) {
  const normalized = email.toLowerCase().trim();
  if (!isAllowedEmail(normalized)) return null;
  const u = db.getUserByEmail(normalized);
  if (!u) return null;
  return { id: u.id, email: u.email, display_name: u.display_name };
}

function sendEmail({ senderId, toEmail, subject, body, attachments = [] }) {
  const recipient = findUserByEmail(toEmail);
  if (!recipient) {
    const err = new Error('RECIPIENT_NOT_FOUND');
    err.code = 'RECIPIENT_NOT_FOUND';
    throw err;
  }
  if (recipient.id === senderId) {
    const err = new Error('SELF_SEND');
    err.code = 'SELF_SEND';
    throw err;
  }

  const cleanSubject = String(subject || '').trim().slice(0, 200);
  const cleanBody = sanitizeBody(body);
  const hasFiles = attachments && attachments.length > 0;

  if (!cleanSubject || (!cleanBody && !hasFiles)) {
    const err = new Error('INVALID_CONTENT');
    err.code = 'INVALID_CONTENT';
    throw err;
  }

  const emailId = uuidv4();
  db.createEmail({
    id: emailId,
    sender_id: senderId,
    recipient_id: recipient.id,
    subject: cleanSubject,
    body: cleanBody || '(Pièces jointes uniquement)',
    attachments,
  });

  return {
    id: emailId,
    to: recipient.email,
    subject: cleanSubject,
    createdAt: new Date().toISOString(),
  };
}

function listInbox(userId) {
  return db.listInbox(userId);
}

function listSent(userId) {
  return db.listSent(userId);
}

function getEmailForUser(emailId, userId) {
  return db.getEmail(emailId, userId);
}

function getEmailRaw(emailId) {
  return db.getEmailRaw(emailId);
}

function deleteEmailForUser(emailId, userId) {
  return db.deleteOrTrashEmail(emailId, userId);
}

function unreadCount(userId) {
  return db.unreadCount(userId);
}

module.exports = {
  sendEmail,
  listInbox,
  listSent,
  getEmailForUser,
  getEmailRaw,
  deleteEmailForUser,
  unreadCount,
  findUserByEmail,
};
