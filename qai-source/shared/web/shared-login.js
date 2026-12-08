'use strict';
const form = document.getElementById('login-form');
const feedback = document.getElementById('login-feedback');
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  feedback.hidden = true;
  button.disabled = true;
  try {
    const response = await fetch('/api/session/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw Error(error.message || error.error || (response.status === 401 ? '账号或密码不正确。' : '暂时无法登录，请稍后重试。'));
    }
    location.replace(location.hash === '#patrol' ? '/workbench#patrol' : '/workbench');
  } catch (error) {
    feedback.textContent = error.message;
    feedback.hidden = false;
    button.disabled = false;
  }
});