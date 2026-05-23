require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const { body, param, validationResult } = require('express-validator');

const { syncAccounts } = require('./accounts');
const { purgeExpiredSessions, createSession, getSession, destroySession, verifyLogin } = require('./auth');
const {
  sendEmail,
  listInbox,
  listSent,
  getEmailForUser,
  getEmailRaw,
  deleteEmailForUser,
  unreadCount,
} = require('./mail');
const { saveUploads, getFilePath, userCanAccessAttachment, MAX_FILES } = require('./attachments');

const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE = 'dgsi_session';
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT = path.join(__dirname, '..');

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  if (IS_PROD) {
    console.error('SESSION_SECRET (min. 32 caractères) requis en production.');
    process.exit(1);
  }
  process.env.SESSION_SECRET = crypto.randomBytes(48).toString('hex');
  console.warn('[dev] SESSION_SECRET généré automatiquement.');
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: MAX_FILES },
});

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", 'https://auth.defense.gouv.fr', 'https://fonts.googleapis.com', "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'https://auth.defense.gouv.fr', 'data:', 'blob:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'https://auth.defense.gouv.fr', 'https://fonts.gstatic.com'],
        frameSrc: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
  })
);

app.use((req, res, next) => {
  const forbidden = ['/account.txt', '/accounts.js', '/data/', '/.env'];
  if (forbidden.some((p) => req.path.toLowerCase().startsWith(p))) {
    return res.status(404).end();
  }
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser(process.env.SESSION_SECRET));
app.use(express.static(path.join(ROOT, 'public'), { index: false }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Trop de tentatives. Réessayez plus tard.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 120,
  message: { error: 'Limite de requêtes atteinte.' },
});

setInterval(purgeExpiredSessions, 60 * 60 * 1000);
purgeExpiredSessions();

function validationErrors(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ error: errors.array()[0].msg });
    return true;
  }
  return false;
}

function requireAuth(req, res, next) {
  const sessionId = req.signedCookies[SESSION_COOKIE];
  const session = getSession(sessionId);
  if (!session) {
    return res.status(401).json({ error: 'Non authentifié.' });
  }
  req.user = {
    id: session.user_id,
    email: session.email,
    displayName: session.display_name,
  };
  req.sessionId = session.id;
  req.csrfToken = session.csrf_token;
  next();
}

function requireCsrf(req, res, next) {
  const token = req.headers['x-csrf-token'];
  if (!token || token !== req.csrfToken) {
    return res.status(403).json({ error: 'Jeton CSRF invalide.' });
  }
  next();
}

function setSessionCookie(res, sessionId, expiresAt) {
  res.cookie(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'strict',
    signed: true,
    expires: new Date(expiresAt),
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, secure: IS_PROD, sameSite: 'strict' });
}

// --- Auth (connexion uniquement, pas d'inscription) ---

app.post(
  '/api/auth/login',
  authLimiter,
  [
    body('email').isEmail().normalizeEmail().withMessage('Adresse e-mail invalide.'),
    body('password').notEmpty().withMessage('Mot de passe requis.'),
  ],
  async (req, res) => {
    if (validationErrors(req, res)) return;
    const user = await verifyLogin(req.body.email, req.body.password);
    if (!user) {
      return res.status(401).json({ error: 'E-mail ou mot de passe incorrect.' });
    }
    const { sessionId, csrfToken, expiresAt } = createSession(user.id);
    setSessionCookie(res, sessionId, expiresAt);
    res.json({
      user: { email: user.email, displayName: user.displayName },
      csrfToken,
    });
  }
);

app.post('/api/auth/logout', requireAuth, requireCsrf, (req, res) => {
  destroySession(req.sessionId);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: { email: req.user.email, displayName: req.user.displayName },
    csrfToken: req.csrfToken,
    unread: unreadCount(req.user.id),
  });
});

// --- Mail ---

app.use('/api/mail', apiLimiter, requireAuth);

app.get('/api/mail/inbox', (req, res) => {
  res.json({ emails: listInbox(req.user.id) });
});

app.get('/api/mail/sent', (req, res) => {
  res.json({ emails: listSent(req.user.id) });
});

