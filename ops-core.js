(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FarmOps = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const farms = [
    {id:'F01',name:'测试一场',owner:'农户甲',batch:'JC-01'},
    {id:'F02',name:'测试二场',owner:'农户乙',batch:'JC-02'},
    {id:'F03',name:'测试三场',owner:'农户丙',batch:'JC-03'}
  ];
  const drivers = [{id:'Y01',name:'配送甲'},{id:'Y02',name:'配送乙'},{id:'Y03',name:'配送丙'}];
  const modes = ['ONVIF','录像机接口','厂商云','待确认'];
  const sampleDay = '2026-12-06';
  const number = (n,min,max)=>Number.isInteger(n) && n>=min && n<=max;
  function requireText(value,max=80) {
    if(typeof value!=='string' || !value.trim() || value.trim().length>max) throw new Error('请核对必填项目和长度。');
    return value.trim();
  }
  function farm(id){
    const value=farms.find(x=>x.id===id);
    if(!value) throw new Error('场区不存在。');
    return value;
  }
  function fresh(){
    return {
      points:[
        {id:'A01',farm:'F01',name:'一号鸡舍入口',model:'待核型号',mode:'待确认',status:'待核接口'},
        {id:'A02',farm:'F01',name:'集蛋间',model:'待核型号',mode:'录像机接口',status:'待核接口'},
        {id:'B01',farm:'F02',name:'二号鸡舍入口',model:'待核型号',mode:'厂商云',status:'待核接口'}
      ],
      reports:[{farm:'F02',day:sampleDay,eggs:1700,feed:240,loss:0,status:'已审核',submittedBy:'农户乙',reviewedBy:'场长测试账号'}],
      stock:[], shipments:[], receipts:[], settlement:null, alert:false, follow:false,
      docs:[{id:'DOC-001',title:'交付签收指引',category:'订单交付',source:'测试资料',body:'按交货任务核对件数与批号。签收前核实实到数量，并登记签收人和凭据编号。',status:'已发布',version:1}]
    };
  }
  function addPoints(s, rows, farmList = farms) {
    if(!Array.isArray(rows)||!number(rows.length,1,500)) throw new Error('每批请导入 1 至 500 个点位。');
    const seen = new Set(s.points.map(x=>x.id));
    const mapped = rows.map((r,i)=>{
      const id=requireText(r.id,24).toUpperCase();
      if(!/^[A-Z0-9][A-Z0-9_-]{0,23}$/.test(id)) throw new Error('第 '+(i+1)+' 行点位编号请用字母、数字、下划线或短横线。');
      if(seen.has(id)) throw new Error('点位编号 '+id+' 已存在。');
      seen.add(id);
      if(!modes.includes(r.mode)) throw new Error('第 '+(i+1)+' 行接入方式不在清单中。');
      const pointFarm=farmList.find(x=>x.id===r.farm);
      if(!pointFarm)throw new Error('第 '+(i+1)+' 行场区不存在，请先在鸡群批次中登记。');
      return {id, farm:pointFarm.id,name:requireText(r.name,40),model:requireText(r.model,60),mode:r.mode,status:'待核接口'};
    });
    s.points.push(...mapped);
    return {created:mapped.length,total:s.points.length};
  }
  function parsePointCsv(text){
    if(typeof text!=='string'||text.length>240000) throw new Error('CSV 文件超出大小限制。');
    const rows=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    const header='点位编号,场区编号,点位名称,设备型号,接入方式';
    if(rows.shift()!==header) throw new Error('CSV 表头需为：'+header);
    return rows.filter(x=>x.trim()).map((line,i)=>{
      const parts=line.split(',').map(v=>v.trim());
      if(parts.length!==5||line.includes('"')) throw new Error('第 '+(i+2)+' 行格式有误。请用模板，字段内不要使用英文逗号或换行。');
      return {id:parts[0],farm:parts[1],name:parts[2],model:parts[3],mode:parts[4]};
    });
  }
  function submitReport(s,r){
    const owner=farm(r.farm);
    if(r.day!==sampleDay) throw new Error('本测试按 12 月 6 日录入。');
    if(!number(r.eggs,0,4500)||!number(r.feed,0,2000)||!number(r.loss,0,4500)) throw new Error('请核对产蛋、用料和死亡数量。');
    if(s.reports.some(x=>x.farm===r.farm&&x.day===r.day)) throw new Error('该场当天已有日报。');
    s.reports.push({farm:r.farm,day:r.day,eggs:r.eggs,feed:r.feed,loss:r.loss,status:'待审核',submittedBy:owner.owner});
  }
  function reviewReport(s,id){
    const report=s.reports.find(x=>x.farm===id&&x.day===sampleDay);
    if(!report||report.status!=='待审核') throw new Error('没有待审核的日报。');
    report.status='已审核'; report.reviewedBy='场长测试账号';
  }
  function summary(s){
    const rows=farms.map(f=>({...f,report:s.reports.find(r=>r.farm===f.id&&r.day===sampleDay)}));
    const confirmed=rows.filter(x=>x.report?.status==='已审核');
    return {rows, confirmed:confirmed.length, submitted:rows.filter(x=>x.report).length,
      eggs:confirmed.reduce((n,x)=>n+x.report.eggs,0),feed:confirmed.reduce((n,x)=>n+x.report.feed,0),loss:confirmed.reduce((n,x)=>n+x.report.loss,0)};
  }
  function receive(s,r){
    const report=s.reports.find(x=>x.farm===r.farm&&x.day===sampleDay&&x.status==='已审核');
    if(!report) throw new Error('分拣入库需要已审核的农户日报。');
    if(s.stock.some(x=>x.farm===r.farm)) throw new Error('该日报已入库。');
    if(!number(r.rejects,0,report.eggs)) throw new Error('扣除数量不能超过日报产蛋数。');
    const lot={id:'DP-'+r.farm,farm:r.farm,quantity:report.eggs-r.rejects,rejects:r.rejects};
    s.stock.push(lot); return lot;
  }
  function stockLeft(s,id){
    const lot=s.stock.find(x=>x.id===id);
    return lot?lot.quantity-s.shipments.filter(x=>x.lot===id).reduce((n,x)=>n+x.quantity,0):0;
  }
  function shipment(s,r){
    if(!drivers.some(x=>x.id===r.driver)) throw new Error('请选择配送员。');
    const assigned=s.shipments.reduce((n,x)=>n+x.quantity,0);
    if(!number(r.quantity,1,1200-assigned)) throw new Error('拆单数量超过订单未分配数量。');
    if(stockLeft(s,r.lot)<r.quantity) throw new Error('该批次可用库存不足。');
    const item={id:'TH-'+String(s.shipments.length+1).padStart(2,'0'),driver:r.driver,lot:r.lot,quantity:r.quantity,status:'待出库'};
    s.shipments.push(item); return item;
  }
  function advance(s,id,target,proof){
    const item=s.shipments.find(x=>x.id===id);
    if(!item || !((item.status==='待出库'&&target==='已出库')||(item.status==='已出库'&&target==='已签收'))) throw new Error('该交付任务不能重复办理或跳步。');
    if(target==='已签收') item.proof=requireText(proof,40);
    item.status=target;
  }
  function finance(s){
    const delivered=s.shipments.filter(x=>x.status==='已签收').reduce((n,x)=>n+x.quantity,0);
    const receivable=delivered*90;
    const collected=s.receipts.reduce((n,r)=>n+r.fen,0);
    return {delivered,receivable,collected,due:receivable-collected};
  }
  function receipt(s,r){
    const totals=finance(s);
    const id=requireText(r.id,40);
    if(s.receipts.some(x=>x.id===id)) throw new Error('这个收款凭据已经登记。');
    if(!number(r.fen,1,totals.due)) throw new Error('收款金额须大于零，且不能超过当前应收余额。');
    s.receipts.push({id,fen:r.fen});
  }
  function settle(s,r){
    const x=finance(s);
    if(s.settlement) throw new Error('这笔订单已有分账草案。');
    if(x.delivered!==1200||x.due!==0) throw new Error('本测试须整单签收并结清回款后才生成分账。');
    if(!number(r.costFen,0,x.collected)) throw new Error('请核对成本金额，不超过实收。');
    const profit=x.collected-r.costFen;
    const company=Math.floor(profit*30/100);
    const grower=Math.floor(profit*50/100);
    s.settlement={cost:r.costFen,profit,company,grower,village:profit-company-grower,status:'待三方签认'};
    return s.settlement;
  }
  function addDoc(s,r){
    const title=requireText(r.title,70),category=requireText(r.category,30);
    const source=requireText(r.source,80),body=requireText(r.body,1500);
    const versions=s.docs.filter(x=>x.title===title);
    if(versions.some(x=>x.status==='待审核')) throw new Error('同名资料已有待审核版本。');
    const doc={id:'DOC-'+String(s.docs.length+1).padStart(3,'0'),title,category,source,body,status:'待审核',version:Math.max(0,...versions.map(x=>x.version))+1};
    s.docs.push(doc); return doc;
  }
  function approveDoc(s,id){
    const doc=s.docs.find(x=>x.id===id);
    if(!doc||doc.status!=='待审核') throw new Error('没有待审核的这版资料。');
    for(const earlier of s.docs) if(earlier.title===doc.title&&earlier.status==='已发布') earlier.status='已归档';
    doc.status='已发布';
  }
  function searchDocs(s,query){
    const term=String(query||'').trim().toLowerCase();
    return s.docs.filter(d=>d.status==='已发布'&&[d.title,d.category,d.source,d.body].join(' ').toLowerCase().includes(term));
  }
  return {farms,drivers,modes,sampleDay,fresh,addPoints,parsePointCsv,submitReport,reviewReport,summary,receive,stockLeft,shipment,advance,finance,receipt,settle,addDoc,approveDoc,searchDocs};
});