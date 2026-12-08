'use strict';

const path = require('node:path');
const {execFile} = require('node:child_process');
const {specs, normalize, fault, code} = require('../../integration/schema.cjs');

const templates = {
  customers: {
    keys: [...specs.customers.keys, 'channel'],
    labels: [...specs.customers.labels, '客户类型（可空）'],
    business: 'customerCode',
    example: ['CRM-001', 'KH-1001', '示例客户', '团餐'],
    note: '客户类型可省略，新增且未填写时显示为其他。可选团餐、批发、零售、电商、其他。'
  },
  orders: {
    keys: [...specs.orders.keys, 'quantity', 'unitFen', 'item', 'date'],
    labels: [...specs.orders.labels, '订货数量', '单价分', '商品', '订单日期'],
    business: 'orderCode',
    example: ['ERP-001', 'DD-1001', 'KH-1001', 9000, 100, 90, '鲜蛋', '2026-12-06'],
    note: '客户编码须已存在。数量乘单价须等于总金额，金额单位用分。商品填鲜蛋或土鸡。日期为 YYYY-MM-DD 文本。'
  }
};
const missingOrderFields = '旧订单表需要补齐订货数量、单价分、商品、订单日期，然后重新导入。';
const channels = new Set(['团餐', '批发', '零售', '电商', '其他']);
const products = new Set(['鲜蛋', '土鸡']);
const codeFields = new Set(['customerCode', 'orderCode']);

function decodeCsv(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 460000) {
    throw fault('请使用不超过 460 KB 的 UTF-8 CSV。');
  }
  const source = raw.replace(/^\uFEFF/, '');
  let row = [], field = '', state = 'start';
  const rows = [];
  const endField = () => { row.push(field.trim()); field = ''; state = 'start'; };
  const endRow = () => { endField(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (state === 'quoted') {
      if (c === '"' && source[i + 1] === '"') { field += c; i++; }
      else if (c === '"') state = 'closed';
      else field += c;
      continue;
    }
    if (c === ',') { endField(); continue; }
    if (c === '\r' || c === '\n') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      endRow();
      continue;
    }
    if (state === 'closed' || (c === '"' && state !== 'start')) throw fault('CSV 引号格式不正确。');
    if (c === '"') state = 'quoted';
    else { state = 'value'; field += c; }
  }
  if (state === 'quoted') throw fault('CSV 有未闭合引号。');
  if (field || row.length || state === 'closed') endRow();
  return rows;
}

function csvItems(kind, raw) {
  const [header, ...rows] = decodeCsv(raw);
  const spec = templates[kind];
  const canonical = new Map(spec.keys.map(key => [key, key]));
  const localized = new Map(spec.labels.map((label, i) => [label, spec.keys[i]]));
  if (kind === 'customers') localized.set('客户类型', 'channel');
  const keys = header?.map(label => canonical.get(label) || localized.get(label));
  if (!keys?.length || keys.some(key => !key) || new Set(keys).size !== keys.length
    || specs[kind].keys.some(key => !keys.includes(key))) {
    throw fault('表头应包含：' + spec.labels.join('、') + '。');
  }
  if (kind === 'orders' && spec.keys.some(key => !keys.includes(key))) throw fault(missingOrderFields);
  return rows.map((cells, i) => {
    if (cells.length !== keys.length) throw fault('第 ' + (i + 1) + ' 条记录列数与表头不符。');
    return Object.fromEntries(keys.map((key, j) => [key, cells[j]]));
  });
}

function number(value, max, viaCsv, label) {
  const result = viaCsv && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(result) || result < 1 || result > max) {
    throw fault(label + '须为 1 至 ' + max + ' 的整数。');
  }
  return result;
}

function businessCode(value, label) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,35}$/.test(value)) {
    throw fault(label + '须使用不超过 36 位的字母、数字、短横线或下划线。');
  }
  return value.toUpperCase();
}

