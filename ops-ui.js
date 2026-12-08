'use strict';
const ops = window.FarmOps;
const sharedOps = window.HJZShared;
const opsKey = 'hujiazui-test-v3';
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let book;
if(sharedOps){
  book=sharedOps.snapshot.aux;
  sharedOps.subscribe(snapshot=>{book=snapshot.aux;});
}else try {
  const saved = JSON.parse(localStorage.getItem(opsKey));
  book = saved?.version===3?saved.book:ops.fresh();
} catch {book=ops.fresh();}
let qPoint = '';
let pointPage = 0;
let qDoc = '';
const cameraPageSize = 10;
const opts = (rows,selected) => rows.map(([id,name])=>'<option value="'+escapeText(id)+'"'+(id===selected?' selected':'')+'>'+escapeText(name)+'</option>').join('');
const farmList=()=>sharedOps?sharedOps.snapshot.work.farms:ops.farms;
const farmOptions = selected => opts(farmList().map(x=>[x.id,x.name+(x.owner?' · '+x.owner:'')]),selected);
const farmLabel = id => farmList().find(x=>x.id===id)?.name || id;
const truckLabel = id => ops.drivers.find(x=>x.id===id)?.name || id;
function canUseOpsButton(action){
  const key=action.split(':')[0];
  if(['new-point','import-points'].includes(key))return canEditFeature('monitor');
  if(['doc-new','doc-review','doc-approve'].includes(key))return canEditFeature('library');
  return true;
}
const b = (action,label,primary=false) => !canUseOpsButton(action)?'':'<button type="button" class="btn'+(primary?' primary':'')+'" data-x="'+action+'">'+label+'</button>';
const submit = label => '<div><button type="submit" class="btn primary">'+label+'</button></div>';
const field = (label,name,value='',type='text',extra='') => '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+escapeText(value)+'" required '+extra+'></label>';
const sel=(label,name,options)=>'<label>'+label+'<select name="'+name+'">'+options+'</select></label>';
const form=(id,body)=>'<form class="form" id="'+id+'">'+body+'</form>';
const opsCard=(title,txt,route)=>'<a href="#'+route+'" class="shortcut"><strong>'+title+'</strong><small>'+txt+'</small></a>';
const testOrder = 'DD-1206-01';
const safeClient = '东岭团餐（测试客户）';
const progressNav = () => '<nav class="steps" aria-label="本单路径">'+[
  ['daily','农户日报'],['stock','分拣入库'],['orders','分批交付'],['finance','回款分账']
].map(([route,label])=>'<a href="#'+route+'"'+(route===current?' aria-current="step"':'')+'>'+label+'</a>').join('')+'</nav>';
function writeBook(message,close=false) {
  let persisted=true;
  if(!sharedOps)try {localStorage.setItem(opsKey,JSON.stringify({version:3,book}));}catch{persisted=false;}
  if(close&&byId('detail').open)byId('detail').close();
  render(false);
  say(message+(persisted?'':' 本次只保留在当前页面。'));
}
function cameraRows(){
  const found=book.points.filter(x=>[x.id,farmLabel(x.farm),x.name,x.model,x.mode].join(' ').toLowerCase().includes(qPoint.toLowerCase()));
  const pageCount=Math.max(1,Math.ceil(found.length/cameraPageSize));
  pointPage=Math.min(pointPage,pageCount-1);
  const rows=found.slice(pointPage*cameraPageSize,(pointPage+1)*cameraPageSize);
  return '<p class="muted">共 '+found.length+' 个点位 · 第 '+(pointPage+1)+' / '+pageCount+' 页</p>'+
    (rows.map((p)=>row(escapeText(p.name),escapeText(p.id+' · '+farmLabel(p.farm)+' · '+p.mode+' · '+p.status),b('point:'+p.id,'查看'))).join('')||empty('没有符合条件的点位。'))+
    actions(pointPage>0?b('prev-point','上一页'):'',pointPage+1<pageCount?b('next-point','下一页'):'');
}
function cameras(){
  return heading('鸡场监控','按场区管理摄像头和录像机通道')+
    panel('监控点位',actions(b('new-point','新增点位',true),b('import-points','批量导入'))+
    '<div class="form topgap"><label>查点位、场区或型号<input id="point-filter" value="'+escapeText(qPoint)+'" maxlength="70"></label></div><div id="point-list">'+cameraRows()+'</div>')+
    panel('接口状态',row('点位登记','填写型号和接入方式后进入待核接口。',pill('可测试'))+
    row('设备接口与画面','厂商云、网络摄像机、录像机通道须按型号分别核对。',pill('待现场接入','later'))+
    actions(b('wiring','看同 Wi‑Fi 接入要求'),anchor('status','看全部接口')));
}
function dashboard(){
  const x=ops.summary(book),f=ops.finance(book);
  const route=x.confirmed===1?'daily':!book.stock.length?'stock':f.delivered<1200?'orders':'finance';
  return heading('工作台','12 月 6 日 · 测试账套')+
    '<section class="panel hero"><span>团餐订单 '+testOrder+'</span><h2>'+(!book.shipments.length?'鲜蛋 1,200 枚待分批发货':'已签收 '+num(f.delivered)+' / 1,200 枚')+'</h2><p>'+safeClient+'</p>'+anchor(route,'继续办理',true)+'</section>'+
    '<div class="grid">'+opsCard('鸡场监控',book.points.length+' 个已登记点位','monitor')+opsCard('财务管理','应收余额 '+money(f.due),'finance')+opsCard('客户管理','客户、交货与账款','clients')+'</div>'+
    '<div class="topgap">'+panel('公司汇总 · 只计已审核日报',metrics([['已审场区',x.confirmed+' / '+ops.farms.length],['审核产蛋',num(x.eggs)+' 枚'],['审核用料',num(x.feed)+' 公斤']])+
    actions(anchor('daily','看农户明细'),anchor('stock','看库存'),anchor('status','看接口状态')))+ '</div>';
}
function reports(){
  const x=ops.summary(book);
  return heading('养殖日报','12 月 6 日 · 农户明细与公司汇总')+panel('公司汇总 · 只计已审核日报',
    progressNav()+metrics([['已审 / 应报',x.confirmed+' / '+ops.farms.length],['产蛋',num(x.eggs)+' 枚'],['用料',num(x.feed)+' 公斤']])+
    '<p class="muted">已上报 '+x.submitted+' 场。未报和待审核的数量不计入公司合计，也不会当成 0。</p>')+
    panel('按场区和批次',x.rows.map(f=>{
      const r=f.report;
      const detail=f.owner+' · '+f.batch+' · '+(r?r.status+' · '+num(r.eggs)+' 枚':'未上报');
      return row(f.name,detail,r?r.status==='待审核'?b('review:'+f.id,'审核'):b('report:'+f.id,'查看明细'):b('report-new:'+f.id,'录日报',true));
    }).join('')+actions(anchor('stock','去分拣入库')));
}
function inventory(){
  return heading('采购库存','分拣按场区和来源日报入库')+panel('鲜蛋批次',
    progressNav()+ops.summary(book).rows.map(f=>{
      const lot=book.stock.find(x=>x.farm===f.id);
      if(lot)return row(lot.id+' · '+f.name,'入库 '+num(lot.quantity)+' 枚 · 可用 '+num(ops.stockLeft(book,lot.id))+' 枚 · 分拣扣除 '+num(lot.rejects)+' 枚',pill('已入库'));
      return row(f.name,f.report?.status==='已审核'?'来源 '+f.batch+' 日报 · '+num(f.report.eggs)+' 枚':'日报尚未审核',f.report?.status==='已审核'?b('receive:'+f.id,'登记入库',true):pill('待审核','later'));
    }).join('')+actions(anchor('orders','去分配配送任务')));
}
function deliveries(){
  const total=book.shipments.reduce((n,x)=>n+x.quantity,0), f=ops.finance(book);
  return heading('订单交付',testOrder+' · '+safeClient)+panel('订单明细',
    progressNav()+metrics([['订货','1,200 枚'],['已分配',num(total)+' 枚'],['已签收',num(f.delivered)+' 枚']])+
    (book.stock.length&&total<1200?actions(b('new-shipment','新增配送任务',true)):!book.stock.length?actions(anchor('stock','先入库',true)):'')+
    (book.shipments.length?book.shipments.map(x=>row(escapeText(x.id+' · '+truckLabel(x.driver)),escapeText(x.lot+' · '+num(x.quantity)+' 枚 · '+x.status+(x.proof?' · '+x.proof:'')),
      x.status==='待出库'?b('ship:'+x.id,'确认出库'):
      x.status==='已出库'?b('sign:'+x.id,'登记签收'):pill('已签收'))).join(''):empty('还没有分配配送任务。'))+
    actions(anchor('finance','查看已签收应收'),anchor('clients','查看客户')));
}
function ledger(){
  const f=ops.finance(book), z=book.settlement;
  return heading('财务管理','按客户、订单和交货任务核对')+
    panel('签收应收与回款',progressNav()+metrics([['签收应收',money(f.receivable)],['已收款',money(f.collected)],['未收余额',money(f.due)]])+
    (book.shipments.filter(x=>x.status==='已签收').map(x=>row(escapeText(x.id+' · '+truckLabel(x.driver)),escapeText(x.proof)+' · '+num(x.quantity)+' 枚',money(x.quantity*90))).join('')||empty('订单签收后才产生应收。'))+
    book.receipts.map(x=>row('收款凭据 '+escapeText(x.id),'对应 '+testOrder,money(x.fen))).join('')+
    (f.due>0?actions(b('new-receipt','登记回款',true)):'')+actions(anchor('orders','回查交付任务')))+
    panel('村集体分账',z?fields([['本单成本',money(z.cost)],['分配利润',money(z.profit)],['公司 30%',money(z.company)],['养殖合作方 50%',money(z.grower)],['村集体 20%',money(z.village)],['状态',z.status]]):
      (f.delivered===1200&&f.due===0?actions(b('new-settlement','生成分账草案',true)):empty('整单签收、回款结清后录入成本，生成草案。'))+
      '<p class="muted">分账比例为测试合同口径。账套接口、付款审批、实际分红留待正式接入。</p>'+actions(anchor('contracts','看协议')));
}
function clientOps(){
  return heading('客户管理','客户档案与往来')+panel(safeClient,
    fields([['客户号','KH-01'],['订单',testOrder],['签收',num(ops.finance(book).delivered)+' 枚'],['未收余额',money(ops.finance(book).due)]])+
    row('跟进事项','确认下批送货安排',book.follow?pill('已记录'):b('follow3','登记跟进'))+
    actions(anchor('orders','看该客户交货'),anchor('finance','看应收与回款')));
}
function traced(){
  return heading('产品追溯','由批次反查场区、日报、配送和签收')+panel('入库批次',
    book.stock.length?book.stock.map(x=>row(x.id+' · '+farmLabel(x.farm),'当日分拣入库 '+num(x.quantity)+' 枚',b('lot:'+x.id,'追溯'))).join(''):empty('等场区确认入库后，可按批次查看去向。'));
}
function docRows(){
  const rows=ops.searchDocs(book,qDoc);
  return (rows.map(d=>row(escapeText(d.title),escapeText(d.category+' · v'+d.version+' · '+d.source),b('doc:'+d.id,'阅读'))).join('')||empty('没有符合条件的已发布资料。'));
}
function docs(){
  return heading('知识库','收资料、审核、按版本查用')+panel('已发布资料',
    actions(b('doc-new','登记资料',true))+
    '<div class="form topgap"><label>搜索标题、用途或正文<input id="doc-filter" maxlength="100" value="'+escapeText(qDoc)+'"></label></div><div id="doc-list">'+docRows()+'</div>')+
    panel('审核队列',book.docs.filter(d=>d.status==='待审核').map(d=>row(escapeText(d.title),escapeText('v'+d.version+' · '+d.source),b('doc-review:'+d.id,'审核'))).join('')||empty('暂无待审核资料。'))+
    panel('版本记录',book.docs.map(d=>row(escapeText(d.title),escapeText('v'+d.version+' · '+d.status),b('doc:'+d.id,'查看'))).join(''));
}
function operationsGuide(){
  const list=[
    ['monitor','设备清单新增、CSV 导入、分页、查询。','现场：先确认品牌、型号、固件；选记录器接口、ONVIF 或厂商云。认证和视频在企业内网服务或获授权的设备云处理。'],
    ['daily','独立农户日报，场长审核后汇总。','现场：场区、农户、鸡舍、批次、日报责任和审核人。企业版按登录账号限制可见范围。'],
    ['stock','按已审日报分拣入库，按批次冻结可用量。','现场：期初、盘点、单位换算、质检、入库时点和出库凭据。'],
    ['orders','一个订单按配送员拆成多笔，分别出库签收。','现场：订单来源、商品、仓库、客户、签收和退货数据；重复回调要靠单号防重。'],
    ['finance','按签收计应收，可分多次收款，结清后生成分账草案。','现场：账套、账期、实收凭据、费用成本和有效协议。先做导入和逐单对账；汇总以财务确认口径为准。'],
    ['clients','由客户档案查看订单、应收和登记跟进。','现场：客户编号、销售归属和真实导入表；联系方式和商业数据只进企业后台。'],
    ['library','登记、审核、发布、归档、搜索现行版本。','现场：资料来源、范围、审批人和时效。正式知识库需权限及文件存储。'],
    ['settings','本机保留测试账套，可重开。','正式环境：登录、岗位权限、操作审计、备份和隔离；公网测试站不收真实业务资料。'],
    ['trace','按入库批次回查审核日报与交付签收。','现场：正反向核对批号和退换货。'],
    ['production','查看多个场的批次和日报入口。','现场：鸡舍、鸡群批次及转群历史。'],
    ['patrol','看场点巡查条目和监控入口。','现场：责任人签认、检查时间和现场凭据。'],
    ['contracts','查看测试合同的分配口径。','现场：完整合同版本、分配期间和批准人。'],
    ['home','看已审产蛋、未分配订单、收款和设备数量。','现场：仅从已核对来源汇总。']
  ];
  return heading('功能与接口','测试操作与正式接入逐项列清')+
    panel('正式数据到哪里看','<p>公司账号看授权范围内的汇总，可点进原始单据。农户看本场日报，配送员看自己的任务，财务看账款和凭据，村方看获授权的结算。</p>'+
    actions(b('wiring','监控接入要求')))+panel('功能清单',list.map(([route,now,next])=>
      '<article class="card-row topgap"><h3><a href="#'+route+'">'+labels[route]+'</a></h3><p>'+now+'</p><details><summary>正式接入需要什么</summary><p>'+next+'</p></details></article>').join(''));
}
function config(){
  return heading('账号与数据')+panel('测试账套',row('存储方式','当前站点的记录保存在本浏览器，另一个人打开有自己的测试账套。',pill('测试版'))+
    row('正式账号与接口','企业登录、共享台账和真实数据接口需部署在企业后台。',pill('待接入','later'))+
    actions(b('reset3','重开测试'),anchor('status','查看接口状态')));
}
function productionOps(){
  return heading('鸡群批次')+panel('场区与批次',ops.summary(book).rows.map(x=>row(x.batch+' · '+x.name,x.owner+' · '+(x.report?.status||'未上报'),anchor('daily','看日报'))).join(''));
}
function patrolOps(){
  return heading('巡查记录')+panel('按场区',ops.farms.map(x=>row(x.name,'现场巡查待登记',anchor('monitor','看点位'))).join('')+
  '<p class="muted">巡查单审批、附件和人员派单待企业后台接入。</p>');
}
Object.assign(pages,{home:dashboard,monitor:cameras,daily:reports,stock:inventory,orders:deliveries,finance:ledger,clients:clientOps,trace:traced,library:docs,status:operationsGuide,settings:config,production:productionOps,patrol:patrolOps});
labels.library='知识库';labels.status='功能与接口';

