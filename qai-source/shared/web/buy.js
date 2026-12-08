'use strict';

const form = document.querySelector('#inquiry-form');
const fields = document.querySelector('#inquiry-fields');
const result = document.querySelector('#inquiry-result');
const submitButton = form.querySelector('button[type="submit"]');
const params = new URLSearchParams(window.location.search);
const allowedSources = new Set([
  'organic', 'douyin', 'kuaishou', 'wechat-video', 'xiaohongshu', 'wechat-official', 'other'
]);
const requestedSource = params.get('source');
const source = allowedSources.has(requestedSource) ? requestedSource : 'organic';
const explicitCampaign = params.get('campaign') || params.get('campaignId') || '';
const campaignId = explicitCampaign || form.dataset.articleId || '';
let attempt;
let submitting = false;

for (const link of document.querySelectorAll('a[data-keep-source]')) {
  const target = new URL(link.href);
  if (source !== 'organic') target.searchParams.set('source', source);
  const linkedCampaign = target.pathname === '/buy' ? campaignId : explicitCampaign;
  if (linkedCampaign) target.searchParams.set('campaign', linkedCampaign);
  link.href = target.pathname + target.search + target.hash;
}

function showResult(state, message) {
  result.dataset.state = state;
  result.textContent = message;
  if (message) result.focus();
}

function idempotencyKey() {
  const random = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(random, value => value.toString(16).padStart(2, '0')).join('');
}

for (const name of ['company', 'name', 'contact']) {
  const field = form.elements.namedItem(name);
  field.addEventListener('input', () => field.setCustomValidity(''));
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting) return;

  const values = new FormData(form);
  const payload = {
    company: values.get('company').trim(),
    name: values.get('name').trim(),
    contact: values.get('contact').trim(),
    note: values.get('note').trim(),
    consent: values.has('consent'),
    source
  };
  for (const [name, message, min] of [
    ['company', '请填写采购单位。', 1],
    ['name', '请填写联系人。', 1],
    ['contact', '请填写至少 6 个字符的手机号或微信号。', 6]
  ]) {
    if (payload[name].length < min) {
      const field = form.elements.namedItem(name);
      field.setCustomValidity(message);
      field.reportValidity();
      return;
    }
  }
  if (!payload.consent) {
    form.elements.namedItem('consent').reportValidity();
    return;
  }
  const quantity = values.get('quantity');
  if (quantity) payload.quantity = Number(quantity);
  if (campaignId) payload.campaignId = campaignId;
  const payloadSignature = JSON.stringify(payload);
  if (!attempt || attempt.signature !== payloadSignature) {
    attempt = {signature: payloadSignature, key: idempotencyKey()};
  }
  payload.idempotencyKey = attempt.key;

  submitting = true;
  fields.disabled = true;
  result.textContent = '';
  submitButton.textContent = '正在提交…';
  try {
    const response = await fetch(form.getAttribute('action'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    });
    const receipt = await response.json().catch(() => null);
    if (response.ok && typeof receipt?.id === 'string' && receipt.id) {
      form.reset();
      attempt = undefined;
      showResult('success', '询价已登记。登记编号 ' + receipt.id + '。');
    } else if (response.status === 429) {
      showResult('error', '提交较频繁。填写内容已保留，请稍后再试。');
    } else if (response.status === 400 || response.status === 404 || response.status === 422) {
      showResult('error', '请核对填写内容。若入口来自旧链接，请从采购首页重新打开。');
    } else {
      showResult('error', '暂未确认询价是否登记。填写内容已保留，请稍后重试。');
    }
  } catch {
    showResult('error', '连接中断。填写内容已保留，请恢复网络后重试。');
  } finally {
    fields.disabled = false;
    submitting = false;
    submitButton.textContent = '提交询价';
  }
});

fields.disabled = false;
