'use strict';

const {DatabaseSync} = require('node:sqlite');
const {createHash, randomBytes, scryptSync, timingSafeEqual} = require('node:crypto');
const Work = require('../../public-demo/work-core.js');
const Ops = require('../../public-demo/ops-core.js');
const Growth = require('./growth.cjs');
const Wechat = require('./wechat-queue.cjs');
const {openSales} = require('./native-sales.cjs');
const Permissions = require('./permissions.cjs');
const {templates, normalizeImport, code, fault} = require('./imports.cjs');

const sessionLifetime = 12 * 60 * 60 * 1000;
const maxInspectionPhoto = 2 * 1024 * 1024;
const inspectionCheckIn = {space:'work',verb:'create',kind:'inspections'};
const usernamePattern = /^[\p{L}\p{N}_.@-]{2,64}$/u;
const validCredentials = (username, password) => typeof username === 'string' && usernamePattern.test(username)
  && typeof password === 'string' && password.length >= 12 && Buffer.byteLength(password) <= 256;
const hash = value => createHash('sha256').update(value).digest('hex');
const passwordHash = (password, salt) => scryptSync(password, salt, 64);
const plain = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const imported = {customers: 'customers', orders: 'orderList'};
const blankArrays = value => Object.fromEntries(Object.entries(value).map(([key, item]) => [key, Array.isArray(item) ? [] : item]));

function businessCall(action) {
  try { return action(); } catch (error) {
    if (error.status) throw error;
    if (error instanceof TypeError) throw fault('提交的字段类型无效。');
    throw fault(error.message);
  }
}

function applyCommand(state, {space, verb, kind, id, data}) {
  if (typeof kind !== 'string' || (id !== undefined && (typeof id !== 'string' || id.length > 100))) {
    throw fault('业务栏目或业务编号不合法。');
  }
  if (space === 'growth') {
    const changed = Growth.applyCommand(state, {verb, kind, id, data});
    if (changed && verb === 'action' && kind === 'convert-lead') {
      const lead = state.growth.leads.find(item => item.id === id);
      const order = state.work.orderList.find(item => item.id === lead.orderId);
      order.createdBy = state.user.username;
    }
    return changed;
  }
  if (space === 'work') {
    const work = state.work;
    if (verb === 'action') {
      const extra = plain(data) && (kind !== 'plan-order' || Object.hasOwn(data, 'extra')) ? data.extra : data;
      return Work.action(work, kind, id, extra);
    }
    if (!plain(data) || !Object.hasOwn(work, kind) || !Array.isArray(work[kind])) throw fault('提交的业务数据不合法。');
    if (verb === 'create') return Work.create(work, kind, data, {createdBy: state.user.username});
    if (verb === 'edit') return Work.edit(work, kind, id, data);
  }
  if (space === 'aux') {
    const aux = state.aux;
    if (kind === 'points' && verb === 'create' && plain(data)) return Ops.addPoints(aux, data.rows, state.work.farms);
    if (kind === 'documents' && verb === 'create' && plain(data)) return Ops.addDoc(aux, data);
    if (kind === 'documents' && verb === 'action') return Ops.approveDoc(aux, id);
    if (kind === 'alert' && verb === 'action') {
      if (typeof data === 'boolean') aux.alert = data;
      else if (plain(data) && typeof data.enabled === 'boolean') aux.alert = data.enabled;
      else if (data == null) aux.alert = !aux.alert;
      else throw fault('提醒设置须为启用或关闭。');
      return;
    }
  }
  throw fault('这个栏目没有该操作。');
}

