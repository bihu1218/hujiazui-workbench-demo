'use strict';

const {randomUUID} = require('node:crypto');
const Work = require('../../public-demo/work-core.js');
const {fault} = require('./imports.cjs');

const plain = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const textControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const dateTime = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

const fresh = () => ({leads: [], campaigns: []});

function text(value, label, max, {min = 1, multiline = false} = {}) {
  if (min === 0 && value == null) return '';
  const trimmed = typeof value === 'string' ? value.trim() : null;
  if (trimmed === null || trimmed.length < min || trimmed.length > max || textControls.test(trimmed)
    || (!multiline && /[\r\n\t]/.test(trimmed))) {
    throw fault('请核对' + label + '。');
  }
  return trimmed;
}

function quantity(value, optional = false) {
  if (optional && (value == null || (typeof value === 'string' && !value.trim()))) return null;
  const digits = typeof value === 'string' ? value.trim() : value;
  const number = typeof digits === 'string' && /^\d+$/.test(digits) ? Number(digits) : digits;
  if (!Number.isSafeInteger(number) || number < 1 || number > 200000) {
    throw fault('订货数量须为 1 至 200000 的整数。');
  }
  return number;
}

function scheduledTime(value) {
  const match = typeof value === 'string' ? dateTime.exec(value) : null;
  const day = match && new Date(match[1] + 'T00:00:00Z');
  const timestamp = match && Date.parse(value);
  if (!match || !Number.isFinite(timestamp) || !Number.isFinite(day.valueOf())
    || day.toISOString().slice(0, 10) !== match[1]) {
    throw fault('请选择有效的计划发布时间。');
  }
  return new Date(timestamp).toISOString();
}

function normalizeInquiry(input) {
  if (!plain(input)) throw fault('询盘表单无效。');
  const source = text(input.source ?? 'organic', '询盘来源', 40);
  const campaignId = text(input.campaignId, '文章编号', 100, {min: 0}) || null;
  const idempotencyKey = text(input.idempotencyKey, '提交编号', 128, {min: 8});
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(source) || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
    throw fault('询盘来源或提交编号无效。');
  }
  const lead = {
    company: text(input.company, '单位名称', 80),
    name: text(input.name, '联系人', 40),
    contact: text(input.contact, '联系方式', 60, {min: 6}),
    quantity: quantity(input.quantity, true),
    note: text(input.note, '采购备注', 400, {min: 0, multiline: true}),
    source,
    campaignId
  };
  return {idempotencyKey, lead};
}

function addInquiry(growth, lead) {
  if (lead.campaignId && !growth.campaigns.some(item => item.id === lead.campaignId && item.status === 'published')) {
    throw fault('该篇文章的询盘入口不可用。');
  }
  const id = 'XS-' + randomUUID();
  growth.leads.unshift({id, ...lead, createdAt: new Date().toISOString(), status: 'new'});
  return {id};
}

function findById(rows, id, message) {
  const item = rows.find(row => row.id === id);
  if (!item) throw fault(message, 404);
  return item;
}

function convertLead(state, lead, data) {
  if (lead.status === 'converted') return false;
  if (!plain(data) || !['string', 'number'].includes(typeof data.unitPrice)) throw fault('请核对订单单价。');
  const orderQuantity = quantity(data.quantity);
  const {work} = state;
  const customers = work.customers.filter(customer => customer.name === lead.company);
  if (customers.length > 1) throw fault('有多个同名客户，请先核对客户档案。', 409);
  const customer = customers[0] ?? Work.create(work, 'customers', {name: lead.company, channel: '其他'});
  const order = Work.create(work, 'orderList', {
    customer: customer.id, date: data.date, item: data.item, quantity: orderQuantity, price: data.unitPrice
  });
  Object.assign(lead, {status: 'converted', customerId: customer.id, orderId: order.id});
  return true;
}

const releaseDomains = Object.freeze({
  douyin: ['douyin.com', 'iesdouyin.com'],
  kuaishou: ['kuaishou.com', 'gifshow.com'],
  'wechat-video': ['weixin.qq.com'],
  xiaohongshu: ['xiaohongshu.com', 'xhslink.com'],
  'wechat-official': ['mp.weixin.qq.com']
});

