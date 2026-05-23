document.addEventListener('DOMContentLoaded', () => {
  if (document.body.dataset.page === 'login') initLogin();
});

async function initLogin() {
  const session = await checkAuth(false);
  if (session) {
    window.location.href = '/messagerie.html';
    return;
  }

  const form = document.getElementById('login-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert('form-messages');
    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: form.email.value,
          password: form.password.value,
        }),
      });
      csrfToken = data.csrfToken;
      window.location.href = '/messagerie.html';
    } catch (err) {
      showAlert('form-messages', err.message);
    } finally {
      setLoading(btn, false);
    }
  });
}
