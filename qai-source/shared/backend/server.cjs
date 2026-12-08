'use strict';

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const {isIP} = require('node:net');
const {createHash} = require('node:crypto');
const {createWechatPublisher} = require('./wechat-publisher.cjs');
const {createWechatRunner} = require('./wechat-queue.cjs');
const {openStore, sessionLifetime, maxInspectionPhoto} = require('./store.cjs');
const {templates, convertWorkbook, fault} = require('./imports.cjs');
const {configureNetbird, enforceNetbird} = require('./netbird.cjs');
const {renderPublicPage} = require('./growth-public.cjs');


const web = path.join(__dirname, '../web');
const demoWeb = path.join(__dirname, '../../public-demo');
const cookieName = 'hujiazui_session';
const maxImportBytes = 3100000;
const assets = new Map([
  ['/style.css', [demoWeb, 'style.css', true]],
  ['/shared.css', [web, 'shared.css', true]],
  ['/shared-login.js', [web, 'shared-login.js', true]],
  ['/shared-bridge.js', [web, 'shared-bridge.js']],
  ['/accounts-ui.js', [web, 'accounts-ui.js']],
  ['/shared-imports.js', [web, 'shared-imports.js']],
  ['/sales-ui.js', [web, 'sales-ui.js']],
  ['/shop.css', [web, 'shop.css']],
  ['/growth.css', [web, 'growth.css']],
  ['/growth-ui.js', [web, 'growth-ui.js']],
  ['/app.js', [demoWeb, 'app.js']],
  ['/ops-core.js', [demoWeb, 'ops-core.js']],
  ['/ops-ui.js', [demoWeb, 'ops-ui.js']],
  ['/work-core.js', [demoWeb, 'work-core.js']],
  ['/work-ui.js', [demoWeb, 'work-ui.js']]
]);
const types = {'.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html'};

