'use strict';

// Canonical ingress fields for the local integration test account.
// Source-specific status and unit conversions belong in a reviewed mapping.
const specs = {
  customers: {
    keys: ['externalId','customerCode','name'],
    labels: ['原记录号','客户编码','客户名称'],
    business: 'customerCode'
  },
  orders: {
    keys: ['externalId','orderCode','customerCode','amountFen'],
    labels: ['原记录号','订单编号','客户编码','订单金额分'],
    business: 'orderCode'
  },
  deliveries: {
    keys: ['externalId','deliveryCode','orderCode','signedAmountFen','proof','lotCode'],
    labels: ['原记录号','签收单号','订单编号','实际签收金额分','签收凭据','蛋品批号（可空）'],
    business: 'deliveryCode'
  },
  receipts: {
    keys: ['externalId','receiptCode','orderCode','receivedFen'],
    labels: ['原记录号','统一回款凭据号','订单编号','回款金额分'],
    business: 'receiptCode'
  },
  flocks: {
    keys: ['externalId','batchCode','farmCode','placedOn','placedCount'],
    labels: ['原记录号','鸡群批次号','场区编号','入栏日期','入栏只数'],
    business: 'batchCode'
  },
  inspections: {
    keys: ['externalId','inspectionCode','farmCode','batchCode','date','inspectorCode','finding'],
    labels: ['原记录号','巡查单号','场区编号','鸡群批次号','日期','巡查人员编号','巡查记录'],
    business: 'inspectionCode'
  },
  agreements: {
    keys: ['externalId','agreementVersionCode','counterpartyCode','effectiveOn','sourceRef'],
    labels: ['原记录号','协议版本号','合作方编号','生效日期','原件索引'],
    business: 'agreementVersionCode'
  },
  members: {
    keys: ['externalId','memberCode','displayName','roleHint'],
    labels: ['原记录号','人员编号','显示名称','原岗位'],
    business: 'memberCode'
  },
  farmReports: {
    keys: ['externalId','reportCode','farmCode','batchCode','date','eggs','feedGrams'],
    labels: ['原记录号','日报编号','场区编号','鸡群批次号','日期','产蛋枚数','用料克数'],
    business: 'reportCode'
  },
  stock: {
    keys: ['externalId','stockCode','reportCode','lotCode','quantityEggs'],
    labels: ['原记录号','入库单号','日报编号','蛋品批号','入库枚数'],
    business: 'stockCode'
  },
  documents: {
    keys: ['externalId','docVersionCode','title','sourceRef','body'],
    labels: ['原记录号','资料版本号','资料标题','来源编号','资料正文'],
    business: 'docVersionCode'
  }
};
const numbers=new Map([
  ['amountFen',1],['signedAmountFen',1],['receivedFen',1],
  ['eggs',0],['feedGrams',0],['quantityEggs',1],['placedCount',1]
]);
function fault(message,status=400){
  const error=new Error(message);
  error.status=status;
  return error;
}
function string(value, label, max=80){
  if(typeof value !== 'string'||!value.trim()||value.trim().length>max)
    throw fault(label+'不能为空或超出长度。');
  return value.trim();
}
function code(value,label){
  const result=string(value,label,72);
  if(!/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(result))throw fault(label+'只能含编号常用字符。');
  return result;
}
function trimCell(value){
  return value.trim();
}
function csvRows(raw){
  if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>460000)throw fault('需要不超过 460 KB 的 UTF‑8 CSV。');
  const text=raw.replace(/^\uFEFF/,'');
  let row=[],field='',state='start';
  const result=[];
  function endField(){row.push(trimCell(field));field='';state='start';}
  function endRow(){endField();if(row.some(v=>v!==''))result.push(row);row=[];}
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(state==='quoted'){
      if(c==='"'&&text[i+1]==='"'){field+='"';i++;}
      else if(c==='"') state='after';
      else field+=c;
      continue;
    }
    if(c===','){endField();continue;}
    if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;endRow();continue;}
    if(state==='after')throw fault('CSV 在引号结束后有多余字符。');
    if(c==='"'){if(state!=='start')throw fault('CSV 的引号位置有误。');state='quoted';continue;}
    state='value';field+=c;
  }
  if(state==='quoted')throw fault('CSV 有未闭合引号。');
  if(field!==''||row.length||state==='after')endRow();
  return result;
}
function normalizeRows(input,spec){
  const viaCsv=input.format==='csv';
  let rows=input.items;
  if(viaCsv){
    const [header,...data]=csvRows(input.csv);
    const canonical=header?.join(',')===spec.keys.join(',');
    const chinese=header?.join(',')===spec.labels.join(',');
    if(!canonical&&!chinese)throw fault('CSV 表头应为：'+spec.labels.join(','));
    rows=data.map((cells,i)=>{
      if(cells.length!==spec.keys.length)throw fault('CSV 第 '+(i+2)+' 行列数不匹配。');
      return Object.fromEntries(spec.keys.map((k,j)=>[k,cells[j]]));
    });
  }else if(input.format!=='json')throw fault('format 必须是 json 或 csv。');
  if(!Array.isArray(rows)||rows.length===0||rows.length>500)throw fault('每批需 1 至 500 条记录。');
  const seen=new Set();
  return rows.map((row,index)=>{
    try{
      if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!spec.keys.includes(k)))throw fault('字段与接口模板不符。');
      const record={};
      for(const k of spec.keys){
        const value=row[k];
        if(k==='lotCode'&&spec.business==='deliveryCode'&&(value===undefined||value===''))record[k]='';
        else if(numbers.has(k)){
          const n=viaCsv&&typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;
          if(!Number.isSafeInteger(n)||n<numbers.get(k)||n>1000000000000)throw fault(k+' 需用合法整数，金额单位为分。');
          record[k]=n;
        }else if(['date','placedOn','effectiveOn'].includes(k)){
          if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))throw fault('日期需为 YYYY-MM-DD。');
          const d=new Date(value+'T00:00:00Z');
          if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==value)throw fault('日期不存在。');
          record[k]=value;
        }else if(['name','title','proof','body','displayName','roleHint','finding'].includes(k))record[k]=string(value,k,k==='body'?15000:180);
        else record[k]=code(value,k);
      }
      if(seen.has(record.externalId))throw fault('同一批次出现重复原记录号。');
      seen.add(record.externalId);
      return record;
    }catch(e){throw fault('第 '+(index+1)+' 条：'+e.message,e.status||400);}
  });
}
function normalize(input){
  const kind=input.kind;
  if(typeof kind!=='string'||!Object.hasOwn(specs,kind))throw fault('未识别的数据通道。');
  return {kind,source:code(input.source,'来源系统'),batch:code(input.batch,'批次号'),rows:normalizeRows(input,specs[kind])};
}
module.exports={specs,fault,normalize,code};