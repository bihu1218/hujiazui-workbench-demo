(() => {
'use strict';

const shared = window.HJZShared;
if (!shared) return;

const previousStatus = pages.status;
const leadStatuses = {new:'待联系', contacted:'已联系', converted:'已转订单'};
const campaignStatuses = {draft:'待审核', scheduled:'已排期', published:'网站已发布', cancelled:'已取消'};
const sources = {
  organic:'网站直接访问',
  'wechat-video':'微信视频号',
  'wechat-official':'微信公众号',
  douyin:'抖音',
  kuaishou:'快手',
  xiaohongshu:'小红书',
  other:'其他渠道'
};
const channels = {
  kuaishou: {entry:'https://cp.kuaishou.com/', hint:'填写短视频标题、简介或口播，成片到快手创作平台上传。'},
  douyin: {entry:'https://creator.douyin.com/', hint:'填写视频标题、简介或口播，成片到抖音创作者中心上传。'},
  'wechat-video': {entry:'https://channels.weixin.qq.com/login', hint:'填写视频号简介或口播，成片到视频号助手上传。'},
  xiaohongshu: {entry:'https://creator.xiaohongshu.com/', hint:'填写笔记标题和正文，图片或视频到小红书创作服务平台上传。'},
  'wechat-official': {entry:'https://mp.weixin.qq.com/', hint:'填写公众号标题和正文，到公众号后台排版和发布。'}
};
const wechatStates = {
  queued:'已排期', drafting:'正在上传稿件', draft_ready:'等待提交', submitting:'正在提交',
  submitted:'微信审核中', published:'微信已发表', failed:'未发表',
  needs_review:'待核对微信后台', cancelled:'排期已取消'
};
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[character]);
const time = value => value && Number.isFinite(Date.parse(value)) ? timeFormat.format(new Date(value)) : '—';
const localDay = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const sourceName = value => Object.hasOwn(sources, value) ? sources[value] : value || sources.organic;
const attr = (action, id) => ' data-growth="' + action + '"' + (id ? ' data-grow-id="' + esc(id) + '"' : '');
const growthWriteActions=new Set(['approve-campaign','cancel-campaign','cancel-wechat','convert-lead','create-campaign',
  'edit-channel-draft','mark-contacted','record-channel-release','schedule-wechat']);
function canUseGrowthButton(action){
  if(growthWriteActions.has(action)&&!canEditFeature('growth'))return false;
  return action!=='convert-lead'||(canEditFeature('orders')&&canEditFeature('clients'));
}
const button = (action, label, id, primary = false) => !canUseGrowthButton(action)?'':'<button class="btn' + (primary ? ' primary' : '') +
  '" type="button"' + attr(action, id) + '>' + label + '</button>';
const badge = (status, names, style) => pill(esc(Object.hasOwn(names, status) ? names[status] : '待确认'), style);
const external = (path, label) => '<a class="btn" href="' + esc(path) +
  '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
const publicUrl = path => new URL(path, shared.snapshot.publicOrigin || location.origin);
const articlePath = id => '/articles/' + encodeURIComponent(id);
let section = 'leads';
let modalContext;

function buyPath(source, id) {
  const params = new URLSearchParams({source});
  if (id) params.set('campaign', id);
  return '/buy?' + params;
}

function leadCard(lead, campaignName) {
  const details = [
    ['联系人', lead.name], ['联系方式', lead.contact],
    ['意向数量', lead.quantity == null ? '待确认' : num(lead.quantity)],
    ['来源', sourceName(lead.source)], ['推广内容', campaignName], ['提交时间（北京时间）', time(lead.createdAt)]
  ].filter(([, value]) => value !== '' && value != null);
  const leadActions = [];
  if (lead.status === 'new') leadActions.push(button('mark-contacted', '标记已联系', lead.id));
  if (lead.status === 'new' || lead.status === 'contacted') {
    leadActions.push(button('convert-lead', '转为订单', lead.id, true));
  }
  if (lead.customerId && canAccessRoute('clients')) {
    leadActions.push('<a class="btn" href="#clients"' + attr('open-customer', lead.customerId) + '>查看客户档案</a>');
  }
  if (lead.orderId && canAccessRoute('orders')) {
    leadActions.push('<a class="btn" href="#orders"' + attr('open-order', lead.orderId) + '>查看订单交付</a>');
  }
  return '<article class="growth-card"><header><h3>' + esc(lead.company || lead.name || '采购询价') + '</h3>' +
    badge(lead.status, leadStatuses, lead.status === 'new' ? 'tryout' : 'ready') + '</header>' +
    fields(details.map(([label, value]) => [label, esc(value)])) +
    (lead.note ? '<p class="growth-note">' + esc(lead.note) + '</p>' : '') +
    (leadActions.length ? actions(...leadActions) : '') + '</article>';
}

function campaignCard(campaign) {
  const controls = [button('view-campaign', '查看文案', campaign.id)];
  if (campaign.status === 'draft') controls.push(button('approve-campaign', '审核通过', campaign.id, true));
  if (campaign.status === 'draft' || campaign.status === 'scheduled') {
    controls.push(button('cancel-campaign', campaign.status === 'draft' ? '取消草稿' : '取消排期', campaign.id));
  }
  if (campaign.status === 'published') {
    controls.push(button('wechat-status', '公众号定时发布', campaign.id));
    controls.push(external(publicUrl(articlePath(campaign.id)), '打开网站文章'),
      button('share', '获取渠道询价链接', campaign.id), button('open-distribution', '五平台发稿', campaign.id, true));
  }
  return '<article class="growth-card"><header><h3>' + esc(campaign.title) + '</h3>' +
    badge(campaign.status, campaignStatuses, campaign.status === 'published' ? 'ready' : campaign.status === 'draft' ? 'tryout' : 'later') +
    '</header><p class="growth-note">' + esc(campaign.summary) + '</p><p class="growth-time">' +
    (campaign.status === 'published' ? '网站发布时间 ' + time(campaign.publishedAt || campaign.scheduledAt) :
      '计划网站发布时间 ' + time(campaign.scheduledAt)) + '（北京时间）</p>' +
    (campaign.status === 'published' ? '<p class="growth-time">五个平台已登记 ' +
      Object.values(campaign.distribution || {}).filter(variant => variant.url).length + ' 个</p>' : '') +
    actions(...controls) + '</article>';
}

function tabs(leads, campaigns) {
  const count = leads.filter(lead => lead.status === 'new').length;
  const drafts = campaigns.filter(campaign => campaign.status === 'draft').length;
  return '<div class="growth-tabs" role="group" aria-label="销售与推广功能">' +
    [['leads','采购询价',count,'待联系'],['campaigns','推广内容',drafts,'待审核']].map(([key, name, pending, label]) =>
      '<button type="button" aria-pressed="' + String(section === key) + '"' + attr('tab', key) +
      '><strong>' + name + '</strong>' + (pending ? '<span>' + pending + ' ' + label + '</span>' : '') + '</button>'
    ).join('') + '</div>';
}

function leadList(leads, campaigns) {
  const campaignTitles = new Map(campaigns.map(campaign => [campaign.id, campaign.title]));
  return '<section class="panel growth-panel" aria-labelledby="growth-list-title"><div class="growth-panel-top">' +
    '<h2 id="growth-list-title">采购询价 <span>' + num(leads.length) + ' 条</span></h2>' +
    button('share', '获取询价链接', undefined, true) + '</div>' +
    (leads.length ? '<div class="growth-list">' + leads.map(lead => leadCard(lead, campaignTitles.get(lead.campaignId))).join('') + '</div>' :
      empty('暂无采购询价。采购方填写网站询价后，联系方式和采购需求会出现在这里。')) + '</section>';
}

function campaignList(campaigns) {
  return '<section class="panel growth-panel" aria-labelledby="growth-list-title"><div class="growth-panel-top">' +
    '<h2 id="growth-list-title">推广内容 <span>' + num(campaigns.length) + ' 篇</span></h2>' +
    button('create-campaign', '新建推广文案', undefined, true) + '</div>' +
    (campaigns.length ? '<div class="growth-list">' + campaigns.map(campaignCard).join('') + '</div>' :
      empty('暂无推广文案。保存草稿并审核后，工作台会按排期发布到采购网站。')) + '</section>';
}

labels.growth = '销售与推广';
pages.growth = () => {
  const growth = shared.snapshot.growth;
  const title = heading('销售与推广', '查看采购询价、跟进订单和安排网站推广内容。');
  if (!growth) return title + panel('销售与推广数据', empty('暂时无法读取。请点顶部“刷新”，重新加载工作台。'));
  const {leads, campaigns} = growth;
  return '<div class="growth-area">' + title + tabs(leads, campaigns) +
    (section === 'leads' ? leadList(leads, campaigns) : campaignList(campaigns)) + '</div>';
};

pages.status = () => {
  const shortcut = '<a class="growth-directory-link" href="#growth">' + workspaceIcon('growth') +
    '<span><strong>销售与推广</strong><small>采购询价、订单跟进与网站推广排期</small></span>' +
    '<span class="growth-directory-arrow" aria-hidden="true">›</span></a>';
  return previousStatus().replace('<section class="panel">', shortcut + '<section class="panel">');
};

function openForm(title, content, label, command, readData, message) {
  modalContext = {...command, readData, message, revision:shared.snapshot.revision};
  modal(title, '<form id="growth-form" class="form growth-form">' + content +
    '<p class="growth-feedback" role="alert" hidden></p>' +
    '<div class="actions"><button class="btn primary" type="submit">' + label + '</button></div></form>');
}

function openConvert(lead) {
  if (!lead) return;
  openForm('确认转订单', '<p class="growth-modal-hint">请先与 ' + esc(lead.company || lead.name) +
    ' 确认订单信息。提交会关联客户并在订单交付生成订单。</p>' +
    '<div class="growth-form-grid">' +
    '<label>订单日期<input type="date" name="date" value="' + localDay() + '" required></label>' +
    '<div><label for="growth-order-item">商品</label><select id="growth-order-item" name="item" required><option value="">请选择</option><option value="鲜蛋">鲜蛋（枚）</option><option value="土鸡">土鸡（只）</option></select></div>' +
    '<label>订单数量<input type="number" name="quantity" min="1" max="200000" step="1" value="' + esc(lead.quantity) + '" required></label>' +
    '<label>单价（元）<input type="number" name="unitPrice" min="0.01" step="0.01" inputmode="decimal" required></label></div>',
  '确认创建订单', {verb:'action', kind:'convert-lead', id:lead.id},
  values => ({...values, quantity:Number(values.quantity), unitPrice:Number(values.unitPrice)}), '已创建订单。');
}

function openCreate() {
  openForm('新建推广文案', '<label>标题<input name="title" maxlength="120" required></label>' +
    '<label>摘要<textarea name="summary" rows="2" maxlength="300" required></textarea></label>' +
    '<label>正文<textarea name="body" rows="6" maxlength="8000" required></textarea></label>' +
    '<label>计划网站发布时间（北京时间）<input type="datetime-local" name="scheduledAt" required></label>',
  '保存待审核草稿', {verb:'create', kind:'campaigns'},
  values => ({...values, scheduledAt:new Date(values.scheduledAt + '+08:00').toISOString()}), '推广文案已保存，等待审核。');
}

function campaignPreview(campaign) {
  return '<div class="growth-preview"><h3>' + esc(campaign.title) + '</h3>' +
    '<p class="growth-note">' + esc(campaign.summary) + '</p><p class="growth-preview-body">' + esc(campaign.body) + '</p>' +
    '<p class="growth-time">计划网站发布时间 ' + time(campaign.scheduledAt) + '（北京时间）</p></div>';
}

function openCampaignAction(action, campaign) {
  if (!campaign) return;
  if (action === 'view-campaign') {
    modal('查看推广文案', campaignPreview(campaign));
    return;
  }
  if (action === 'approve-campaign') {
    const publishNow = Date.parse(campaign.scheduledAt) <= Date.now();
    const label = publishNow ? '确认审核并发布' : '确认审核并排期';
    openForm('审核推广文案', campaignPreview(campaign) + '<p class="growth-modal-hint">' +
      (publishNow ? '排期已到，审核通过后将在采购网站发布。' : '审核通过后，将于设定时间在采购网站发布。') +
      '</p>', label, {verb:'action', kind:action, id:campaign.id}, null, '推广文案审核已通过。');
    return;
  }
  const label = campaign.status === 'scheduled' ? '取消排期' : '取消草稿';
  openForm(label, '<p class="growth-modal-hint">确认取消《' + esc(campaign.title) + '》？</p>',
    '确认' + label, {verb:'action', kind:action, id:campaign.id}, null, '推广文案已取消。');
}

function openShare(campaign) {
  const id = campaign?.id;
  const initialSource = id ? 'wechat-video' : 'organic';
  const url = publicUrl(buyPath(initialSource, id));
  modal(id ? '渠道询价链接' : '采购询价链接',
    '<div class="growth-share"><p class="growth-modal-hint">把链接分享给采购方。通过此链接提交的询价会记录所选来源。</p>' +
    (shared.snapshot.publicOrigin ? '' : '<p class="growth-modal-hint">此链接使用工作台地址。分享前请确认采购方能访问该地址。</p>') +
    '<label for="growth-source">渠道来源</label><select id="growth-source"' + (id ? ' data-campaign="' + esc(id) + '"' : '') + '>' +
    Object.entries(sources).map(([key, name]) => '<option value="' + key + '"' +
      (initialSource === key ? ' selected' : '') + '>' + name + '</option>').join('') +
    '</select><label for="growth-share-url">询价链接</label><input id="growth-share-url" type="url" readonly value="' +
    esc(url) + '">' +
    '<p class="growth-feedback" role="status" hidden></p>' +
    actions(button('copy-link', '复制链接', undefined, true),
      '<a id="growth-share-preview" class="btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">打开询价页</a>') + '</div>');
}

function platformStatus(record) {
  if (record?.url) return '已登记作品链接';
  return record ? '待人工发布' : '待备稿';
}

function openDistribution(campaign, channel = 'kuaishou') {
  if (campaign?.status !== 'published' || !Object.hasOwn(channels, channel)) return;
  const {entry, hint} = channels[channel];
  const record = campaign.distribution?.[channel];
  const auto = channel === 'wechat-official' && campaign.wechatJob &&
    !['cancelled','failed','published'].includes(campaign.wechatJob.status);
  if (auto) {
    openWechatStatus(campaign);
    return;
  }
  modal('五平台发稿', '<div class="growth-share"><h3>' + esc(campaign.title) + '</h3>' +
    '<label for="growth-channel">发布平台</label><select id="growth-channel" data-campaign="' + esc(campaign.id) + '">' +
    Object.keys(channels).map(key => '<option value="' + key + '"' + (key === channel ? ' selected' : '') +
      '>' + sourceName(key) + ' · ' + platformStatus(campaign.distribution?.[key]) + '</option>').join('') +
    '</select><p class="growth-modal-hint">' + hint + '</p>' +
    (record?.url ? '<p class="growth-time">登记于 ' + time(record.recordedAt) + '（北京时间）</p>' : '') +
    (record ? '<label for="growth-platform-copy">发稿文案</label><textarea id="growth-platform-copy" readonly rows="4">' +
      esc(record.body) + '</textarea><p class="growth-feedback" role="status" hidden></p>' : '') +
    actions(record?.url ? external(record.url, '查看已登记作品') :
      button('edit-channel-draft', record ? '修改文案' : '准备发稿文案', campaign.id, !record),
      ...(record ? [button('copy-platform', '复制发稿文案'), external(entry, '打开官方创作台'),
        button('record-channel-release', record.url ? '更正作品链接' : '登记作品链接', campaign.id)] : [])) +
    (record && shared.snapshot.publicOrigin && !shared.snapshot.demo ?
      '<p class="growth-time">可通过渠道询价链接追踪来自这个平台的询价。请按平台允许的方式分享。</p>' : '') +
    (record && !shared.snapshot.publicOrigin ?
      '<p class="growth-time">公网采购地址待配置。</p>' : '') + '</div>');
}

const wechatErrorDetails = {
  PUBLIC_ENTRY_UNAVAILABLE:'公开采购页暂时访问不了。修复后可重新排期。',
  PUBLIC_ORIGIN_CHANGED:'采购地址已变更。核对新地址后重新排期。',
  REQUEST_INTERRUPTED:'微信是否收到这次请求还不明确。请先查公众号后台。',
  PUBLISH_STATUS_TIMEOUT:'微信未返回最终状态。请先查公众号后台。',
  40164:'当前出口 IP 未加入公众号接口白名单。',
  48001:'该公众号还没有所需的发布接口权限。'
};

function openWechatStatus(campaign) {
  if (campaign?.status !== 'published') return;
  const record = campaign.distribution?.['wechat-official'];
  const job = campaign.wechatJob;
  const controls = [];
  if (job?.status === 'queued') controls.push(button('cancel-wechat', '取消公众号排期', campaign.id));
  if (shared.snapshot.wechatAuto && record?.body && !record.url &&
    (!job || ['failed','cancelled'].includes(job.status))) {
    controls.push(button('schedule-wechat', '选择发布时间', campaign.id, true));
  }
  if (!record?.body) controls.push(button('open-wechat-draft', '准备公众号稿件', campaign.id));
  if (record?.url) controls.push(external(record.url, '查看微信公众号文章'));
  modal('公众号定时发布', '<div class="growth-share"><h3>' + esc(campaign.title) + '</h3>' +
    (job ? '<p>' + esc(wechatStates[job.status] || '待核对') + ' · ' + time(job.scheduledAt) + '（北京时间）</p>' : '') +
    (job?.code ? '<p class="growth-time">' + esc(wechatErrorDetails[job.code] || ('微信返回代码 ' + job.code)) + '</p>' : '') +
    (!shared.snapshot.wechatAuto ? '<p class="growth-modal-hint">当前工作台尚未启用公众号发布接口。需要公众号权限和正式采购地址。</p>' : '') +
    (controls.length ? actions(...controls) : '') + '</div>');
}

function openWechatForm(action, campaign) {
  if (campaign?.status !== 'published') return;
  const cancelling = action === 'cancel-wechat';
  const title = cancelling ? '取消公众号排期' : '安排公众号定时发表';
  const html = cancelling ? '<p>是否取消《' + esc(campaign.title) + '》的公众号排期？</p>' :
    '<p class="growth-modal-hint">到点向公众号提交此稿，微信确认发表后，作品链接会回到工作台。</p>' +
    '<label>公众号发布时间（北京时间）<input type="datetime-local" name="scheduledAt" required></label>';
  openForm(title, html, cancelling ? '确认取消' : '确认排期', {verb:'action', kind:action, id:campaign.id,
    next:snapshot => openWechatStatus(snapshot.growth.campaigns.find(item => item.id === campaign.id))
  }, cancelling ? null : values => ({scheduledAt:new Date(values.scheduledAt + '+08:00').toISOString()}),
  cancelling ? '公众号排期已取消。' : '已安排公众号定时发表。');
}

function openPlatformForm(action, campaign, channel) {
  if (campaign?.status !== 'published' || !Object.hasOwn(channels, channel)) return;
  const record = campaign.distribution?.[channel];
  const edit = action === 'edit-channel-draft';
  const kind = edit ? 'save-channel-draft' : 'record-channel-release';
  if ((edit && record?.url) || (!edit && !record)) return;
  const body = edit ?
    '<p class="growth-modal-hint">' + channels[channel].hint + '</p>' +
    '<label>发稿文案<textarea name="body" rows="7" maxlength="8000" required>' +
    esc(record?.body ?? [campaign.title, campaign.summary].join('\n\n')) + '</textarea></label>' :
    '<p class="growth-modal-hint">在平台发布后，粘贴这条作品的分享链接。</p>' +
    '<label>作品分享链接<input type="url" name="url" maxlength="2048" placeholder="https://" value="' +
    esc(record.url || '') + '" required></label>';
  openForm(sourceName(channel) + (edit ? '发稿文案' : '作品链接'), body, edit ? '保存发稿文案' : '保存作品链接',
    {verb:'action', kind, id:campaign.id, next:snapshot => {
      openDistribution(snapshot.growth.campaigns.find(item => item.id === campaign.id), channel);
    }}, values => ({...values, channel}), edit ? '已保存发稿文案。' : '已登记作品链接。');
}

async function copyField(id, copied, fallback) {
  const field = byId(id);
  if (!field) return;
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(field.value);
    else {
      field.select();
      if (!document.execCommand('copy')) throw Error('copy unavailable');
    }
    say(copied);
  } catch {
    field.focus();
    field.select();
    const feedback = field.closest('.growth-share').querySelector('.growth-feedback');
    feedback.textContent = fallback;
    feedback.hidden = false;
  }
}

