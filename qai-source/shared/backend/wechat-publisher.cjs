'use strict';

const {coverForm, isCoverFilePath} = require('./wechat-cover.cjs');

const origin = 'https://api.weixin.qq.com';
const timeoutMs = 10000;
const idPattern = /^[A-Za-z0-9_.+/=-]{1,256}$/;
const credentialPattern = /^[A-Za-z0-9_.+/=-]{1,4096}$/;
const expiredTokenCodes = new Set(['40001', '40014', '42001']);
const htmlEntities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

function failure(code, unknown = false) {
  const error = new Error(code);
  error.code = code;
  if (unknown) error.unknown = true;
  return error;
}

function matches(value, pattern) {
  return typeof value === 'string' && pattern.test(value);
}

function normalizePublishId(value) {
  // WeChat can return a number when submitting, but the status endpoint takes a string.
  if (Number.isSafeInteger(value) && value > 0) return String(value);
  return matches(value, idPattern) ? value : undefined;
}

function httpsUrl(value) {
  const parsed = typeof value === 'string' && value.length <= 2048 && !/[\s\\]/.test(value) ? URL.parse(value) : null;
  return parsed?.protocol === 'https:' && !parsed.username && !parsed.password ? parsed : null;
}

function originalArticleUrl(value) {
  const article = httpsUrl(value);
  if (!article || article.hostname !== 'mp.weixin.qq.com' || article.port) return null;
  if (/^\/s\/[A-Za-z0-9_-]+$/.test(article.pathname)) return article.href;
  if (article.pathname === '/s' && article.searchParams.get('__biz') && article.searchParams.get('mid')) {
    return article.href;
  }
  return null;
}

