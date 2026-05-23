const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

const ATTACH_DIR = path.join(__dirname, '..', 'data', 'attachments');

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 5;
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

if (!fs.existsSync(ATTACH_DIR)) {
  fs.mkdirSync(ATTACH_DIR, { recursive: true });
}

function safeName(name) {
  return String(name || 'fichier')
    .replace(/[^\w.\-àâäéèêëïîôùûüç\s]/gi, '_')
    .slice(0, 120);
}

function validateFile(file) {
  if (!file || !file.buffer) return 'Fichier invalide.';
  if (file.size > MAX_FILE_SIZE) return `Fichier trop volumineux (max ${MAX_FILE_SIZE / 1024 / 1024} Mo).`;
  if (!ALLOWED_MIME.has(file.mimetype)) return 'Type de fichier non autorisé.';
  return null;
}

function saveUpload(file) {
  const err = validateFile(file);
  if (err) {
    const e = new Error(err);
    e.code = 'INVALID_FILE';
    throw e;
  }
  const id = uuidv4();
  const ext = path.extname(safeName(file.originalname)).slice(0, 10);
  const storageName = `${id}${ext}`;
  const fullPath = path.join(ATTACH_DIR, storageName);
  fs.writeFileSync(fullPath, file.buffer);

  return {
    id,
    name: safeName(file.originalname),
    mime: file.mimetype,
    size: file.size,
    storage: storageName,
  };
}

function saveUploads(files) {
  const list = (files || []).slice(0, MAX_FILES);
  return list.map(saveUpload);
}

function getFilePath(storage) {
  const base = path.basename(storage);
  const resolved = path.join(ATTACH_DIR, base);
  if (!resolved.startsWith(ATTACH_DIR)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

function userCanAccessAttachment(attachment, userId, emailRecord) {
  if (!attachment || !emailRecord) return false;
  return emailRecord.sender_id === userId || emailRecord.recipient_id === userId;
}

module.exports = {
  saveUploads,
  getFilePath,
  userCanAccessAttachment,
  validateFile,
  MAX_FILES,
  MAX_FILE_SIZE,
  ALLOWED_MIME,
  ATTACH_DIR,
};