function channelRelease(state, campaign, kind, data) {
  if (campaign.status !== 'published') throw fault('网站内容发布后，才能登记对应的平台发稿。', 409);
  const channel = data?.channel;
  if (typeof channel !== 'string' || !Object.hasOwn(releaseDomains, channel)) throw fault('请选择有效的发布平台。');
  if (channel === 'wechat-official' && campaign.wechatJob &&
    !['cancelled', 'failed', 'published'].includes(campaign.wechatJob.status)) {
    throw fault('公众号正在排期或核对平台结果，请在排期中查看。', 409);
  }
  const distribution = campaign.distribution ??= {};
  const saved = distribution[channel];
  if (kind === 'save-channel-draft') {
    const body = text(data.body, '平台文案', 8000, {multiline: true});
    if (saved?.body === body) return false;
    if (saved?.url) throw fault('该平台已登记发布。新一轮发稿请新建推广内容。', 409);
    distribution[channel] = {body, savedAt: new Date().toISOString()};
    return true;
  }
  if (!saved) throw fault('请先保存该平台的发稿文案。', 409);
  const value = text(data.url, '作品分享链接', 2048);
  let url;
  try {
    url = new URL(value);
  } catch {
    throw fault('请粘贴平台作品的完整 HTTPS 分享链接。');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname === '/'
    || !releaseDomains[channel].some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))) {
    throw fault('请填写当前平台的 HTTPS 作品分享链接。');
  }
  if (saved.url === url.href) return false;
  Object.assign(saved, {url: url.href, recordedAt: new Date().toISOString(), recordedBy: state.user.username});
  return true;
}

function applyCommand(state, {verb, kind, id, data}) {
  const {growth} = state;
  if (verb === 'create' && kind === 'campaigns' && plain(data)) {
    growth.campaigns.unshift({
      id: 'GEO-' + randomUUID(),
      title: text(data.title, '文章标题', 120),
      summary: text(data.summary, '文章摘要', 300, {multiline: true}),
      body: text(data.body, '文章正文', 8000, {multiline: true}),
      scheduledAt: scheduledTime(data.scheduledAt),
      createdAt: new Date().toISOString(),
      status: 'draft'
    });
    return true;
  }
  if (verb === 'action' && (kind === 'approve-campaign' || kind === 'cancel-campaign')) {
    const campaign = findById(growth.campaigns, id, '未找到这篇文章。');
    if (kind === 'approve-campaign') {
      if (campaign.status === 'cancelled') throw fault('这篇文章已取消，请重新创建排程。', 409);
      if (campaign.status !== 'draft') return false;
      campaign.status = 'scheduled';
    } else {
      if (campaign.status === 'published') throw fault('这篇文章已经发布。', 409);
      if (campaign.status === 'cancelled') return false;
      campaign.status = 'cancelled';
    }
    return true;
  }
  if (verb === 'action' && (kind === 'save-channel-draft' || kind === 'record-channel-release')) {
    const campaign = findById(growth.campaigns, id, '未找到这篇文章。');
    return channelRelease(state, campaign, kind, data);
  }
  if (verb === 'action' && (kind === 'mark-contacted' || kind === 'convert-lead')) {
    const lead = findById(growth.leads, id, '未找到这条询盘。');
    if (kind === 'convert-lead') return convertLead(state, lead, data);
    if (lead.status !== 'new') return false;
    lead.status = 'contacted';
    return true;
  }
  throw fault('这个栏目没有该操作。');
}

function publishDue(growth, now = new Date()) {
  const publishedAt = now.toISOString();
  let published = 0;
  for (const campaign of growth.campaigns) {
    if (campaign.status === 'scheduled' && Date.parse(campaign.scheduledAt) <= now.getTime()) {
      Object.assign(campaign, {status: 'published', publishedAt});
      published++;
    }
  }
  return published;
}

function publicContent(growth) {
  return growth.campaigns.filter(item => item.status === 'published')
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .map(({id, title, summary, body, publishedAt}) => ({id, title, summary, body, publishedAt}));
}

module.exports = {fresh, normalizeInquiry, addInquiry, applyCommand, publishDue, publicContent};
