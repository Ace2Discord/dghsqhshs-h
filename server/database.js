const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const DEFAULT_STORE = {
  users: [],
  sessions: [],
  password_resets: [],
  emails: [],
};

function loadStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    saveStore(DEFAULT_STORE);
    return structuredClone(DEFAULT_STORE);
  }
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

function saveStore(store) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

let store = loadStore();

function persist() {
  saveStore(store);
}

function nowIso() {
  return new Date().toISOString();
}

function isExpired(iso) {
  return new Date(iso) <= new Date();
}

const db = {
  getUserByEmail(email) {
    const e = email.toLowerCase().trim();
    return store.users.find((u) => u.email.toLowerCase() === e) || null;
  },

  getUserById(id) {
    return store.users.find((u) => u.id === id) || null;
  },

  createUser({ id, email, password_hash, display_name }) {
    store.users.push({
      id,
      email: email.toLowerCase().trim(),
      password_hash,
      display_name,
      created_at: nowIso(),
    });
    persist();
  },

  updateUserPassword(userId, passwordHash) {
    const u = store.users.find((x) => x.id === userId);
    if (u) {
      u.password_hash = passwordHash;
      persist();
    }
  },

  updateUser({ id, password_hash, display_name }) {
    const u = store.users.find((x) => x.id === id);
    if (u) {
      u.password_hash = password_hash;
      u.display_name = display_name;
      persist();
    }
  },

  removeUsersNotIn(allowedEmails) {
    const set = new Set(allowedEmails.map((e) => e.toLowerCase()));
    const before = store.users.length;
    const removedIds = store.users.filter((u) => !set.has(u.email.toLowerCase())).map((u) => u.id);
    store.users = store.users.filter((u) => set.has(u.email.toLowerCase()));
    store.sessions = store.sessions.filter((s) => !removedIds.includes(s.user_id));
    if (store.users.length !== before) persist();
    return before - store.users.length;
  },

  createSession({ id, user_id, csrf_token, expires_at }) {
    store.sessions.push({
      id,
      user_id,
      csrf_token,
      expires_at,
      created_at: nowIso(),
    });
    persist();
  },

  getSession(sessionId) {
    const s = store.sessions.find((x) => x.id === sessionId);
    if (!s || isExpired(s.expires_at)) return null;
    const u = store.users.find((x) => x.id === s.user_id);
    if (!u) return null;
    return {
      id: s.id,
      user_id: s.user_id,
      csrf_token: s.csrf_token,
      expires_at: s.expires_at,
      email: u.email,
      display_name: u.display_name,
    };
  },

  deleteSession(sessionId) {
    store.sessions = store.sessions.filter((s) => s.id !== sessionId);
    persist();
  },

  deleteSessionsByUser(userId) {
    store.sessions = store.sessions.filter((s) => s.user_id !== userId);
    persist();
  },

  purgeExpired() {
    const before = store.sessions.length + store.password_resets.length;
    store.sessions = store.sessions.filter((s) => !isExpired(s.expires_at));
    store.password_resets = store.password_resets.filter(
      (r) => r.used || isExpired(r.expires_at)
    );
    if (
      store.sessions.length + store.password_resets.length !== before
    ) {
      persist();
    }
  },

  invalidatePasswordResets(userId) {
    store.password_resets.forEach((r) => {
      if (r.user_id === userId && !r.used) r.used = 1;
    });
    persist();
  },

  createPasswordReset({ id, user_id, token_hash, expires_at }) {
    store.password_resets.push({
      id,
      user_id,
      token_hash,
      expires_at,
      used: 0,
      created_at: nowIso(),
    });
    persist();
  },

  getValidPasswordReset(tokenHash) {
    return (
      store.password_resets.find(
        (r) => r.token_hash === tokenHash && !r.used && !isExpired(r.expires_at)
      ) || null
    );
  },

  markPasswordResetUsed(tokenHash) {
    const r = store.password_resets.find((x) => x.token_hash === tokenHash);
    if (r) {
      r.used = 1;
      persist();
    }
  },

  createEmail({ id, sender_id, recipient_id, subject, body, attachments = [] }) {
    store.emails.push({
      id,
      sender_id,
      recipient_id,
      subject,
      body,
      attachments,
      is_read: 0,
      folder: 'inbox',
      created_at: nowIso(),
    });
    persist();
  },

  getEmailRaw(emailId) {
    return store.emails.find((x) => x.id === emailId) || null;
  },

  listInbox(userId) {
    return store.emails
      .filter((e) => e.recipient_id === userId && e.folder === 'inbox')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 100)
      .map((e) => {
        const u = store.users.find((x) => x.id === e.sender_id);
        return {
          id: e.id,
          subject: e.subject,
          body: e.body,
          is_read: e.is_read,
          created_at: e.created_at,
          from_email: u?.email || '',
          from_name: u?.display_name || '',
          attachments: e.attachments || [],
        };
      });
  },

  listSent(userId) {
    return store.emails
      .filter((e) => e.sender_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 100)
      .map((e) => {
        const u = store.users.find((x) => x.id === e.recipient_id);
        return {
          id: e.id,
          subject: e.subject,
          body: e.body,
          created_at: e.created_at,
          to_email: u?.email || '',
          to_name: u?.display_name || '',
          attachments: e.attachments || [],
        };
      });
  },

  getEmail(emailId, userId) {
    const e = store.emails.find((x) => x.id === emailId);
    if (!e || (e.recipient_id !== userId && e.sender_id !== userId)) return null;
    const su = store.users.find((x) => x.id === e.sender_id);
    const ru = store.users.find((x) => x.id === e.recipient_id);
    if (e.recipient_id === userId && !e.is_read) {
      e.is_read = 1;
      persist();
    }
    return {
      id: e.id,
      subject: e.subject,
      body: e.body,
      is_read: e.is_read,
      created_at: e.created_at,
      recipient_id: e.recipient_id,
      sender_id: e.sender_id,
      from_email: su?.email || '',
      from_name: su?.display_name || '',
      to_email: ru?.email || '',
      to_name: ru?.display_name || '',
      attachments: e.attachments || [],
    };
  },

  deleteOrTrashEmail(emailId, userId) {
    const e = store.emails.find((x) => x.id === emailId);
    if (!e) return false;
    if (e.recipient_id === userId) {
      e.folder = 'trash';
      persist();
      return true;
    }
    if (e.sender_id === userId) {
      store.emails = store.emails.filter((x) => x.id !== emailId);
      persist();
      return true;
    }
    return false;
  },

  unreadCount(userId) {
    return store.emails.filter(
      (e) =>
        e.recipient_id === userId && e.folder === 'inbox' && e.is_read === 0
    ).length;
  },
};

module.exports = { db, STORE_PATH };