function draftArticle(input, thumbMediaId) {
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const summary = typeof input?.summary === 'string' ? input.summary.trim() : '';
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!title || title.length > 120 || /[\r\n]/.test(title) || (input.summary != null && typeof input.summary !== 'string')
    || summary.length > 300 || !body || body.length > 8000) {
    throw failure('INVALID_DRAFT');
  }

  const article = {
    title,
    content: body.split(/\r?\n(?:[ \t]*\r?\n)+/).map(paragraph =>
      '<p>' + paragraph.replace(/[&<>"']/g, char => htmlEntities[char]).replace(/\r\n?|\n/g, '<br>') + '</p>'
    ).join('\n'),
    thumb_media_id: thumbMediaId
  };
  if (summary) article.digest = summary;
  if (input.sourceUrl != null && input.sourceUrl !== '') {
    const source = httpsUrl(typeof input.sourceUrl === 'string' ? input.sourceUrl.trim() : input.sourceUrl);
    if (!source) throw failure('INVALID_SOURCE_URL');
    article.content_source_url = source.href;
  }
  return article;
}

function createWechatPublisher({appid, secret, thumbMediaId, coverFile, fetchImpl = globalThis.fetch} = {}) {
  const useCoverFile = thumbMediaId == null || thumbMediaId === '';
  if (!matches(appid, idPattern) || !matches(secret, credentialPattern)
    || (useCoverFile ? !isCoverFilePath(coverFile) : !matches(thumbMediaId, idPattern))
    || typeof fetchImpl !== 'function') {
    throw failure('INVALID_PROVIDER_CONFIG');
  }

  let token;
  let refresh;
  let coverUpload;

  async function post(endpoint, body, accessToken) {
    const url = new URL(endpoint, origin);
    if (accessToken) url.searchParams.set('access_token', accessToken);
    const signal = AbortSignal.timeout(timeoutMs);
    const requestBody = body instanceof FormData
      ? {body}
      : {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)};
    let response;
    try {
      response = await fetchImpl(url.href, {
        method: 'POST',
        ...requestBody,
        redirect: 'error',
        signal
      });
    } catch {
      throw failure(signal.aborted ? 'TIMEOUT' : 'NO_RESPONSE', true);
    }
    if (!response || response.redirected) throw failure('BAD_RESPONSE', true);

    let data;
    try {
      data = await response.json();
    } catch {
      throw failure(signal.aborted ? 'TIMEOUT' : 'BAD_RESPONSE', true);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw failure('BAD_RESPONSE', true);
    const {errcode} = data;
    if (Number.isSafeInteger(errcode) && errcode !== 0) throw failure(String(errcode));
    if (!response.ok || (errcode !== undefined && errcode !== 0)) throw failure('BAD_RESPONSE', true);
    return data;
  }

  async function refreshToken() {
    let data;
    try {
      data = await post('/cgi-bin/stable_token', {
        grant_type: 'client_credential', appid, secret, force_refresh: false
      });
    } catch (error) {
      if (error.unknown) throw failure('TOKEN_' + error.code);
      throw error;
    }
    if (!matches(data.access_token, credentialPattern) || !Number.isSafeInteger(data.expires_in)
      || data.expires_in < 1 || data.expires_in > 86400) {
      throw failure('TOKEN_BAD_RESPONSE');
    }
    const margin = Math.min(60, Math.floor(data.expires_in / 10));
    token = {value: data.access_token, expiresAt: Date.now() + (data.expires_in - margin) * 1000};
    return token.value;
  }

  async function authenticatedPost(endpoint, body) {
    if (!token || token.expiresAt <= Date.now()) {
      refresh ??= refreshToken().finally(() => { refresh = undefined; });
    }
    const accessToken = refresh ? await refresh : token.value;
    try {
      return await post(endpoint, body, accessToken);
    } catch (error) {
      if (token?.value === accessToken && expiredTokenCodes.has(error.code)) token = undefined;
      throw error;
    }
  }

  async function uploadCover() {
    let form;
    try {
      form = await coverForm(coverFile);
    } catch {
      throw failure('INVALID_COVER_FILE');
    }

    const result = await authenticatedPost('/cgi-bin/material/add_material?type=image', form);
    if (!matches(result.media_id, idPattern)) throw failure('MISSING_COVER_MEDIA_ID', true);
    return result.media_id;
  }

  async function createDraft(input) {
    const article = draftArticle(input, thumbMediaId);
    if (useCoverFile) {
      if ([...article.title].length > 32 || [...(article.digest ?? '')].length > 120
        || article.content.length >= 20_000 || Buffer.byteLength(article.content_source_url ?? '') > 1024) {
        throw failure('INVALID_DRAFT');
      }

      // A lost response may still have created permanent material. Keep that result for manual review.
      coverUpload ??= uploadCover().catch(error => {
        if (!error.unknown) coverUpload = undefined;
        throw error;
      });
      article.thumb_media_id = await coverUpload;
    }
    const result = await authenticatedPost('/cgi-bin/draft/add', {articles: [article]});
    if (!matches(result.media_id, idPattern)) throw failure('MISSING_MEDIA_ID', true);
    return {mediaId: result.media_id};
  }

  async function submit(mediaId) {
    if (!matches(mediaId, idPattern)) throw failure('INVALID_MEDIA_ID');
    const result = await authenticatedPost('/cgi-bin/freepublish/submit', {media_id: mediaId});
    const publishId = normalizePublishId(result.publish_id);
    if (!publishId) throw failure('MISSING_PUBLISH_ID', true);
    return {publishId};
  }

  async function query(publishId) {
    const id = normalizePublishId(publishId);
    if (!id) throw failure('INVALID_PUBLISH_ID');
    const result = await authenticatedPost('/cgi-bin/freepublish/get', {publish_id: id});
    const status = result.publish_status;
    if (!Number.isSafeInteger(status) || status < 0) throw failure('MISSING_PUBLISH_STATUS', true);
    if (status === 1) return {status: 'pending'};
    if (status !== 0) return {status: 'failed', code: 'PUBLISH_STATUS_' + status};
    const items = result.article_detail?.item;
    const url = Array.isArray(items) && items.length === 1 ? originalArticleUrl(items[0]?.article_url) : null;
    if (!url) throw failure('MISSING_ARTICLE_URL', true);
    return {status: 'published', url};
  }

  return {createDraft, submit, query};
}

module.exports = {createWechatPublisher};
