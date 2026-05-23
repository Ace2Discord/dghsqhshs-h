const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { db } = require('./database');
const { isAllowedEmail } = require('./accounts');

const SESSION_DAYS = 7;

function createSession(userId) {
  const sessionId = uuidv4();
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  db.createSession({
    id: sessionId,
    user_id: userId,
    csrf_token: csrfToken,
    expires_at: expiresAt,
  });

  return { sessionId, csrfToken, expiresAt };
}

function getSession(sessionId) {
  if (!sessionId) return null;
  return db.getSession(sessionId);
}

function destroySession(sessionId) {
  if (!sessionId) return;
  db.deleteSession(sessionId);
}

function purgeExpiredSessions() {
  db.purgeExpired();
}

async function verifyLogin(email, password) {
  const normalized = email.toLowerCase().trim();
  if (!isAllowedEmail(normalized)) return null;

  const user = db.getUserByEmail(normalized);
  if (!user) return null;

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return null;

  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
  };
}

module.exports = {
  createSession,
  getSession,
  destroySession,
  purgeExpiredSessions,
  verifyLogin,
};