function openWorkRecord(route, id) {
  window.addEventListener('hashchange', () => {
    if (current !== route) return;
    if (route === 'orders') document.querySelector('[data-work="clear-customer"]')?.click();
    const action = route === 'orders' ? 'select-order:' + id : 'view:customers:' + id;
    const match = [...document.querySelectorAll('[data-work]')].find(node => node.dataset.work === action);
    if (!match) {
      say('未找到关联记录，请在当前栏目按编号核对。');
      return;
    }
    match.click();
    const detailsPanel = route === 'orders' ? byId('main').querySelector('.panel:last-child h2') : null;
    detailsPanel?.scrollIntoView({block:'center'});
  }, {once:true});
}

document.addEventListener('click', async event => {
  const control = event.target.closest('[data-growth]');
  if (!control || control.disabled) return;
  const action = control.dataset.growth;
  const id = control.dataset.growId;
  const {leads = [], campaigns = []} = shared.snapshot.growth || {};
  const lead = id ? leads.find(row => row.id === id) : null;
  const campaign = id ? campaigns.find(row => row.id === id) : null;
  try {
    if (action === 'tab') {
      section = id;
      render(false);
      document.querySelector('.growth-tabs [aria-pressed="true"]')?.focus();
    }
    if (action === 'create-campaign') openCreate();
    if (action === 'share' && (!id || campaign?.status === 'published')) openShare(campaign);
    if (action === 'copy-link') await copyField('growth-share-url', '询价链接已复制。', '请长按链接框复制。');
    if (action === 'copy-platform') await copyField('growth-platform-copy', '平台文案已复制。', '请长按文案框复制。');
    if (action === 'open-distribution') openDistribution(campaign);
    if (action === 'wechat-status') openWechatStatus(campaign);
    if (action === 'open-wechat-draft') openDistribution(campaign, 'wechat-official');
    if (action === 'schedule-wechat' || action === 'cancel-wechat') openWechatForm(action, campaign);
    if (action === 'edit-channel-draft' || action === 'record-channel-release') {
      openPlatformForm(action, campaign, byId('growth-channel')?.value);
    }
    if (action === 'view-campaign' || action === 'approve-campaign' || action === 'cancel-campaign') openCampaignAction(action, campaign);
    if (action === 'convert-lead') openConvert(lead);
    if (action === 'open-customer') openWorkRecord('clients', id);
    if (action === 'open-order') openWorkRecord('orders', id);
    if (action === 'mark-contacted' && lead?.status === 'new') {
      control.disabled = true;
      await shared.send({space:'growth', verb:'action', kind:action, id});
      say('询价已更新为已联系。');
    }
  } catch (error) {
    say(error.message);
  } finally {
    control.disabled = false;
  }
});

