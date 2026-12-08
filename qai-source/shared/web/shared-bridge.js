(() => {
'use strict';
const initial = document.getElementById('hjz-shared-snapshot');
const listeners = new Set();
let snapshot = JSON.parse(initial.textContent);
let clockOffset = Number.isFinite(snapshot.serverTime) ? snapshot.serverTime - Date.now() : 0;
initial.remove();
let pending = false;
document.getElementById('hjz-test').hidden=!snapshot.demo;
document.getElementById('hjz-sales').hidden=snapshot.user.role!=='admin';
document.getElementById('hjz-user').textContent=snapshot.user.displayName||snapshot.user.username;
const status = message => window.say ? window.say(message) : undefined;

function accept(next) {
  if (!Number.isInteger(next?.revision) || next.revision < snapshot.revision) return;
  if (Number.isFinite(next.serverTime)) clockOffset = next.serverTime - Date.now();
  if (next.revision === snapshot.revision) return;
  if(next.user.version!==snapshot.user.version){
    const detail=document.getElementById('detail');
    if(detail.open)detail.close();
    document.getElementById('detail-body').replaceChildren();
  }
  snapshot = next;
  document.getElementById('hjz-user').textContent=snapshot.user.displayName||snapshot.user.username;
  for (const listen of listeners) listen(snapshot);
}

async function request(path, data) {
  const response = await fetch(path, {
    credentials:'same-origin', cache:'no-store',
    ...(data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {})
  });
  if (response.status === 401) location.replace('/login');
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.message || (typeof result.error === 'string' && result.error) || '连接工作台失败，请稍后重试。');
    error.status = response.status;
    throw error;
  }
  return result;
}

async function refresh() {
  if (pending) return;
  accept(await request('/api/workspace'));
}

async function save(path, data, revision) {
  if (pending) throw Error('正在保存，请稍候。');
  pending = true;
  try {
    const result = await request(path, {...data,revision});
    accept(result);
    return result;
  } catch (error) {
    if (error.status !== 409) throw error;
    try { accept(await request('/api/workspace')); } catch {}
    if (snapshot.revision === revision) throw error;
    throw Error('数据已在另一台设备更新。请记下未提交内容，关闭后重新打开记录核对。');
  } finally {
    pending = false;
  }
}

window.HJZShared = {
  get snapshot(){return snapshot;},
  subscribe(listener){listeners.add(listener);},
  refresh,
  now: () => new Date(Date.now() + clockOffset),
  send: (command, revision = snapshot.revision) => save('/api/workspace/command', command, revision),
  checkIn: (data, image, revision) => save('/api/inspections/check-in', {data,image}, revision)
};
const refreshQuietly = () => { if (!document.hidden) refresh().catch(() => {}); };
document.addEventListener('visibilitychange',refreshQuietly);
window.addEventListener('focus',refreshQuietly);
setInterval(refreshQuietly,5000);
document.getElementById('hjz-refresh').addEventListener('click',async () => {
  try { await refresh(); status('已刷新共享账套。'); } catch (error) {status(error.message);}
});
document.getElementById('hjz-logout').addEventListener('click',async () => {
  try {await request('/api/session/logout',{}); location.replace('/login');} catch(error){status(error.message);}
});
})();