function cameraForm(){
  if(!farmList().length)return '<p>请先在鸡群批次登记场区。</p>'+actions(anchor('production','打开鸡群批次'));
  return form('point-form',
    field('点位编号','id','','text','maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,23}"')+
    sel('场区','farm',farmOptions())+field('点位名称','name','','text','maxlength="40"')+
    field('设备型号','model','','text','maxlength="60"')+sel('接入方式','mode',opts(ops.modes.map(m=>[m,m])))+submit('保存点位'));
}
const headerCsv='点位编号,场区编号,点位名称,设备型号,接入方式';
const specimen = size => headerCsv+'\n'+Array.from({length:size},(_,i)=>['T'+String(i+1).padStart(3,'0'),ops.farms[i%3].id,'测试点位 '+(i+1),'测试型号',ops.modes[i%4]].join(',')).join('\n');
function connection(){
  modal('监控怎样接入',
    '<ol><li>先登记品牌、型号、固件、场区和点位编号。录像机还要登记通道号。</li><li>同 Wi‑Fi 时检查设备和场内接入服务是否互通。访客网络、无线隔离和跨网段规则会影响连接。网线也可以，只要符合场区网络规则。</li><li>同一网内优先走设备支持的接口。仅能用厂商 App 的 4G 或云设备，先核厂家是否提供授权开发接口。</li><li>企业端用有权限的服务取流和告警。按点位验证认证、画面、回放以及断线恢复。公开测试站不取流。</li></ol>'+
    '<p><a href="https://www.onvif.org/conformant-products/" target="_blank" rel="noopener">查询 ONVIF 型号和固件</a></p>');
}
document.addEventListener('click',async event=>{
  const control=event.target.closest('[data-x]');
  if(!control||!canUseOpsButton(control.dataset.x))return;
  const [action,id]=control.dataset.x.split(':');
  try {
    if(action==='new-point')modal('新增监控点',cameraForm());
    if(action==='import-points')modal('批量导入监控点',form('point-import',
      (sharedOps?'<p class="muted">每批最多 500 行。场区编号使用已登记的场区来源，不填 IP、账号或密码。</p>':'<p class="muted">每批最多 500 行。使用表头模板，只填测试点位，不填 IP、账号或密码。</p>')+
      '<label>选择 UTF‑8 CSV 文件<input id="point-file" type="file" accept=".csv,text/csv"></label>'+
      '<label>CSV 内容<textarea id="point-csv" name="csv" rows="7" maxlength="240000"></textarea></label>'+
      actions(sharedOps?'':b('sample100','填入 100 行测试清单'),b('csv-template','下载模板'))+submit('导入点位')));
    if(action==='sample100')byId('point-csv').value=specimen(100);
    if(action==='csv-template'){
      const u=URL.createObjectURL(new Blob(['\ufeff'+(sharedOps?headerCsv+'\n':specimen(1))],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');link.href=u;link.download='监控点导入模板.csv';link.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
    }
    if(action==='prev-point'||action==='next-point'){pointPage+=action==='next-point'?1:-1;byId('point-list').innerHTML=cameraRows();}
    if(action==='point'){
      const p=book.points.find(x=>x.id===id);
      modal(escapeText(p.name),fields([['编号',p.id],['场区',farmLabel(p.farm)],['设备型号',escapeText(p.model)],['接入方式',escapeText(p.mode)],['设备接口','待验证'],['实时画面','待现场验证']])+actions(b('wiring','接入要求')));
    }
    if(action==='wiring')connection();
    if(action==='report-new')modal('登记农户日报',form('report-form',
      '<input type="hidden" name="farm" value="'+id+'">'+fields([['场区',farmLabel(id)],['日期',ops.sampleDay]])+
      field('产蛋（枚）','eggs',3200,'number','min="0" max="4500" step="1"')+
      field('用料（公斤）','feed',450,'number','min="0" max="2000" step="1"')+
      field('死亡（只）','loss',0,'number','min="0" max="4500" step="1"')+submit('提交日报')));
    if(action==='review'||action==='report'){
      const r=book.reports.find(x=>x.farm===id);
      modal(farmLabel(id)+' · 农户日报',fields([['日期',r.day],['填报人',r.submittedBy],['产蛋',r.eggs+' 枚'],['用料',r.feed+' 公斤'],['死亡',r.loss+' 只'],['状态',r.status],['审核人',r.reviewedBy||'待审核']])+
        (action==='review'?actions(b('approve-report:'+id,'审核通过',true)):''));
    }
    if(action==='approve-report'){ops.reviewReport(book,id);writeBook('日报已计入公司汇总。',true);}
    if(action==='receive')modal('登记分拣入库',form('stock-form','<input type="hidden" name="farm" value="'+id+'">'+fields([['来源日报',farmLabel(id)]])+
      field('分拣扣除（枚）','rejects',200,'number','min="0" step="1"')+submit('确认入库')));
    if(action==='new-shipment'){
      const remaining=1200-book.shipments.reduce((n,x)=>n+x.quantity,0);
      const lots=book.stock.filter(x=>ops.stockLeft(book,x.id)>0);
      if(!lots.length){say('可用库存不足，请先入库。');return;}
      modal('新增配送任务',form('shipment-form',
        sel('配送员','driver',opts(ops.drivers.map(x=>[x.id,x.name])))+
        sel('鲜蛋批次','lot',opts(lots.map(x=>[x.id,x.id+' · '+ops.stockLeft(book,x.id)+' 枚可用'])))+
        field('本次配送（枚）','quantity',Math.min(600,remaining),'number','min="1" step="1" max="'+remaining+'"')+submit('保存配送任务')));
    }
    if(action==='ship'){ops.advance(book,id,'已出库');writeBook('该任务已出库。');}
    if(action==='sign')modal(id+' · 登记签收',form('sign-form','<input type="hidden" name="id" value="'+id+'">'+field('签收凭据编号','proof','QS-'+id,'text','maxlength="40"')+submit('确认签收')));
    if(action==='new-receipt'){
      const due=ops.finance(book).due;
      modal('登记收款',form('receipt-form',
        field('回款凭据编号','id','SK-'+String(book.receipts.length+1).padStart(2,'0'),'text','maxlength="40"')+
        field('本次实收（元）','amount',(due/100).toFixed(2),'number','min="0.01" step="0.01" max="'+(due/100)+'"')+submit('确认收款')));
    }
    if(action==='new-settlement')modal('录入本单成本',form('settle-form',field('成本及调整（元）','cost',720,'number','min="0" step="0.01"')+submit('生成草案')));
    if(action==='follow3'){book.follow=true;writeBook('已登记客户跟进。');}
    if(action==='lot'){
      const lot=book.stock.find(x=>x.id===id);
      modal(id+' · 批次追溯',fields([['来源场区',farmLabel(lot.farm)],['来源日期',ops.sampleDay],['入库',lot.quantity+' 枚'],['可用',ops.stockLeft(book,id)+' 枚']])+
      book.shipments.filter(x=>x.lot===id).map(x=>row(escapeText(x.id+' · '+truckLabel(x.driver)),escapeText(x.quantity+' 枚 · '+x.status+(x.proof?' · '+x.proof:'')))).join(''));
    }
    if(action==='doc-new')modal(sharedOps?'登记资料':'登记测试资料',form('doc-form',
      field('资料标题','title','','text','maxlength="70"')+field('分类','category','养殖管理','text','maxlength="30"')+
      field('来源','source',sharedOps?'':'测试培训资料','text','maxlength="80"')+
      '<label>资料正文<textarea name="body" rows="5" maxlength="1500" required></textarea></label>'+submit('提交审核')));
    if(action==='doc-review'||action==='doc'){
      const d=book.docs.find(x=>x.id===id);
      modal(escapeText(d.title),fields([['版本','v'+d.version],['来源',escapeText(d.source)],['状态',d.status]])+
        '<p class="doc-body">'+escapeText(d.body)+'</p>'+(action==='doc-review'?actions(b('doc-approve:'+id,'审核发布',true)):''));
    }
    if(action==='doc-approve'){
      if(sharedOps)await sharedOps.send({space:'aux',verb:'action',kind:'documents',id});
      else ops.approveDoc(book,id);
      writeBook('该版资料已发布，可搜索。',true);
    }
    if(action==='reset3')modal('重开测试','<p>清除本浏览器中登记的测试点位、订单进度和资料。</p>'+actions(b('reset-confirm3','确认重开',true)));
    if(action==='reset-confirm3'){book=ops.fresh();qPoint='';pointPage=0;qDoc='';writeBook('已重开测试。',true);location.hash='home';}
  }catch(error){say(error.message);}
});
document.addEventListener('change',async event=>{
  if(event.target.id!=='point-file' || !event.target.files?.[0])return;
  const file=event.target.files[0];
  if(file.size>240000){say('CSV 文件过大。');return;}
  const dest=byId('point-csv');
  try {dest.value=await file.text();}catch {say('无法读取这个文件。');}
});
document.addEventListener('input',event=>{
  if(event.target.id==='point-filter'){qPoint=event.target.value;pointPage=0;byId('point-list').innerHTML=cameraRows();}
  if(event.target.id==='doc-filter'){qDoc=event.target.value;byId('doc-list').innerHTML=docRows();}
});
document.addEventListener('submit',async event=>{
  const id=event.target.getAttribute('id');
  const accepted=['point-form','point-import','report-form','stock-form','shipment-form','sign-form','receipt-form','settle-form','doc-form'];
  if(!accepted.includes(id))return;
  event.preventDefault();
  const f=Object.fromEntries(new FormData(event.target));
  try{
    if(sharedOps){
      if(id==='doc-form'){
        await sharedOps.send({space:'aux',verb:'create',kind:'documents',data:f});
        writeBook('资料已提交审核。',true);
      }else if(id==='point-form'||id==='point-import'){
        const rows=id==='point-form'?[f]:ops.parsePointCsv(f.csv);
        await sharedOps.send({space:'aux',verb:'create',kind:'points',data:{rows}});
        pointPage=0;qPoint='';
        writeBook('已登记 '+rows.length+' 个点位。',true);
      }
      return;
    }
    if(id==='point-form'){ops.addPoints(book,[f]);writeBook('点位已登记，接口待核。',true);}
    if(id==='point-import'){const x=ops.addPoints(book,ops.parsePointCsv(f.csv));pointPage=0;qPoint='';writeBook('已导入 '+x.created+' 个点位。',true);}
    if(id==='report-form'){ops.submitReport(book,{farm:f.farm,day:ops.sampleDay,eggs:Number(f.eggs),feed:Number(f.feed),loss:Number(f.loss)});writeBook('日报已提交，等待场长审核。',true);}
    if(id==='stock-form'){ops.receive(book,{farm:f.farm,rejects:Number(f.rejects)});writeBook('分拣入库已登记。',true);}
    if(id==='shipment-form'){ops.shipment(book,{driver:f.driver,lot:f.lot,quantity:Number(f.quantity)});writeBook('配送任务已分配并锁货。',true);}
    if(id==='sign-form'){ops.advance(book,f.id,'已签收',f.proof);writeBook('已签收，按本次数量登记应收。',true);}
    if(id==='receipt-form'){ops.receipt(book,{id:f.id,fen:Math.round(Number(f.amount)*100)});writeBook('已登记本次回款。',true);}
    if(id==='settle-form'){ops.settle(book,{costFen:Math.round(Number(f.cost)*100)});writeBook('分账草案已生成。',true);}
    if(id==='doc-form'){ops.addDoc(book,f);writeBook('资料已提交审核。',true);}
  }catch(error){say(error.message);}
});
if(!sharedOps)render();