document.addEventListener('change', event => {
  if (event.target.id === 'growth-channel') {
    const campaign = shared.snapshot.growth.campaigns.find(item => item.id === event.target.dataset.campaign);
    openDistribution(campaign, event.target.value);
    byId('growth-channel')?.focus();
    return;
  }
  if (event.target.id !== 'growth-source') return;
  const select = event.target;
  const url = publicUrl(buyPath(select.value, select.dataset.campaign));
  byId('growth-share-url').value = url;
  byId('growth-share-preview').href = url;
});

document.addEventListener('submit', async event => {
  if (event.target.id !== 'growth-form' || !modalContext) return;
  event.preventDefault();
  const form = event.target;
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  const {verb, kind, id, revision, readData, message, next} = modalContext;
  const feedback = form.querySelector('.growth-feedback');
  feedback.hidden = true;
  submit.disabled = true;
  try {
    const data = readData && readData(Object.fromEntries(new FormData(form)));
    await shared.send({space:'growth', verb, kind, id, ...(data && {data})}, revision);
    if (form.isConnected) byId('detail').close();
    if (current === 'growth' && !byId('detail').open) render(false);
    if (next) next(shared.snapshot);
    say(message);
  } catch (error) {
    feedback.textContent = error.message;
    feedback.hidden = false;
  } finally {
    submit.disabled = false;
  }
});

render(false);
})();
