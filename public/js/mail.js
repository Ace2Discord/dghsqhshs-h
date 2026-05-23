let currentView = 'inbox';
let lastListView = 'inbox';
let currentEmailId = null;
let sessionUser = null;
/** @type {File[]} */
let pendingFiles = [];

const MAX_FILES = 5;

document.addEventListener('DOMContentLoaded', async () => {
  sessionUser = await checkAuth(true);
  if (!sessionUser) return;

  document.getElementById('user-email').textContent = sessionUser.user.email;
  document.getElementById('user-name').textContent = sessionUser.user.displayName;
  updateUnreadBadge(sessionUser.unread);

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.getElementById('btn-logout').addEventListener('click', logout);
  document.getElementById('btn-back').addEventListener('click', () => {
    hideDetail();
    switchView(lastListView);
  });
  document.getElementById('btn-delete').addEventListener('click', deleteCurrentEmail);
  document.getElementById('compose-form').addEventListener('submit', sendMessage);

  const fileInput = document.getElementById('compose-files');
  fileInput?.addEventListener('change', onFileInputChange);

  const bodyEl = document.getElementById('compose-body');
  bodyEl?.addEventListener('paste', onComposePaste);

  await loadInbox();
});

function attachHint(count) {
  if (!count) return '';
  return `<span class="attach-hint"> 📎 ${count} fichier${count > 1 ? 's' : ''}</span>`;
}

function onFileInputChange(e) {
  addFiles([...e.target.files]);
  e.target.value = '';
}

function onComposePaste(e) {
  const items = e.clipboardData?.items;
  if (!items) return;
  const files = [];
  for (const item of items) {
    if (item.kind === 'file') {
      const f = item.getAsFile();
      if (f) files.push(f);
    }
  }
  if (files.length) {
    e.preventDefault();
    addFiles(files);
  }
}

function addFiles(files) {
  for (const f of files) {
    if (pendingFiles.length >= MAX_FILES) {
      showAlert('app-messages', `Maximum ${MAX_FILES} fichiers.`);
      break;
    }
    if (f.size > 10 * 1024 * 1024) {
      showAlert('app-messages', `${f.name} : trop volumineux (max 10 Mo).`);
      continue;
    }
    pendingFiles.push(f);
  }
  renderFilePreview();
}

function removePendingFile(index) {
  pendingFiles.splice(index, 1);
  renderFilePreview();
}

function renderFilePreview() {
  const box = document.getElementById('file-preview');
  if (!box) return;
  if (!pendingFiles.length) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = '';
  pendingFiles.forEach((f, i) => {
    const div = document.createElement('div');
    div.className = 'file-preview-item';
    const isImg = f.type.startsWith('image/');
    if (isImg) {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(f);
      img.alt = f.name;
      div.appendChild(img);
    }
    div.appendChild(document.createTextNode(f.name.slice(0, 20)));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '×';
    btn.setAttribute('aria-label', 'Retirer');
    btn.onclick = () => removePendingFile(i);
    div.appendChild(btn);
    box.appendChild(div);
  });
}

