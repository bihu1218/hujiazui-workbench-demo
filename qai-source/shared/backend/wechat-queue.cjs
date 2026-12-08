'use strict';

const {randomUUID} = require('node:crypto');
const {fault} = require('./imports.cjs');

const channel = 'wechat-official';
const leaseMs = 60000;

function scheduleWechat(campaigns, input, {origin, account}, actor, now = Date.now()) {
  const campaign = campaigns.find(item => item.id === input.id);
  if (!campaign) throw fault('未找到这篇文章。', 404);
  const previous = campaign.wechatJob;
  if (input.kind === 'cancel-wechat') {
    if (previous?.status !== 'queued') throw fault('只能取消尚未开始的公众号排期。', 409);
    previous.status = 'cancelled';
    return true;
  }
  if (!origin || !account) throw fault('公众号发布权限和正式询价地址尚未配置。', 409);
  if (campaign.status !== 'published') throw fault('请先审核并发布网站内容。', 409);
  const version = campaign.distribution?.[channel];
  if (!version?.body || version.url) throw fault('请先准备公众号稿件，并确认尚未发布。', 409);
  if (previous && !['cancelled', 'failed'].includes(previous.status)) throw fault('这篇公众号稿件已安排过发布。', 409);

  const scheduledAt = input.data?.scheduledAt;
  const when = typeof scheduledAt === 'string' && scheduledAt.length <= 32 && Date.parse(scheduledAt);
  if (!Number.isFinite(when) || when <= now || when > now + 180 * 86400000) {
    throw fault('请选择未来 180 天内的发布时间。');
  }
  const source = new URL('/buy', origin);
  source.searchParams.set('source', channel);
  source.searchParams.set('campaign', campaign.id);
  campaign.wechatJob = {
    status: 'queued', scheduledAt: new Date(when).toISOString(), createdBy: actor,
    account, sourceUrl: source.href, title: campaign.title, summary: campaign.summary, body: version.body
  };
  return true;
}

function claimWechat(campaigns, origin, account, now = Date.now()) {
  let changed = false;
  for (const campaign of campaigns) {
    const job = campaign.wechatJob;
    if (!job || job.account !== account) continue;
    if (['drafting', 'submitting'].includes(job.status) && job.leaseUntil <= now) {
      job.status = 'needs_review';
      job.code = 'REQUEST_INTERRUPTED';
      delete job.claim;
      delete job.leaseUntil;
      changed = true;
    }
  }
  const campaign = campaigns
    .filter(({wechatJob: job}) => job?.account === account && (
      (job.status === 'queued' && Date.parse(job.scheduledAt) <= now) ||
      job.status === 'draft_ready' ||
      (job.status === 'submitted' && job.pollAt <= now && (!job.leaseUntil || job.leaseUntil <= now))
    ))
    .sort((first, second) => first.wechatJob.scheduledAt.localeCompare(second.wechatJob.scheduledAt))[0];
  if (!campaign) return {changed, task: null};
  const job = campaign.wechatJob;
  if (job.status !== 'submitted' && new URL(job.sourceUrl).origin !== origin) {
    Object.assign(job, {status: 'failed', code: 'PUBLIC_ORIGIN_CHANGED'});
    return {changed: true, task: null};
  }
  const step = job.status === 'queued' ? 'draft' : job.status === 'draft_ready' ? 'submit' : 'query';
  if (step !== 'query') job.status = step === 'draft' ? 'drafting' : 'submitting';
  Object.assign(job, {claim: randomUUID(), leaseUntil: now + leaseMs});
  return {changed: true, task: {id: campaign.id, step, ...job}};
}

function finishWechat(campaigns, task, outcome, now = Date.now()) {
  const campaign = campaigns.find(item => item.id === task.id);
  const job = campaign?.wechatJob;
  if (!job || job.claim !== task.claim) return false;
  delete job.claim;
  delete job.leaseUntil;

  switch (outcome.status) {
    case 'draft_ready':
      Object.assign(job, {status: 'draft_ready', mediaId: outcome.mediaId});
      break;
    case 'submitted':
      Object.assign(job, {status: 'submitted', publishId: outcome.publishId, pollAt: now + leaseMs, submittedAt: now});
      break;
    case 'pending':
      if (now - job.submittedAt > 48 * 60 * leaseMs) Object.assign(job, {status: 'needs_review', code: 'PUBLISH_STATUS_TIMEOUT'});
      else job.pollAt = now + leaseMs;
      break;
    case 'published': {
      const recordedAt = new Date(now).toISOString();
      Object.assign(job, {status: 'published', recordedAt});
      Object.assign(campaign.distribution[channel], {url: outcome.url, recordedAt, recordedBy: job.createdBy, via: 'wechat-api'});
      break;
    }
    default:
      Object.assign(job, {status: outcome.status, code: outcome.code});
  }
  return true;
}

function createWechatRunner({store, publisher, origin, account, verifySource}) {
  let running = false;
  let stopped = false;

  async function tick() {
    if (running || stopped) return;
    running = true;
    try {
      const task = store.claimWechat(origin, account);
      if (!task) return;
      let outcome;
      try {
        if (task.step === 'draft') {
          const draft = await publisher.createDraft({title: task.title, summary: task.summary, body: task.body, sourceUrl: task.sourceUrl});
          outcome = {status: 'draft_ready', mediaId: draft.mediaId};
        } else if (task.step === 'submit') {
          if (verifySource) await verifySource(task.sourceUrl);
          const result = await publisher.submit(task.mediaId);
          outcome = {status: 'submitted', publishId: result.publishId};
        } else {
          outcome = await publisher.query(task.publishId);
        }
      } catch (error) {
        const code = /^[A-Z0-9_-]{1,50}$/.test(String(error.code || '')) ? String(error.code) : 'REQUEST_FAILED';
        const status = task.step === 'query' ? 'pending' : error.unknown ? 'needs_review' : 'failed';
        outcome = {status, code};
      }
      if (!stopped) store.finishWechat(task, outcome);
    } finally {
      running = false;
    }
  }

  return {tick, stop: () => { stopped = true; }};
}

module.exports = {scheduleWechat, claimWechat, finishWechat, createWechatRunner};