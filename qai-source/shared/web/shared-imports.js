'use strict';

const byId = id => document.getElementById(id);
const form = byId('import-form');
const feedback = byId('import-feedback');
const preview = byId('import-preview');
const done = byId('import-done');
const commitButton = byId('commit-import');
const nameOf = {customers:'客户',orders:'订单'};
let templates;
let checked = null;
let generation = 0;
let busy = false;

async function request(path, data) {
  const response = await fetch('/api/imports/' + path, {
    credentials:'same-origin',cache:'no-store',
    ...(data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {})
  });
  if (response.status === 401) location.replace('/login');
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(result.message || (typeof result.error === 'string' && result.error) || '导入服务暂时不可用。');
  return result;
}

function message(text = '') {
  feedback.textContent = text;
  feedback.hidden = !text;
}

function invalidatePreview() {
  generation += 1;
  checked = null;
  preview.hidden = true;
  done.hidden = true;
  message();
}

function setBusy(value) {
  busy = value;
  byId('preview-button').disabled = value;
  commitButton.disabled = value;
}

function workbookBase64(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error('读取 Excel 文件失败。'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}

async function loadHistory() {
  const history = byId('import-history');
  const {items} = await request('history');
  const rows = items.map(record => {
    const li = document.createElement('li');
    li.textContent = [nameOf[record.kind],record.source,record.batch,'新增 '+record.created+' 条','已存在 '+record.unchanged+' 条'].join(' · ');
    return li;
  });
  history.replaceChildren(...rows);
  if (!rows.length) history.textContent = '暂无导入记录。';
}

form.addEventListener('input', invalidatePreview);
form.addEventListener('change', () => {invalidatePreview(); showTemplateNote();});

function showTemplateNote() {
  byId('template-guide').textContent = templates?.[form.elements.kind.value]?.note || '';
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  invalidatePreview();
  const token = generation;
  const {kind,source,batch,sheet,file} = Object.fromEntries(new FormData(form));
  setBusy(true);
  try {
    if (file.size > 3_000_000) throw Error('文件超过 3 MB，请拆成几批导入。');
    const xlsx = file.name.toLowerCase().endsWith('.xlsx');
    if (!xlsx && !file.name.toLowerCase().endsWith('.csv')) throw Error('请选择 .xlsx 或 .csv 文件。');
    const data = {kind,source:source.trim(),batch:batch.trim(),format:xlsx?'xlsx':'csv'};
    if (xlsx) {
      data.workbook = await workbookBase64(file);
      if (sheet.trim()) data.sheet = sheet.trim();
    } else {
      data.csv = await file.text();
    }
    const result = await request('preview',data);
    if (generation !== token) return;
    checked = data;
    byId('preview-summary').textContent = '可新增 '+result.created+' 条，已存在 '+result.unchanged+' 条。';
    byId('preview-rows').replaceChildren(...(result.rows || []).slice(0,10).map(row => {
      const li = document.createElement('li');
      li.textContent = [row.businessId || row.externalId,row.name,row.customerCode,row.item,row.quantity].filter(Boolean).join(' · ');
      return li;
    }).filter(li => li.textContent));
    preview.hidden = false;
  } catch (error) {
    if (generation === token) message(error.message);
  } finally {
    setBusy(false);
  }
});

commitButton.addEventListener('click',async () => {
  if (!checked || busy) return;
  const data = checked;
  const token = generation;
  setBusy(true);
  try {
    const result = await request('commit',data);
    if (generation === token) {
      invalidatePreview();
      const link = document.createElement('a');
      link.href = data.kind === 'customers' ? '/workbench#clients' : '/workbench#orders';
      link.textContent = '去'+(data.kind === 'customers' ? '客户管理' : '订单交付');
      done.replaceChildren(document.createTextNode(result.replayed
        ? '该批已处理，本次未新增。 '
        : '已导入 '+result.created+' 条，保留已有 '+result.unchanged+' 条。 '),link);
      done.hidden = false;
    }
    await loadHistory();
  } catch(error) {
    if (generation === token || !done.hidden) message(error.message);
  } finally {
    setBusy(false);
  }
});

byId('download-template').addEventListener('click',() => {
  const kind = form.elements.kind.value;
  const schema = templates?.[kind];
  if (!schema) return;
  const labels = Array.isArray(schema.labels) ? schema.labels : schema.keys.map(key => schema.labels?.[key] || key);
  const url = URL.createObjectURL(new Blob(['\ufeff'+labels.join(',')+'\r\n'],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href=url;
  link.download='胡家嘴'+nameOf[kind]+'导入模板.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});

Promise.all([
  request('templates').then(result => {templates=result;showTemplateNote();byId('download-template').disabled=false;}),
  loadHistory()
]).catch(error => message(error.message));