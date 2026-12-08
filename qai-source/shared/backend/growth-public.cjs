'use strict';

const brand = '胡家嘴土鸡蛋';
const company = '湖北胡家嘴生态农业有限公司';
const purchaseDescription = '湖北胡家嘴生态农业有限公司的胡家嘴土鸡蛋采购询价。填写采购单位、联系方式和采购需求，便于沟通规格、价格和交货安排。';
const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
const dateText = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric'
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => entities[char]);
}

function articlePath(id) {
  return '/articles/' + encodeURIComponent(id);
}

function productPanel() {
  return `<section class="product" aria-labelledby="product-title">
      <p class="product-company">${company}</p>
      <h1 id="product-title">${brand}</h1>
      <p class="product-intro">餐饮、食堂、团餐及零售采购，可在这里提交询价。</p>
      <a class="product-link" href="#inquiry">填写采购需求 <span aria-hidden="true">↓</span></a>
    </section>`;
}

function articlePanel(article) {
  const date = article.publishedAt ? new Date(article.publishedAt) : null;
  const published = date && Number.isFinite(date.getTime())
    ? `<time class="published-at" datetime="${date.toISOString()}">${dateText.format(date)}</time>`
    : '';
  const paragraphs = String(article.body ?? '').trim().split(/\r?\n(?:[ \t]*\r?\n)+/);
  return `<article class="article-page">
      <a class="article-back" href="/buy" data-keep-source>← 返回采购首页</a>
      <h1>${escapeHtml(article.title)}</h1>
      ${published}
      ${article.summary ? `<p class="article-summary">${escapeHtml(article.summary)}</p>` : ''}
      <div class="article-body">
        ${paragraphs.filter(Boolean).map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('\n')}
      </div>
      <a class="article-back" href="#inquiry">填写采购需求 ↓</a>
    </article>`;
}

function articleList(articles, currentId) {
  const related = articles.filter(item => item.id !== currentId);
  if (related.length === 0) return '';
  return `<section class="articles" aria-labelledby="articles-title">
      <h2 id="articles-title">采购资料</h2>
      <ul>${related.map(item => `<li>
        <a class="article-card" href="${escapeHtml(articlePath(item.id))}" data-keep-source>
          <h3>${escapeHtml(item.title)}</h3>
          ${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ''}
        </a>
      </li>`).join('\n')}</ul>
    </section>`;
}

function pageMeta(demo, origin, pathname) {
  if (demo) return '<meta name="robots" content="noindex, nofollow">';
  if (!origin) return '';
  const publicOrigin = URL.parse(origin);
  if (!publicOrigin || publicOrigin.protocol !== 'https:' || publicOrigin.username || publicOrigin.password) return '';
  const canonical = escapeHtml(new URL(pathname, publicOrigin.origin).href);
  return `<link rel="canonical" href="${canonical}">\n  <meta property="og:url" content="${canonical}">`;
}

function renderPublicPage(template, {demo = false, articles = [], article = null, origin} = {}) {
  const title = article ? article.title + ' | ' + brand : brand + ' · 采购询价';
  const description = article ? (article.summary || article.title) : purchaseDescription;
  const tokens = {
    TITLE: escapeHtml(title),
    DESCRIPTION: escapeHtml(description),
    PAGE_TYPE: article ? 'article' : 'website',
    PAGE_META: pageMeta(demo, origin, article ? articlePath(article.id) : '/buy'),
    DEMO_NOTICE: demo ? '<p class="notice">演示页面，请使用测试资料提交。此入口产生的询价仅用于演示。</p>' : '',
    PAGE_CONTENT: article ? articlePanel(article) : productPanel(),
    ARTICLE_ID: escapeHtml(article?.id),
    ARTICLE_LIST: articleList(articles, article?.id)
  };
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (token, name) => tokens[name] ?? token);
}

module.exports = {renderPublicPage};