function normalizeImport(input) {
  const {kind} = input;
  if (!Object.hasOwn(templates, kind)) throw fault('请选择客户或订单导入。');
  if (!['csv', 'json'].includes(input.format)) throw fault('请使用 Excel、CSV 或 JSON。');
  const viaCsv = input.format === 'csv';
  const items = viaCsv ? csvItems(kind, input.csv) : input.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 500) {
    throw fault('每批需 1 至 500 条记录。');
  }
  const spec = specs[kind];
  const base = items.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)
      || Object.keys(row).some(key => !templates[kind].keys.includes(key))) {
      throw fault('第 ' + (index + 1) + ' 条字段与导入模板不符。');
    }
    const record = Object.fromEntries(spec.keys.map(key => [key, row[key]]));
    if (viaCsv && kind === 'orders') record.amountFen = /^\d+$/.test(record.amountFen) ? Number(record.amountFen) : record.amountFen;
    return record;
  });
  const normalized = normalize({kind, source: input.source, batch: input.batch, format: 'json', items: base});
  normalized.rows = normalized.rows.map((record, index) => {
    const inputRow = items[index];
    try {
      for (const key of spec.keys) {
        if (codeFields.has(key)) record[key] = businessCode(record[key], key === 'customerCode' ? '客户编码' : '订单编号');
      }
      if (kind === 'customers') {
        const channel = typeof inputRow.channel === 'string' ? inputRow.channel.trim() : inputRow.channel;
        if (channel != null && channel !== '' && !channels.has(channel)) throw fault('客户类型无效。');
        return {...record, channel: channel || ''};
      }
      if (['quantity', 'unitFen', 'date', 'item'].some(key => inputRow[key] == null || inputRow[key] === '')) {
        throw fault(missingOrderFields);
      }
      const quantity = number(inputRow.quantity, 200000, viaCsv, '订货数量');
      const unitFen = number(inputRow.unitFen, 100000000, viaCsv, '单价分');
      if (quantity * unitFen !== record.amountFen) throw fault('订单总额与数量乘单价不一致。');
      const item = inputRow.item, date = inputRow.date;
      if (!products.has(item)) throw fault('商品须为鲜蛋或土鸡。');
      const day = typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) ? new Date(date+'T00:00:00Z') : null;
      if (!day || !Number.isFinite(day.valueOf()) || day.toISOString().slice(0,10) !== date) {
        throw fault('日期请保存为有效的 YYYY-MM-DD 文本。');
      }
      return {...record, quantity, unitFen, item, date};
    } catch (error) {
      throw fault('第 ' + (index + 1) + ' 条：' + error.message);
    }
  });
  return normalized;
}

function convertWorkbook(input, python) {
  if (input.format !== 'xlsx') return Promise.resolve(input);
  const data = input.workbook;
  if (typeof data !== 'string' || data.length > 2700000 || data.length % 4
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw fault('请上传不超过 2 MB 的 XLSX。');
  }
  const sheet = input.sheet;
  if (sheet !== undefined && (typeof sheet !== 'string' || sheet.length > 31 || sheet.includes('\0'))) {
    throw fault('工作表名称不合法。');
  }
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > 2000000) throw fault('请上传不超过 2 MB 的 XLSX。');
  const params = ['-I', '-B', path.join(__dirname, '../../integration/xlsx_to_csv.py')];
  if (sheet) params.push('--sheet=' + sheet);
  return new Promise((resolve, reject) => {
    const child = execFile(python, params, {encoding: 'utf8', timeout: 8000, maxBuffer: 600000, windowsHide: true},
      (error, stdout, stderr) => {
        if (error) {
          reject(fault(error.code === 2 && stderr.trim() ? stderr.trim() : '无法读取这个 Excel 文件。'));
          return;
        }
        resolve({...input, format: 'csv', csv: stdout});
      });
    child.stdin.on('error', () => {});
    child.stdin.end(bytes);
  });
}

module.exports = {templates, normalizeImport, convertWorkbook, code, fault};