function updateUnreadBadge(count) {
  const badge = document.getElementById('unread-badge');
  if (count > 0) {
    badge.textContent = count;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

function switchView(view) {
  currentView = view;
  if (view === 'inbox' || view === 'sent') lastListView = view;
  hideDetail();
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  document.getElementById('view-inbox').classList.toggle('hidden', view !== 'inbox');
  document.getElementById('view-sent').classList.toggle('hidden', view !== 'sent');
  document.getElementById('view-compose').classList.toggle('hidden', view !== 'compose');

  if (view === 'inbox') loadInbox();
  if (view === 'sent') loadSent();
  if (view === 'compose') {
    pendingFiles = [];
    renderFilePreview();
  }
}

function hideDetail() {
  document.getElementById('view-detail').classList.add('hidden');
  document.getElementById('view-inbox').classList.remove('hidden');
  document.getElementById('view-sent').classList.add('hidden');
  document.getElementById('view-compose').classList.add('hidden');
}

function showDetail() {
  document.getElementById('view-inbox').classList.add('hidden');
  document.getElementById('view-sent').classList.add('hidden');
  document.getElementById('view-compose').classList.add('hidden');
  document.getElementById('view-detail').classList.remove('hidden');
}

function renderAttachments(emailId, attachments, container) {
  if (!attachments?.length) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }
  container.classList.remove('hidden');
  container.innerHTML = '<p><strong>Pièces jointes :</strong></p>';
  attachments.forEach((a) => {
    const link = document.createElement('a');
    link.className = 'fr-link';
    link.href = `/api/mail/attachment/${emailId}/${a.id}`;
    link.textContent = `${a.name} (${Math.round(a.size / 1024)} Ko)`;
    link.target = '_blank';
    link.rel = 'noopener';
    if (a.mime?.startsWith('image/')) {
      const img = document.createElement('img');
      img.src = link.href;
      img.alt = a.name;
      img.style.maxWidth = '200px';
      img.style.display = 'block';
      img.style.marginBottom = '0.5rem';
      container.appendChild(img);
    }
    container.appendChild(link);
    container.appendChild(document.createElement('br'));
  });
}

async function loadInbox() {
  try {
    const { emails } = await api('/api/mail/inbox');
    const list = document.getElementById('inbox-list');
    const empty = document.getElementById('inbox-empty');
    list.innerHTML = '';
    if (!emails.length) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    emails.forEach((m) => {
      const li = document.createElement('li');
      li.className = m.is_read ? '' : 'unread';
      const n = (m.attachments || []).length;
      li.innerHTML = `
        <strong>${escapeHtml(m.subject)}</strong>${attachHint(n)}
        <div class="meta">De : ${escapeHtml(m.from_name)} &lt;${escapeHtml(m.from_email)}&gt; — ${formatDate(m.created_at)}</div>
        <div class="preview">${escapeHtml(truncate(m.body))}</div>
      `;
      li.addEventListener('click', () => openEmail(m.id));
      list.appendChild(li);
    });
    updateUnreadBadge(emails.filter((e) => !e.is_read).length);
  } catch (err) {
    showAlert('app-messages', err.message);
  }
}

async function loadSent() {
  try {
    const { emails } = await api('/api/mail/sent');
    const list = document.getElementById('sent-list');
    const empty = document.getElementById('sent-empty');
    list.innerHTML = '';
    if (!emails.length) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    emails.forEach((m) => {
      const li = document.createElement('li');
      const n = (m.attachments || []).length;
      li.innerHTML = `
        <strong>${escapeHtml(m.subject)}</strong>${attachHint(n)}
        <div class="meta">À : ${escapeHtml(m.to_name)} &lt;${escapeHtml(m.to_email)}&gt; — ${formatDate(m.created_at)}</div>
        <div class="preview">${escapeHtml(truncate(m.body))}</div>
      `;
      li.addEventListener('click', () => openEmail(m.id));
      list.appendChild(li);
    });
  } catch (err) {
    showAlert('app-messages', err.message);
  }
}

async function openEmail(id) {
  try {
    const { email } = await api(`/api/mail/${id}`);
    currentEmailId = id;
    lastListView = currentView === 'sent' ? 'sent' : 'inbox';
    showDetail();
    document.getElementById('detail-subject').textContent = email.subject;
    document.getElementById('detail-meta').innerHTML = `
      <p><strong>De :</strong> ${escapeHtml(email.from_name)} &lt;${escapeHtml(email.from_email)}&gt;</p>
      <p><strong>À :</strong> ${escapeHtml(email.to_name)} &lt;${escapeHtml(email.to_email)}&gt;</p>
      <p><strong>Date :</strong> ${formatDate(email.created_at)}</p>
    `;
    document.getElementById('detail-body').textContent = email.body;
    renderAttachments(id, email.attachments, document.getElementById('detail-attachments'));
    if (lastListView === 'inbox') await loadInbox();
  } catch (err) {
    showAlert('app-messages', err.message);
  }
}

async function sendMessage(e) {
  e.preventDefault();
  clearAlert('app-messages');
  const form = e.target;
  const body = form.body.value.trim();
  if (!body && !pendingFiles.length) {
    showAlert('app-messages', 'Écrivez un message ou ajoutez une pièce jointe.');
    return;
  }
  const btn = form.querySelector('[type="submit"]');
  setLoading(btn, true);
  try {
    const fd = new FormData();
    fd.append('to', form.to.value);
    fd.append('subject', form.subject.value);
    fd.append('body', body);
    pendingFiles.forEach((f) => fd.append('files', f, f.name));

    await apiForm('/api/mail/send', fd);
    form.reset();
    pendingFiles = [];
    renderFilePreview();
    showAlert('app-messages', 'Message envoyé avec succès.', 'success');
    switchView('sent');
    await loadSent();
  } catch (err) {
    showAlert('app-messages', err.message);
  } finally {
    setLoading(btn, false);
  }
}

async function deleteCurrentEmail() {
  if (!currentEmailId || !confirm('Supprimer ce message ?')) return;
  try {
    await api(`/api/mail/${currentEmailId}`, { method: 'DELETE' });
    currentEmailId = null;
    hideDetail();
    switchView('inbox');
    await loadInbox();
  } catch (err) {
    showAlert('app-messages', err.message);
  }
}

async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST', body: '{}' });
  } catch {
    /* ignore */
  }
  window.location.href = '/login.html';
}
