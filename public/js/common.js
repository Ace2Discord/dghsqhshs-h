const API = '';

let csrfToken = null;

function showPassword() {
  const input = document.getElementById('password');
  const checkbox = document.getElementById('password-show');
  if (input && checkbox) {
    input.type = checkbox.checked ? 'text' : 'password';
  }
}

function showAlert(containerId, message, type = 'error') {
  const el = document.getElementById(containerId);
  if (!el) return;
  const cls = type === 'success' ? 'fr-alert--success' : 'fr-alert--error';
  el.innerHTML = `<div class="fr-alert ${cls}" role="alert"><p>${escapeHtml(message)}</p></div>`;
}

function clearAlert(containerId) {
  const el = document.getElementById(containerId);
  if (el) el.innerHTML = '';
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (csrfToken && options.method && options.method !== 'GET') {
    headers['X-CSRF-Token'] = csrfToken;
  }
  const res = await fetch(API + path, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Une erreur est survenue.');
  }
  return data;
}

async function apiForm(path, formData, method = 'POST') {
  const headers = {};
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  const res = await fetch(API + path, {
    method,
    credentials: 'same-origin',
    headers,
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Une erreur est survenue.');
  }
  return data;
}

async function checkAuth(redirectToLogin = true) {
  try {
    const data = await api('/api/auth/me');
    csrfToken = data.csrfToken;
    return data;
  } catch {
    if (redirectToLogin) window.location.href = '/login.html';
    return null;
  }
}

function setLoading(btn, loading) {
  if (!btn) return;
  btn.disabled = loading;
  btn.dataset.originalText = btn.dataset.originalText || btn.textContent;
  btn.textContent = loading ? 'Chargement…' : btn.dataset.originalText;
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : iso + 'Z');
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function truncate(str, len = 80) {
  const s = String(str || '').replace(/\s+/g, ' ');
  return s.length > len ? s.slice(0, len) + '…' : s;
}