function privateIp(host) {
  if (isIP(host) !== 4) return false;
  const [a, b] = host.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function loopback(host) {
  return ['127.0.0.1', '::1'].includes(host);
}

function hostLabel(host) {
  return host === '::1' ? '[::1]' : host;
}

function proxySettings(configured) {
  if (configured === undefined) return null;
  let url;
  try { url = new URL(configured); } catch { /* Invalid origin. */ }
  if (typeof configured !== 'string' || !/^https:\/\/[^/?#]+\/?$/i.test(configured)
    || !url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/'
    || /[\s\\]/.test(configured)) {
    throw new Error('HJZ_PROXY_ORIGIN 须为准确的 HTTPS 来源地址，可带端口。');
  }
  const authorities = url.port ? [url.host] : [url.host, url.host + ':443'];
  return {origin: url.origin, authorities};
}

function enforceProxy(req, host, port, proxy) {
  const rawHost = String(req.headers.host || '').toLowerCase();
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').toLowerCase();
  const originMatches = proxy.authorities.includes(rawHost);
  const upstreamMatches = [hostLabel(host), 'localhost'].some(name => rawHost === name + ':' + port);
  if (req.headers.forwarded || req.headers['x-forwarded-proto'] !== 'https'
    || (forwardedHost && !proxy.authorities.includes(forwardedHost))
    || (!originMatches && !(upstreamMatches && forwardedHost))) {
    throw fault('请通过已配置的 HTTPS 代理入口访问。', 403);
  }
  const origin = req.headers.origin;
  if ((origin && origin !== proxy.origin) || (req.method === 'POST' && (origin !== proxy.origin
    || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')))) {
    throw fault('请求必须来自本工作台的 HTTPS 入口。', 403);
  }
  return proxy.origin;
}

function enforceNetwork(req, {host, local, secure, port, proxy, netbird}) {
  const source = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (proxy) {
    if (!loopback(source) || !loopback(req.socket.localAddress)) {
      throw fault('HTTPS 代理须经本机回环连接。', 403);
    }
    return enforceProxy(req, host, port, proxy);
  }
  if (netbird) enforceNetbird(req, netbird);
  else {
    if (!(local ? loopback(source) : loopback(source) || privateIp(source))) {
      throw fault('这个工作台仅供本机或授权的内网设备使用。', 403);
    }
    if (req.headers.forwarded || req.headers['x-forwarded-for'] || req.headers['x-forwarded-host']) {
      throw fault('此地址仅支持直接连接。', 403);
    }
  }
  const whitelist = local ? [hostLabel(host), 'localhost'] : [host];
  const accepted = whitelist.flatMap(name => port === (secure ? 443 : 80) ? [name, name + ':' + port] : [name + ':' + port]);
  const requestHost = String(req.headers.host || '').toLowerCase();
  if (!accepted.includes(requestHost)) throw fault('工作台访问地址无效。', 403);
  const origin = (secure ? 'https://' : 'http://') + requestHost;
  if (req.method === 'POST' && (((netbird || req.headers.origin) && req.headers.origin !== origin)
    || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin'))) {
    throw fault('请求必须来自本工作台。', 403);
  }
  return origin;
}

function response(res, status, payload, type = 'application/json', extra = {}) {
  res.writeHead(status, {
    'Content-Type': type + '; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    ...extra
  });
  res.end(type === 'application/json' ? JSON.stringify(payload) : payload);
}

function redirect(res, to) {
  response(res, 302, '', 'text/plain', {Location: to});
}

function getAsset(res, directory, name, transform) {
  let value = fs.readFileSync(path.join(directory, name), 'utf8');
  if (transform) value = transform(value);
  response(res, 200, value, types[path.extname(name)]);
}

function jsonText(value) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
}

async function readJson(req, max = 65536) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw fault('请求需要使用 JSON。', 415);
  if (Number(req.headers['content-length'] || 0) > max) throw fault('请求超过允许大小。', 413);
  const buffers = [];
  let size = 0;
  for await (const data of req.iterator({destroyOnReturn: false})) {
    size += data.length;
    if (size > max) throw fault('请求超过允许大小。', 413);
    buffers.push(data);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(buffers).toString('utf8')); }
  catch { throw fault('JSON 无法读取。'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fault('请求需要 JSON 对象。');
  return value;
}

function cookie(token, maxAge, secure) {
  return cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (secure ? '; Secure' : '');
}

function readCookie(req) {
  return String(req.headers.cookie || '').split(';').map(entry => entry.trim())
    .find(entry => entry.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

function inquiryLimiter(proxy) {
  const attempts = new Map();
  return source => {
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    if (!attempts.has(source)) {
      if (attempts.size >= 2048) return false;
      attempts.set(source, {until: now + 60000, count: 0});
    }
    // A TLS reverse proxy may aggregate all visitors on one socket address.
    return ++attempts.get(source).count <= (proxy ? 120 : 12);
  };
}

function sitemap(origin, articles) {
  const links = ['/buy', ...articles.map(article => '/articles/' + encodeURIComponent(article.id))];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + links.map(link => '<url><loc>' + origin + link + '</loc></url>').join('') + '</urlset>\n';
}

function createServer(options = {}) {
  const {
    database = ':memory:', python = 'python', username, password,
    host = '127.0.0.1', demo = false, allowHttpLanDemo = false, tls, proxyOrigin, netbirdPeers, publicOnly = false, publicOrigin, wechat
  } = options;
  const local = loopback(host), secure = Boolean(tls), proxy = proxySettings(proxyOrigin);
  const netbird = configureNetbird(host, netbirdPeers);
  if (proxy && (!local || secure)) throw new Error('HTTPS 代理模式须使用本机回环地址，由代理终止 TLS。');
  if (publicOnly && !demo && !proxy) throw new Error('正式公开采购页须使用独立的 HTTPS 代理入口。');
  if (!local && !netbird && !privateIp(host)) throw new Error('服务地址需为本机回环或明确指定的 RFC1918 内网 IP。');
  if (!local && !netbird && !secure && !(demo && allowHttpLanDemo)) {
    throw new Error('真实业务的内网访问需要 HJZ_TLS_CERT 和 HJZ_TLS_KEY。');
  }
  const shareOrigin = proxySettings(publicOrigin)?.origin;
  const store = openStore(database, {demo, username, password});
  const canSubmitShop=inquiryLimiter(proxy);
  const ready = !demo && !publicOnly && shareOrigin && wechat?.account && wechat.publisher;
  const wechatContext = ready ? {origin: shareOrigin, account: wechat.account} : {};
  const wechatRunner = ready ? createWechatRunner({...wechatContext, store, publisher: wechat.publisher, verifySource: wechat.verifySource}) : null;
  const withShareOrigin = data => ({...data, ...(shareOrigin && {publicOrigin: shareOrigin}),
    wechatAuto: Boolean(wechatRunner), serverTime: Date.now()});
  const attempts = new Map();
  const canAcceptInquiry = inquiryLimiter(proxy);
  const indexable = publicOnly && Boolean(proxy) && !demo;
  function canLogin(ip) {
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    let attempt = attempts.get(ip);
    if (!attempt) {
      if (attempts.size >= 1024) return false;
      attempt = {count: 0, until: now + 60000};
      attempts.set(ip, attempt);
    }
    return ++attempt.count <= 8;
  }
  const handler = async (req, res) => {
    try {
      const origin = enforceNetwork(req, {host, local, secure, proxy, netbird, port: server.address().port});
      if (!req.url.startsWith('/') || req.url.startsWith('//')) throw fault('访问路径无效。');
      const url = new URL(req.url, origin);
      const route = req.method + ' ' + url.pathname;
      if (publicOnly && route === 'GET /') return redirect(res, '/buy');
      if (route === 'GET /buy.css') return getAsset(res, web, 'buy.css');
      if (route === 'GET /buy.js') return getAsset(res, web, 'buy.js');
      if (route === 'GET /robots.txt') {
        const body = indexable ? 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n'
          : 'User-agent: *\nDisallow: /\n';
        return response(res, 200, body, 'text/plain');
      }
      if (route === 'GET /sitemap.xml' && indexable) {
        return response(res, 200, sitemap(origin, store.publicContent()), 'application/xml');
      }
      const articleRoute = req.method === 'GET' && /^\/articles\/([A-Za-z0-9_-]{1,80})$/.exec(url.pathname);
      if (route === 'GET /buy' || articleRoute) {
        const articles = store.publicContent();
        const article = articleRoute ? articles.find(item => item.id === articleRoute[1]) : undefined;
        if (articleRoute && !article) return response(res, 404, '这篇资料尚未发布或已移除。', 'text/plain');
        const template = fs.readFileSync(path.join(web, 'buy.html'), 'utf8');
        const html = renderPublicPage(template, {demo, articles, article, origin: indexable ? origin : undefined});
        return response(res, 200, html, 'text/html', indexable ?
          (!articleRoute ? {'X-Hujiazui-Intake': 'public-v1'} : {}) : {'X-Robots-Tag': 'noindex, nofollow'});
      }
      if (route === 'POST /api/public/inquiries') {
        if (req.headers.origin !== origin) throw fault('请从采购页提交询价。', 403);
        if (!canAcceptInquiry(req.socket.remoteAddress)) throw fault('提交次数较多，请稍后再试。', 429);
        const input = await readJson(req, 8192);
        if (input.consent !== true) throw fault('请确认同意为本次询价留下联系方式。');
        return response(res, 201, store.receiveInquiry(input));
      }
      if (publicOnly) throw fault('没有这个入口。', 404);
      if (!proxy && (local || netbird)) {
        if(route==='GET /shop')return getAsset(res,web,'shop.html');
        if(route==='GET /shop-ui.js')return getAsset(res,web,'shop-ui.js');
        if(route==='GET /shop.css')return getAsset(res,web,'shop.css');
        const shopImage=req.method==='GET'&&/^\/shop-image\/(eggs-daily|eggs-gift|chicken-local|chicken-dried|turtle)\.webp$/.exec(url.pathname);
        if(shopImage)return response(res,200,fs.readFileSync(path.join(web,'product-'+shopImage[1]+'.webp')),'image/webp');
        if(route==='GET /api/shop/catalog')return response(res,200,{products:store.shopCatalog()});
        if(route==='GET /api/shop/order-status'){
          if(!canSubmitShop(req.socket.remoteAddress))throw fault('查询较频繁，请稍后再试。',429);
          return response(res,200,store.shopStatus(url.searchParams.get('id')));
        }
        if(route==='POST /api/shop/order'){
          if(!canSubmitShop(req.socket.remoteAddress))throw fault('提交较频繁，请稍后再试。',429);
          return response(res,201,store.submitShop(await readJson(req,12000)));
        }
      }
      const token = readCookie(req);
      const actor = store.authenticated(token);
      const asset = assets.get(url.pathname);
      if (asset && req.method === 'GET' && (asset[2] || actor)) return getAsset(res, asset[0], asset[1]);

      if (route === 'GET /') return redirect(res, actor ? '/workbench' : '/login');
      if (route === 'GET /login') return actor ? redirect(res, '/workbench') : getAsset(res, web, 'login.html');
      if (route === 'POST /api/session/login') {
        const {username, password} = await readJson(req, 4096);
        const source = req.socket.remoteAddress;
        if (!canLogin(source)) throw fault('尝试次数过多，请稍后再试。', 429);
        const loggedIn = store.login(username, password);
        if (!loggedIn) throw fault('账号或密码错误。', 401);
        attempts.delete(source);
        if (token) store.logout(token);
        return response(res, 200, {ok: true}, 'application/json', {
          'Set-Cookie': cookie(loggedIn, sessionLifetime / 1000, secure || Boolean(proxy))
        });
      }
      if (!actor) {
        if (['GET /imports','GET /workbench','GET /sales','GET /youzan'].includes(route)) return redirect(res, '/login');
        throw fault('请登录后继续。', 401);
      }

      if ((['/imports','/sales','/api/sales'].includes(url.pathname) || /^\/api\/(?:imports|sales)\//.test(url.pathname)) && store.role(actor) !== 'admin') {
        throw fault('该操作只对总账号开放。', 403);
      }

      const photoRoute = /^\/api\/inspections\/([A-Za-z0-9_-]{1,40})\/photo$/.exec(url.pathname);
      if (req.method === 'GET' && photoRoute) {
        const photo = store.inspectionPhoto(photoRoute[1], actor);
        return response(res, 200, photo, 'image/jpeg', {'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});
      }

      switch (route) {
        case 'GET /workbench':
          return getAsset(res, web, 'workbench.html', content => content.replace('__HJZ_SNAPSHOT__', () => jsonText(withShareOrigin(store.snapshot(actor)))));
        case 'GET /imports':
          return getAsset(res, web, 'imports.html');
        case 'GET /youzan':
          return redirect(res,'/sales');
        case 'GET /sales':
          return getAsset(res,web,'sales.html');
        case 'GET /api/sales':
          return response(res,200,store.salesView(actor,url.searchParams.get('order')));
        case 'POST /api/sales/order':
        case 'POST /api/sales/offer':
        case 'POST /api/sales/stock': {
          const input=await readJson(req,16384);
          const activeActor=store.authenticated(token);
          if(!activeActor)throw fault('登录已失效，请重新登录。',401);
          return response(res,200,store.salesChange(input,activeActor,url.pathname.split('/').pop()));
        }

        case 'POST /api/session/logout':
          await readJson(req, 4096);
          store.logout(token);
          return response(res, 200, {ok: true}, 'application/json', {'Set-Cookie': cookie('', 0, secure || Boolean(proxy))});
        case 'GET /api/accounts':
          return response(res, 200, store.listAccounts(actor));
        case 'PATCH /api/accounts': {
          const input = await readJson(req, 8192);
          const activeActor = store.authenticated(token);
          if (!activeActor) throw fault('登录已失效，请重新登录。', 401);
          return response(res, 200, store.updateOrderer(input,activeActor));
        }
        case 'POST /api/accounts': {
          const input = await readJson(req, 4096);
          const activeActor = store.authenticated(token);
          if (!activeActor) throw fault('登录已失效，请重新登录。', 401);
          return response(res, 201, store.createOrderer(input, activeActor));
        }
        case 'GET /api/workspace':
          return response(res, 200, withShareOrigin(store.snapshot(actor)));
        case 'POST /api/inspections/check-in': {
          store.authorizeInspectionCheckIn(actor);
          const input = await readJson(req, 4 * Math.ceil(maxInspectionPhoto / 3) + 8192);
          const activeActor = store.authenticated(token);
          if (!activeActor) throw fault('登录已失效，请重新登录。', 401);
          return response(res, 201, withShareOrigin(store.recordInspectionPhoto(input, activeActor)));
        }
        case 'POST /api/workspace/command': {
          const input = await readJson(req, 512000);
          const activeActor = store.authenticated(token);
          if (!activeActor) throw fault('登录已失效，请重新登录。', 401);
          return response(res, 200, withShareOrigin(store.command(input, activeActor, wechatContext)));
        }
        case 'GET /api/imports/templates':
          return response(res, 200, templates);
        case 'GET /api/imports/history':
          return response(res, 200, store.history(url.searchParams));
        case 'GET /api/imports/trace':
          return response(res, 200, store.trace(url.searchParams));
        case 'POST /api/imports/preview':
        case 'POST /api/imports/commit': {
          const original = await readJson(req, maxImportBytes);
          const input = await convertWorkbook(original, python);
          const activeActor = store.authenticated(token);
          if (!activeActor) throw fault('登录已失效，请重新登录。', 401);
          const result = route === 'POST /api/imports/preview' ? store.preview(input, activeActor)
            : store.commit(input, activeActor, {format: original.format, sheet: original.format === 'xlsx' ? original.sheet : ''});
          return response(res, 200, result);
        }
        default:
          throw fault('没有这个入口。', 404);
      }
    } catch (error) {
      if (!res.headersSent) {
        response(res, error.status || 500, {error: error.status ? error.message : '工作台处理失败，请稍后再试。'},
          'application/json', error.status === 413 ? {Connection: 'close'} : {});
      } else res.end();
    }
  };
  let server;
  try {
    const limits = {requestTimeout: 15000, headersTimeout: 10000};
    server = secure ? https.createServer({...limits, ...tls, minVersion: 'TLSv1.2'}, handler) : http.createServer(limits, handler);
  } catch (error) {
    store.close();
    throw error;
  }
  let schedule;
  let scheduleFailed = false;
  let wechatScheduleFailed = false;
  function runSchedule() {
    try {
      store.publishDue();
      wechatRunner?.tick().then(() => { wechatScheduleFailed = false; }).catch(() => {
        if (!wechatScheduleFailed) process.stderr.write('公众号排期处理暂不可用，将在下一轮检查。\n');
        wechatScheduleFailed = true;
      });
      scheduleFailed = false;
    } catch {
      if (!scheduleFailed) process.stderr.write('推广排期检查失败，将在下一轮继续检查。\n');
      scheduleFailed = true;
    }
  }
  if (!publicOnly) server.once('listening', () => {
    runSchedule();
    schedule = setInterval(runSchedule, 2000);
    schedule.unref();
  });
  server.once('close', () => {
    clearInterval(schedule);
    wechatRunner?.stop();
    store.close();
  });
  return {server};
}

function cliDatabase(requested, demo) {
  const name = requested || (demo ? 'demo-workspace.sqlite' : 'private-workspace.sqlite');
  if (name === ':memory:') return name;
  const target = path.isAbsolute(name) ? path.resolve(name) : path.resolve(__dirname, name);
  const relative = path.relative(__dirname, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !/\.(?:sqlite|db)$/i.test(target)) {
    throw new Error('数据库请使用后台目录内独立的 .sqlite 或 .db 文件。');
  }
  const targetParent = fs.realpathSync(path.dirname(target));
  const realRelative = path.relative(fs.realpathSync(__dirname), targetParent);
  if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) throw new Error('数据库目录超出后台目录。');
  if (fs.existsSync(target)) {
    if (!fs.lstatSync(target).isFile() || fs.lstatSync(target).nlink !== 1) throw new Error('需要独立的 SQLite 文件。');
  } else fs.closeSync(fs.openSync(target, 'ax', 0o600));
  return target;
}

async function verifyWechatSource(sourceUrl) {
  let confirmed = false;
  try {
    const result = await fetch(sourceUrl, {redirect:'manual', signal:AbortSignal.timeout(8000)});
    confirmed = result.ok && result.headers.get('X-Hujiazui-Intake') === 'public-v1';
    await result.body?.cancel();
  } catch {
    confirmed = false;
  }
  if (!confirmed) {
    const error = new Error('公开采购页暂不可用。');
    error.code = 'PUBLIC_ENTRY_UNAVAILABLE';
    throw error;
  }
}

function start() {
  const env = process.env;
  const username = env.HJZ_USERNAME, password = env.HJZ_PASSWORD;
  delete env.HJZ_USERNAME;
  delete env.HJZ_PASSWORD;
  const host = env.HJZ_HOST || '127.0.0.1';
  const port = Number(env.HJZ_PORT || 4786);
  const demo = env.HJZ_DEMO === '1';
  const allowedHttp = env.HJZ_ALLOW_HTTP_LAN_DEMO === '1';
  const cert = env.HJZ_TLS_CERT, key = env.HJZ_TLS_KEY;
  const proxyOrigin = env.HJZ_PROXY_ORIGIN || undefined;
  const netbirdPeers = env.HJZ_NETBIRD_PEERS;
  const publicOnly = env.HJZ_PUBLIC_ONLY === '1';
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('HJZ_PORT 无效。');
  if ((cert && !key) || (key && !cert)) throw new Error('请同时配置 TLS 证书和私钥文件。');
  const tls = cert ? {cert: fs.readFileSync(cert), key: fs.readFileSync(key)} : undefined;
  let wechat;
  if (!demo && !publicOnly && env.HJZ_WECHAT_AUTOPUBLISH === '1') {
    if (!env.HJZ_PUBLIC_ORIGIN) throw new Error('启用公众号排期前需配置正式采购地址。');
    const appid = env.HJZ_WECHAT_APP_ID;
    const secret = env.HJZ_WECHAT_APP_SECRET;
    const thumbMediaId = env.HJZ_WECHAT_COVER_ID;
    delete env.HJZ_WECHAT_APP_SECRET;
    const publisher = createWechatPublisher({appid, secret, thumbMediaId});
    wechat = {account: createHash('sha256').update(appid).digest('hex'), publisher, verifySource: verifyWechatSource};
  }
  const database = cliDatabase(env.HJZ_DATABASE, demo);
  const {server} = createServer({
    database, host, demo, allowHttpLanDemo: allowedHttp, tls, proxyOrigin, netbirdPeers, python: env.HJZ_PYTHON || 'python',
    username, password, publicOnly, publicOrigin: env.HJZ_PUBLIC_ORIGIN || undefined, wechat
  });
  server.once('error', error => {
    process.stderr.write('胡家嘴工作台启动失败（' + (error.code || '服务错误') + '）。\n');
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    const url = (tls ? 'https://' : 'http://') + hostLabel(host) + ':' + server.address().port + '/';
    process.stdout.write('胡家嘴' + (demo ? '（虚构测试数据）' : '') + (publicOnly ? '采购页 ' : '共享工作台 ') + url + '\n');
    if (netbirdPeers) process.stdout.write('NetBird 私网直连，仅已批准的设备 IP 可访问。\n');
    if (proxyOrigin) process.stdout.write('已配置代理来源 '+proxySettings(proxyOrigin).origin+'（外部连通性待验证）\n');
  });
}

if (require.main === module) {
  try { start(); }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}

module.exports = {createServer, verifyWechatSource};