app.get(
  '/api/mail/attachment/:emailId/:attachId',
  [param('emailId').isUUID(), param('attachId').isUUID()],
  (req, res) => {
    if (validationErrors(req, res)) return;
    const email = getEmailRaw(req.params.emailId);
    if (!email) return res.status(404).end();
    const att = (email.attachments || []).find((a) => a.id === req.params.attachId);
    if (!att || !userCanAccessAttachment(att, req.user.id, email)) {
      return res.status(404).end();
    }
    const filePath = getFilePath(att.storage);
    if (!filePath) return res.status(404).end();
    res.setHeader('Content-Type', att.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(att.name)}"`);
    res.sendFile(filePath);
  }
);

app.get('/api/mail/:id', [param('id').isUUID().withMessage('Identifiant invalide.')], (req, res) => {
  if (validationErrors(req, res)) return;
  const email = getEmailForUser(req.params.id, req.user.id);
  if (!email) return res.status(404).json({ error: 'Message introuvable.' });
  res.json({ email });
});

app.post('/api/mail/send', requireCsrf, upload.array('files', MAX_FILES), (req, res) => {
  const to = String(req.body.to || '').trim();
  const subject = String(req.body.subject || '').trim();
  const textBody = String(req.body.body || '').trim();

  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return res.status(400).json({ error: 'Destinataire invalide.' });
  }
  if (!subject || subject.length > 200) {
    return res.status(400).json({ error: 'Objet requis (max. 200 car.).' });
  }

  let attachments = [];
  try {
    attachments = saveUploads(req.files);
  } catch (err) {
    if (err.code === 'INVALID_FILE') {
      return res.status(400).json({ error: err.message });
    }
    throw err;
  }

  if (!textBody && !attachments.length) {
    return res.status(400).json({ error: 'Message ou pièce jointe requis.' });
  }
  if (textBody.length > 50000) {
    return res.status(400).json({ error: 'Message trop long.' });
  }

  try {
    const sent = sendEmail({
      senderId: req.user.id,
      toEmail: to,
      subject,
      body: textBody,
      attachments,
    });
    res.status(201).json({ email: sent });
  } catch (err) {
    if (err.code === 'RECIPIENT_NOT_FOUND') {
      return res.status(404).json({ error: 'Destinataire introuvable ou non autorisé.' });
    }
    if (err.code === 'SELF_SEND') {
      return res.status(400).json({ error: 'Vous ne pouvez pas vous envoyer un message.' });
    }
    if (err.code === 'INVALID_CONTENT') {
      return res.status(400).json({ error: 'Contenu invalide.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur.' });
  }
});

app.delete(
  '/api/mail/:id',
  requireCsrf,
  [param('id').isUUID().withMessage('Identifiant invalide.')],
  (req, res) => {
    if (validationErrors(req, res)) return;
    const ok = deleteEmailForUser(req.params.id, req.user.id);
    if (!ok) return res.status(404).json({ error: 'Message introuvable.' });
    res.json({ ok: true });
  }
);

// --- Pages ---

const pages = {
  '/': 'login.html',
  '/login.html': 'login.html',
  '/messagerie.html': 'messagerie.html',
};

for (const [route, file] of Object.entries(pages)) {
  app.get(route, (_req, res) => {
    res.sendFile(path.join(ROOT, 'public', file));
  });
}

app.get('/register.html', (_req, res) => res.redirect('/login.html'));
app.get('/forgot-password.html', (_req, res) => res.redirect('/login.html'));
app.get('/reset-password.html', (_req, res) => res.redirect('/login.html'));

app.use((_req, res) => {
  res.status(404).sendFile(path.join(ROOT, 'public', 'login.html'));
});

async function boot() {
  await syncAccounts();
  let listenPort = PORT;
  const server = app.listen(listenPort, onReady);

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && listenPort < PORT + 10) {
      listenPort += 1;
      console.warn(`Port ${listenPort - 1} déjà utilisé, essai sur le port ${listenPort}…`);
      server.listen(listenPort, onReady);
      return;
    }
    console.error('Impossible de démarrer le serveur:', err.message);
    process.exit(1);
  });

  function onReady() {
    console.log(`DGSI Messagerie → http://localhost:${listenPort}`);
  }
}

boot().catch((err) => {
  console.error(err);
  process.exit(1);
});