function openStore(database, {demo = false, username, password} = {}) {
  const db = new DatabaseSync(database);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    db.exec(
      'CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, mode TEXT NOT NULL, state TEXT NOT NULL);' +
      "CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, salt BLOB NOT NULL, secret BLOB NOT NULL, role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'orderer')));" +
      'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts (username), expires_ms INTEGER NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS imports (source TEXT NOT NULL, kind TEXT NOT NULL, batch TEXT NOT NULL, digest TEXT NOT NULL, actor TEXT NOT NULL, imported_at TEXT NOT NULL, format TEXT NOT NULL, sheet TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (source, kind, batch));' +
      'CREATE TABLE IF NOT EXISTS import_bindings (source TEXT NOT NULL, kind TEXT NOT NULL, external_id TEXT NOT NULL, business_id TEXT NOT NULL, PRIMARY KEY (source, kind, external_id));' +
      'CREATE TABLE IF NOT EXISTS inquiry_keys (key_hash TEXT PRIMARY KEY, digest TEXT NOT NULL, lead_id TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS inspection_photos (inspection_id TEXT PRIMARY KEY, image BLOB NOT NULL);'
    );
    const initial = db.prepare('SELECT mode FROM workspace WHERE id = 1');
    transaction(() => {
      const columns = db.prepare('PRAGMA table_info(accounts)').all();
      if (!columns.some(column => column.name === 'role')) {
        db.exec("ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'orderer'))");
      }
      const accountOptions={
        display_name:"TEXT NOT NULL DEFAULT ''",
        access_json:'TEXT',
        order_scope:"TEXT NOT NULL DEFAULT 'own' CHECK (order_scope IN ('own','company'))",
        delivery_person_id:'TEXT',
        disabled:'INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0,1))',
        access_version:'INTEGER NOT NULL DEFAULT 0'
      };
      for(const [name,definition] of Object.entries(accountOptions)){
        if(!columns.some(column=>column.name===name))db.exec('ALTER TABLE accounts ADD COLUMN '+name+' '+definition);
      }
      const saved = initial.get();
      const account = db.prepare("SELECT username, salt, secret FROM accounts WHERE role = 'admin' LIMIT 1").get();
      const mode = demo ? 'demo' : 'private';
      if (saved && saved.mode !== mode) throw new Error('测试库和真实业务库必须使用不同 SQLite 文件。');
      const supplied = username !== undefined || password !== undefined;
      if (supplied || !account) {
        if (!validCredentials(username, password)) {
          throw new Error('首次配置需要 HJZ_USERNAME 和至少 12 个字符的 HJZ_PASSWORD。');
        }
        if (account) {
          if (username !== account.username || !timingSafeEqual(account.secret, passwordHash(password, account.salt))) {
            throw new Error('启动账号配置与现有工作台不一致。');
          }
        } else {
          const salt = randomBytes(32);
          db.prepare('INSERT INTO accounts (username, salt, secret) VALUES (?, ?, ?)').run(username, salt, passwordHash(password, salt));
        }
      }
      if (!saved) {
        const aux = Ops.fresh();
        const work = Work.fresh(demo ? aux : {});
        const growth = Growth.fresh();
        const state = demo ? {work, aux, growth} : {work: blankArrays(work), aux: blankArrays(aux), growth};
        db.prepare('INSERT INTO workspace (id, revision, mode, state) VALUES (1, 0, ?, ?)').run(mode, JSON.stringify(state));
      }
    });
  } catch (error) {
    db.close();
    throw error;
  }

  let sales;
  try { sales = openSales(db); }
  catch (error) { db.close(); throw error; }
  const workspace = db.prepare('SELECT revision, state FROM workspace WHERE id = 1');
  const save = db.prepare('UPDATE workspace SET revision = ?, state = ? WHERE id = 1');
  const addInspectionPhoto = db.prepare('INSERT INTO inspection_photos (inspection_id, image) VALUES (?, ?)');
  const getInspectionPhoto = db.prepare('SELECT image FROM inspection_photos WHERE inspection_id = ?');
  const priorInquiry = db.prepare('SELECT digest, lead_id FROM inquiry_keys WHERE key_hash = ?');
  const addInquiryKey = db.prepare('INSERT INTO inquiry_keys (key_hash, digest, lead_id) VALUES (?, ?, ?)');
  const account = db.prepare('SELECT username, salt, secret, disabled FROM accounts WHERE username = ?');
  const profileColumns='username, role, display_name, access_json, order_scope, delivery_person_id, disabled, access_version';
  const accountProfile = db.prepare('SELECT '+profileColumns+' FROM accounts WHERE username = ?');
  const listProfiles = db.prepare('SELECT '+profileColumns+' FROM accounts ORDER BY role, username');
  const addOrderer = db.prepare("INSERT INTO accounts (username, salt, secret, role, display_name, access_json, order_scope, delivery_person_id) VALUES (?, ?, ?, 'orderer', ?, ?, ?, ?)");
  const updateProfile=db.prepare('UPDATE accounts SET display_name=?, access_json=?, order_scope=?, delivery_person_id=?, disabled=?, access_version=access_version+1 WHERE username=?');
  const resetPassword=db.prepare('UPDATE accounts SET salt=?, secret=? WHERE username=?');
  const removeAccountSessions=db.prepare('DELETE FROM sessions WHERE username=?');
  const session = db.prepare('SELECT username FROM sessions WHERE token_hash = ? AND expires_ms > ?');
  const addSession = db.prepare('INSERT INTO sessions (token_hash, username, expires_ms) VALUES (?, ?, ?)');
  const recycleSessions = db.prepare('DELETE FROM sessions WHERE expires_ms <= ?');
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const binding = db.prepare('SELECT business_id FROM import_bindings WHERE source = ? AND kind = ? AND external_id = ?');
  const bind = db.prepare('INSERT OR IGNORE INTO import_bindings (source, kind, external_id, business_id) VALUES (?, ?, ?, ?)');
  const batchInfo = db.prepare('SELECT * FROM imports WHERE source = ? AND kind = ? AND batch = ?');
  const batches = db.prepare('SELECT * FROM imports ORDER BY rowid DESC LIMIT 100');
  const batchesForBusiness = db.prepare(
    'SELECT source, external_id FROM import_bindings WHERE kind = ? AND business_id = ? ORDER BY source, external_id'
  );
  const addBatch = db.prepare(
    'INSERT INTO imports (source, kind, batch, digest, actor, imported_at, format, sheet, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function readWorkspace() {
    const {revision, state} = workspace.get();
    const parsed = JSON.parse(state);
    parsed.growth ??= Growth.fresh();
    return {revision, ...parsed};
  }

  function role(username) {
    const profile=typeof username==='string'?accountProfile.get(username):undefined;
    return profile&&!profile.disabled?profile.role:undefined;
  }

  function requireAdmin(username) {
    if (role(username) !== 'admin') throw fault('该操作只对管理员开放。', 403);
  }

  function workspaceFor(username) {
    const profile=typeof username==='string'?accountProfile.get(username):undefined;
    if(!profile||profile.disabled)throw fault('请登录后继续。',401);
    return {...readWorkspace(),user:publicAccount(profile),demo};
  }

  function snapshot(username) {
    return Permissions.project(workspaceFor(username));
  }


  function publicAccount(profile) {
    return {
      username:profile.username,role:profile.role,displayName:profile.display_name,
      access:profile.role==='admin'?{}:profile.access_json===null?{...Permissions.legacy}:JSON.parse(profile.access_json),
      orderScope:profile.order_scope, dispatchScope:profile.delivery_person_id?'assigned':'inherited',
      assignedDriverId:profile.delivery_person_id,disabled:Boolean(profile.disabled),version:profile.access_version
    };
  }

  function employeeSettings(input,state,previousDriver=null,disabled=false) {
    const displayName=input.displayName===undefined?'':input.displayName;
    if(typeof displayName!=='string'||displayName.trim().length>40||/\p{Cc}/u.test(displayName)){
      throw fault('请填写 40 个字符以内的员工姓名。');
    }
    const orderScope=input.orderScope??'own';
    if(!['own','company'].includes(orderScope))throw fault('请核对订单可见范围。');
    const access=input.access===undefined?{...Permissions.legacy}:Permissions.normalizeAccess(input.access);
    const dispatchScope=input.dispatchScope??(previousDriver?'assigned':'inherited');
    if(!['assigned','inherited'].includes(dispatchScope))throw fault('请核对配送任务范围。');
    const requested=dispatchScope==='assigned'?(input.assignedDriverId??previousDriver??'@account'):null;
    let accountDriver=state.work.people.find(person=>person.accountUsername===input.username);
    let assignedDriverId=null;
    if(requested==='@account'){
      accountDriver??=businessCall(()=>Work.create(state.work,'people',{name:input.username.slice(0,40),role:'配送'}));
      accountDriver.accountUsername=input.username;
      assignedDriverId=accountDriver.id;
    }else if(requested!==null){
      const person=state.work.people.find(row=>row.id===requested&&row.role==='配送');
      if(!person||(person.accountUsername&&person.accountUsername!==input.username)){
        throw fault('请选择当前子账号派单，或选用有效的配送员。');
      }
      assignedDriverId=person.id;
    }
    if(accountDriver)accountDriver.deliveryPaused=disabled||!access.dispatch||accountDriver.id!==assignedDriverId;
    return {displayName:displayName.trim(),orderScope,access,assignedDriverId};
  }

  function listAccounts(actor) {
    requireAdmin(actor);
    const drivers=readWorkspace().work.people.filter(person=>person.role==='配送'&&!person.accountUsername).map(({id,name})=>({id,name}));
    return {modules:Permissions.modules,accounts:listProfiles.all().map(publicAccount),drivers};
  }

  function createOrderer(input, actor) {
    requireAdmin(actor);
    if (!plain(input) || !validCredentials(input.username, input.password)) {
      throw fault('账号须为 2 至 64 位有效字符，密码至少 12 个字符。');
    }
    const {username, password} = input;
    return transaction(() => {
      if (accountProfile.get(username)) throw fault('这个账号已存在。', 409);
      const state=readWorkspace();
      const settings=employeeSettings(input,state);
      const salt = randomBytes(32);
      addOrderer.run(username,salt,passwordHash(password,salt),settings.displayName,JSON.stringify(settings.access),settings.orderScope,settings.assignedDriverId);
      persist(state);
      return publicAccount(accountProfile.get(username));
    });
  }

  function updateOrderer(input,actor) {
    requireAdmin(actor);
    if(!plain(input)||typeof input.username!=='string'||!Number.isSafeInteger(input.version)||
       typeof input.disabled!=='boolean'||!Object.hasOwn(input,'access')||!Object.hasOwn(input,'orderScope')){
      throw fault('请核对员工账号设置。');
    }
    const {username,password,disabled}=input;
    if(password!==undefined&&password!==''&&!validCredentials(username,password))throw fault('新密码至少 12 个字符。');
    return transaction(()=>{
      const current=accountProfile.get(username);
      if(!current||current.role!=='orderer')throw fault('只能修改员工子账号。',403);
      if(input.version!==current.access_version)throw fault('账号设置已更新，请刷新后重试。',409);
      const state=readWorkspace();
      const settings=employeeSettings(input,state,current.delivery_person_id,disabled);
      updateProfile.run(settings.displayName,JSON.stringify(settings.access),settings.orderScope,settings.assignedDriverId,Number(disabled),username);
      if(password){
        const salt=randomBytes(32);
        resetPassword.run(salt,passwordHash(password,salt),username);
      }
      if(password||disabled)removeAccountSessions.run(username);
      persist(state);
      return publicAccount(accountProfile.get(username));
    });
  }

  function persist({revision, work, aux, growth}) {
    const nextRevision = revision + 1;
    save.run(nextRevision, JSON.stringify({work, aux, growth}));
    return nextRevision;
  }

  function receiveInquiry(input) {
    const {idempotencyKey, lead} = Growth.normalizeInquiry(input);
    const keyHash = hash(idempotencyKey);
    const digest = hash(JSON.stringify(lead));
    return transaction(() => {
      const prior = priorInquiry.get(keyHash);
      if (prior) {
        if (prior.digest !== digest) throw fault('该提交编号已用于另一份询盘。', 409);
        return {id: prior.lead_id};
      }
      const current = readWorkspace();
      const result = Growth.addInquiry(current.growth, lead);
      addInquiryKey.run(keyHash, digest, result.id);
      persist(current);
      return result;
    });
  }

  function publishDue() {
    return transaction(() => {
      const current = readWorkspace();
      const published = Growth.publishDue(current.growth);
      if (published) persist(current);
      return published;
    });
  }

  function publicContent() {
    return Growth.publicContent(readWorkspace().growth);
  }

  function claimWechat(origin, account) {
    return transaction(() => {
      const current = readWorkspace();
      const {changed, task} = Wechat.claimWechat(current.growth.campaigns, origin, account);
      if (changed) persist(current);
      return task;
    });
  }

  function finishWechat(task, outcome) {
    return transaction(() => {
      const current = readWorkspace();
      if (Wechat.finishWechat(current.growth.campaigns, task, outcome)) persist(current);
    });
  }

  function command(input, username, wechatContext = {}, photo) {
    if (!Number.isSafeInteger(input.revision) || input.revision < 0) throw fault('工作台版本无效，请刷新。');
    return transaction(() => {
      const current = workspaceFor(username);
      Permissions.authorize(current,input);
      if(current.revision!==input.revision&&!Permissions.matchesDeliveryTask(current,input)){
        throw fault('工作台数据已经更新，请刷新表单后再提交。',409);
      }
      const wechatCommand = input.space === 'growth' && input.verb === 'action' &&
        ['schedule-wechat', 'cancel-wechat'].includes(input.kind);
      const changed = businessCall(() => wechatCommand ?
        Wechat.scheduleWechat(current.growth.campaigns, input, wechatContext, username) : applyCommand(current, input));
      if (photo) {
        addInspectionPhoto.run(changed.id, photo);
        changed.hasPhoto = true;
      }
      if (input.space === 'growth' && changed === false) return Permissions.project(current);
      return Permissions.project({...current, revision: persist(current)});
    });
  }

  function authorizeInspectionCheckIn(username) {
    Permissions.authorize(workspaceFor(username), inspectionCheckIn);
  }

  function recordInspectionPhoto({revision, data, image}, username) {
    const maxBase64 = 4 * Math.ceil(maxInspectionPhoto / 3);
    if (typeof image !== 'string' || !image || image.length > maxBase64) throw fault('请添加一张 2 MB 以内的照片。');
    const photo = Buffer.from(image, 'base64');
    if (photo.length < 4 || photo.length > maxInspectionPhoto || photo.toString('base64') !== image ||
        photo[0] !== 0xff || photo[1] !== 0xd8 || photo.at(-2) !== 0xff || photo.at(-1) !== 0xd9) {
      throw fault('照片无法读取，请重新拍照或上传。');
    }
    return command({...inspectionCheckIn, revision, data}, username, {}, photo);
  }

  function inspectionPhoto(id, username) {
    const {user,work} = workspaceFor(username);
    if (!Permissions.canView(user, 'patrol')) throw fault('当前账号无权查看巡查照片。', 403);
    if (!work.inspections.some(item => item.id === id && item.hasPhoto)) throw fault('这条巡查没有照片。', 404);
    const photo = getInspectionPhoto.get(id);
    if (!photo) throw fault('这条巡查没有照片。', 404);
    return photo.image;
  }

  function login(username, password) {
    if (typeof username !== 'string' || !usernamePattern.test(username)
      || typeof password !== 'string' || Buffer.byteLength(password) > 256) return null;
    const user = account.get(username);
    // Check the same password derivation for unknown account names.
    const actual = passwordHash(password, user?.salt ?? Buffer.alloc(32));
    const matches = timingSafeEqual(actual, user?.secret ?? Buffer.alloc(64));
    if (!user || user.disabled || !matches) return null;
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    recycleSessions.run(now);
    addSession.run(hash(token), user.username, now + sessionLifetime);
    return token;
  }

  function authenticated(token) {
    return /^[A-Za-z0-9_-]{43}$/.test(token || '') ? session.get(hash(token), Date.now())?.username : undefined;
  }

  function logout(token) {
    if (/^[A-Za-z0-9_-]{43}$/.test(token || '')) removeSession.run(hash(token));
  }

  function compare(existing, row, kind) {
    if (kind === 'customers') return existing.name === row.name && (!row.channel || existing.channel === row.channel);
    return existing.customer === row.customerCode && existing.date === row.date && existing.item === row.item
      && existing.quantity === row.quantity && existing.unitFen === row.unitFen;
  }

  function planImport(input, state) {
    const {source, kind, batch, rows} = input;
    const digest = hash(JSON.stringify(input));
    const prior = batchInfo.get(source, kind, batch);
    if (prior) {
      if (prior.digest !== digest) throw fault('同一来源和批次号对应了不同内容，请核对原记录或另设批次号。', 409);
      return {prior, digest, result: JSON.parse(prior.result)};
    }
    const collection = imported[kind];
    const planned = rows.map((row, index) => {
      const id = row[templates[kind].business];
      const number = index + 1;
      const link = binding.get(source, kind, row.externalId);
      if (link && link.business_id !== id) throw fault('第 ' + number + ' 条原记录号已经关联其他业务编号。', 409);
      const existing = state.work[collection].find(item => item.id === id);
      if (existing && !compare(existing, row, kind)) {
        throw fault('第 ' + number + ' 条业务编号 ' + id + ' 与工作台已有记录不一致，请核对原单。', 409);
      }
      if (!existing) {
        const values = kind === 'customers'
          ? {id, name: row.name, channel: row.channel || '其他'}
          : {id, customer: row.customerCode, item: row.item, date: row.date, quantity: row.quantity, price: (row.unitFen / 100).toFixed(2)};
        try { businessCall(() => Work.create(state.work, collection, values)); }
        catch (error) { throw fault('第 ' + number + ' 条业务编号 ' + id + '：' + error.message, error.status); }
      }
      return {row: number, externalId: row.externalId, businessId: id, status: existing ? 'unchanged' : 'created', sourceLinkAdded: !link};
    });
    const created = planned.filter(row => row.status === 'created').length;
    const unchanged = planned.length - created;
    return {digest, result: {
      source, kind, batch, rows: planned, received: planned.length, created, unchanged,
      alreadyRecorded: unchanged, sourceLinksAdded: planned.filter(row => row.sourceLinkAdded).length
    }};
  }

  function preview(body, username) {
    requireAdmin(username);
    const input = normalizeImport(body);
    const state = snapshot(username);
    const plan = planImport(input, state);
    return {...plan.result, replayed: Boolean(plan.prior), committed: false, revision: state.revision};
  }

  function commit(body, username, {format, sheet = ''}) {
    requireAdmin(username);
    const input = normalizeImport(body);
    const {source, kind, batch} = input;
    return transaction(() => {
      const state = snapshot(username);
      const plan = planImport(input, state);
      if (plan.prior) return {...plan.result, replayed: true, committed: true, revision: state.revision};
      for (const row of plan.result.rows) bind.run(source, kind, row.externalId, row.businessId);
      addBatch.run(source, kind, batch, plan.digest, username, new Date().toISOString(), format, sheet, JSON.stringify(plan.result));
      return {...plan.result, replayed: false, committed: true, revision: persist(state)};
    });
  }

  function history(query) {
    const source = query.get('source'), kind = query.get('kind'), batch = query.get('batch');
    if (source !== null || kind !== null || batch !== null) {
      if (!Object.hasOwn(templates, kind)) throw fault('无效的导入栏目。');
      const item = batchInfo.get(code(source, '来源系统'), kind, code(batch, '批次号'));
      if (!item) throw fault('没有这条导入批次。', 404);
      const summary = batchSummary(item);
      return {items: [summary], rows: JSON.parse(item.result).rows};
    }
    return {items: batches.all().map(batchSummary)};
  }

  function batchSummary(item) {
    const {rows, ...counts} = JSON.parse(item.result);
    const query = new URLSearchParams({source: item.source, kind: item.kind, batch: item.batch});
    return {...counts, actor: item.actor, importedAt: item.imported_at, format: item.format, sheet: item.sheet,
      traceUrl: '/api/imports/history?' + query.toString()};
  }

  function trace(query) {
    const kind = query.get('kind');
    if (!Object.hasOwn(templates, kind)) throw fault('无效的导入栏目。');
    const id = code(query.get('id'), '业务编号').toUpperCase();
    return {items: batchesForBusiness.all(kind, id).map(row => ({source: row.source, externalId: row.external_id}))};
  }

  function salesView(username,orderId) {
    requireAdmin(username);
    const current=readWorkspace();
    return {revision:current.revision,...sales.dashboard(current.work,orderId)};
  }

  function salesChange(input,username,operation) {
    requireAdmin(username);
    return transaction(() => {
      const current=readWorkspace();
      if(input?.revision!==current.revision)throw fault('工作台已有更新，请刷新订单后再处理。',409);
      let result;
      if(operation==='offer'){sales.offer(input);result={changed:true};}
      else if(operation==='stock'){sales.setStock(input,username);result={changed:true};}
      else result=businessCall(() => sales.act(input,current.work,username));
      return {...result,revision:result.changed?persist(current):current.revision};
    });
  }
  function submitShop(input) {
    return transaction(() => sales.submit(input));
  }

  return {
    snapshot, command, login, authenticated, logout, role, listAccounts, createOrderer, updateOrderer, preview, commit, history, trace,
    salesView,salesChange,submitShop,shopCatalog:() => sales.catalog(),
    shopStatus:id=>sales.buyerStatus(id,readWorkspace().work),
    receiveInquiry, publishDue, publicContent, claimWechat, finishWechat,
    authorizeInspectionCheckIn, recordInspectionPhoto, inspectionPhoto, close: () => db.close()
  };
}

module.exports = {openStore, sessionLifetime, maxInspectionPhoto};

