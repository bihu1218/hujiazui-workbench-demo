(() => {
'use strict';

const work=window.WorkOrders;
const shared=window.HJZShared;
const orderer=shared?.snapshot.user.role==='orderer';
const assignedDispatch=()=>shared?.snapshot.user.dispatchScope==='assigned';
const key='hujiazui-workbench-v4';
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const today=()=>shared&&!shared.snapshot.demo?dayFormat.format(new Date()):work.DAY;
const day=today();
let all;
if(shared){all=shared.snapshot.work;}
else try{
  const previous=JSON.parse(localStorage.getItem(key));
  all=previous?.version===4?previous.data:work.fresh(book);
}catch{all=work.fresh(book);}
let orderFilter='',customerFilter='',reportDay=day,reportFarm='',deliveryDay=day,statementMonth=day.slice(0,7);
const selectedDispatchOrders=new Set();
const display={customers:'客户',farms:'场区',people:'人员',batches:'鸡群批次',reports:'日报',stock:'产品入库',purchases:'采购入库',orderList:'订单',shipments:'配送任务',receipts:'回款',contracts:'合作协议',inspections:'巡查记录',settlements:'分账草案',followups:'跟进记录'};
const units=item=>item==='土鸡'?'只':'枚';
const name=(items,id)=>{const item=find(items,id);return item?.accountUsername||item?.name||id;};
const deliveryPeople=()=>all.people.filter(person=>person.role==='配送'&&!person.deliveryPaused);
const deliveryPersonLabel=person=>person.id+' · '+(person.accountUsername||person.name);
const selector=(items,selected,desc=x=>x.id+' · '+(x.name||''))=>'<option value="">请选择</option>'+items.map(x=>'<option value="'+escapeText(x.id)+'"'+(x.id===selected?' selected':'')+'>'+escapeText(desc(x))+'</option>').join('');
const choices=(arr,value)=>arr.map(x=>'<option'+(x===value?' selected':'')+'>'+escapeText(x)+'</option>').join('');
const recordFeatures={
 customers:'clients',followups:'clients',farms:'production',batches:'production',reports:'daily',stock:'stock',purchases:'stock',
 inspections:'patrol',orderList:'orders',shipments:'dispatch',receipts:'finance',settlements:'finance',contracts:'contracts'
};
const actionFeatures={
 'feed-arrival':'stock','feed-opening':'stock','inspection-photo':'patrol',
 shipment:'dispatch',sign:'dispatch','sign-date':'dispatch','dispatch-select':'dispatch','dispatch-batch':'dispatch',
 receipt:'finance',settle:'finance',follow:'clients','report-for':'daily',review:'patrol',newversion:'contracts'
};
const workflowFeatures={ship:'dispatch','report-approve':'daily','contract-approve':'contracts'};
function canUseWorkButton(action){
 if(isAdminUser())return true;
 const [operation,kind,id]=action.split(':');
 if(operation==='create'&&kind==='customers'&&current==='orders')return canEditFeature('orders');
 if(operation==='create'||operation==='edit'||operation==='home-create'){
   return Object.hasOwn(recordFeatures,kind)&&canEditFeature(recordFeatures[kind]);
 }
 if(operation==='act')return Object.hasOwn(workflowFeatures,kind)&&canEditFeature(workflowFeatures[kind]);
 if(operation==='customer-orders')return canAccessRoute('orders');
 if(assignedDispatch()){
   if(['shipment','dispatch-select','dispatch-batch','export-delivery','export-pending'].includes(operation))return false;
   if(operation==='plan-order')return canEditFeature('orders');
   if(operation==='view-my-delivery'||operation==='export-my-delivery')return canReadFeature('dispatch');
   if((operation==='act'&&kind==='ship')||['sign','sign-date'].includes(operation)){
     return canEditFeature('dispatch')&&shared.snapshot.deliveryTasks.some(task=>task.id===(id||kind));
   }
 }
 if(operation==='plan-order')return canEditFeature('orders')||canEditFeature('dispatch');
 if(operation==='export-delivery'||operation==='export-pending')return canReadFeature('dispatch');
 if(operation==='export-month')return canReadFeature('finance');
 if(Object.hasOwn(actionFeatures,operation))return canEditFeature(actionFeatures[operation]);
 return true;
}
const button=(action,label,primary=false,disabled=false)=>!canUseWorkButton(action)?'':'<button type="button" class="btn'+(primary?' primary':'')+'" data-work="'+escapeText(action)+'"'+(disabled?' disabled':'')+'>'+escapeText(label)+'</button>';
const add=(kind,label)=>button('create:'+kind,label||'新增'+display[kind],true);
const search=label=>'<label class="work-search">'+label+'<input id="work-search" type="search" placeholder="输入名称或编号" maxlength="80"></label>';
const list=(what,output)=>'<div id="work-list">'+(output||empty('暂无'+what+'。'))+'</div>';
const headingRows=(title,body,what)=>panel(title,search('搜索'+what)+list(what,body));
const subtitles={
  customers:'按客户查订单、跟进和往来余额',contracts:'逐份管理协议版本、期限和分配比例',
  orders:'按订单分配送员、出库、签收，进度分别记录',production:'按场区建批次，日报和巡查引用批次'
};
function find(xs,id){return xs.find(x=>x.id===id);}
function esc(v){return escapeText(v);}
function infoRow(title,detail,...controls){return row(esc(title),esc(detail),controls.filter(Boolean).length?'<div class="work-actions">'+controls.join('')+'</div>':'');}
function saveLocalWork(state){
  localStorage.setItem(key,JSON.stringify({version:4,data:state}));
}
function showSaved(message){
  if(byId('detail').open)byId('detail').close();
  render(false);
  say(message);
}
function persist(message){
  if(!shared){
    try{saveLocalWork(all);}catch{message+=' 本浏览器未能持久保存。';}
  }
  showSaved(message);
}
function editBtn(kind,id,label='编辑'){return button('edit:'+kind+':'+id,label);}
function detailBtn(kind,id,label='查看'){return button('view:'+kind+':'+id,label);}
function orderAmounts(orders){
  return orders.reduce((a,x)=>{const f=work.finance(all,x.id);return {due:a.due+f.due,signed:a.signed+f.signed,received:a.received+f.received};},{due:0,signed:0,received:0});
}
function workspaceHome(){
  const audited=all.reports.filter(row=>row.status==='已审核');
  const today=audited.filter(row=>row.date===day);
  const totalEggs=rows=>rows.reduce((sum,row)=>sum+row.eggs,0);
  const funds=orderAmounts(all.orderList);
  const orderProgress=new Map();
  for(const task of all.shipments){
    const progress=orderProgress.get(task.order)||{assigned:0,signed:0};
    progress.assigned+=task.quantity;
    if(task.status==='已签收')progress.signed+=task.quantity;
    orderProgress.set(task.order,progress);
  }
  const pendingReview=all.reports.filter(row=>row.status==='待审核').length;
  const pendingAllocation=all.orderList.filter(row=>(orderProgress.get(row.id)?.assigned||0)<row.quantity).length;
  const pendingOrders=all.orderList.filter(row=>(orderProgress.get(row.id)?.signed||0)<row.quantity).length;
  const awaitingReceipt=all.orderList.filter(row=>work.finance(all,row.id).due>0).length;
  const pendingDispatch=all.shipments.filter(row=>row.status==='待出库').length;
  const pendingPickup=all.shipments.filter(row=>row.status==='已出库').length;
  const metrics=[
    ['daily','今日产蛋',num(totalEggs(today))+' 枚',today.length+' 份已审核日报'],
    ['stock','可用鲜蛋',num(all.stock.reduce((sum,lot)=>sum+(lot.item==='鲜蛋'?work.available(all,lot.id):0),0))+' 枚','已扣除配送任务锁货'],
    ['orders','待交付订单',pendingOrders+' 笔',pendingAllocation+' 笔尚未配齐'],
    ['finance','未收款',money(funds.due),awaitingReceipt+' 笔订单有余额']
  ];
  const steps=[
    ['daily','审核养殖日报',pendingReview,'份'],
    ['orders','确认出库',pendingDispatch,'单'],
    ['orders','登记签收',pendingPickup,'单'],
    ['finance','跟进应收',awaitingReceipt,'笔']
  ];
  const timeline=Array.from({length:7},(_,index)=>{
    const instant=new Date(day+'T00:00:00Z');
    instant.setUTCDate(instant.getUTCDate()+index-6);
    const date=instant.toISOString().slice(0,10);
    const entries=audited.filter(row=>row.date===date);
    return [date,totalEggs(entries),entries.length];
  });
  const peak=Math.max(1,...timeline.map(([,quantity])=>quantity));
  const weekTotal=timeline.reduce((sum,[,quantity])=>sum+quantity,0);
  const shortcuts=[
    ['reports','新增养殖日报','daily'],['orderList','新增订单','orders'],
    ['customers','新增客户','clients'],['inspections','新增巡查记录','patrol']
  ];
  return '<div class="product-home"><div class="overview-heading">'+heading('经营总览')+
    '<time datetime="'+day+'">'+day.replaceAll('-',' / ')+'</time></div>'+
    '<div class="overview-kpis">'+metrics.map(([route,label,value,note])=>
      '<a href="#'+route+'" class="overview-metric"><span class="overview-metric-icon">'+workspaceIcon(route)+'</span><span>'+label+
      '</span><strong>'+value+'</strong><small>'+note+'</small></a>').join('')+'</div>'+
    '<div class="overview-grid"><section class="panel overview-lane"><div class="overview-section-header"><h2>近 7 天产蛋</h2>'+
      '<span>'+num(weekTotal)+' 枚 · 已审核</span></div>'+
      '<div class="overview-activity-chart">'+timeline.map(([date,quantity,count])=>
        '<div class="overview-chart-day" aria-label="'+date+' '+(count?num(quantity)+' 枚':'无已审核日报')+'"><span>'+(count?num(quantity):'—')+'</span>'+
        '<div class="overview-chart-track"><i style="height:'+Math.round(quantity/peak*100)+'%"></i></div><time datetime="'+date+'">'+date.slice(5).replace('-','/')+'</time></div>').join('')+
      '</div><a href="#daily" class="overview-link">查看养殖日报 <span aria-hidden="true">→</span></a></section>'+
      '<section class="panel overview-status"><div class="overview-section-header"><h2>待处理</h2></div><div class="overview-steps">'+
      steps.map(([route,label,count,unit])=>'<a href="#'+route+'" class="overview-step">'+workspaceIcon(route)+'<span>'+label+
        '</span><strong>'+num(count)+' '+unit+'</strong><span class="overview-arrow" aria-hidden="true">›</span></a>').join('')+'</div></section></div>'+
    '<section class="panel overview-quick"><h2>快捷办理</h2><div class="overview-quick-actions">'+
      shortcuts.map(([kind,label,route])=>'<button type="button" class="overview-link" data-work="home-create:'+kind+':'+route+'">'+
      workspaceIcon(route)+'<span>'+label+'</span><span class="overview-arrow" aria-hidden="true">›</span></button>').join('')+
      '<a class="overview-link" href="/imports">'+workspaceIcon('status')+'<span>导入客户和订单</span><span class="overview-arrow" aria-hidden="true">›</span></a></div></section></div>';
}
function home(){
  if(shared)return workspaceHome();
  const funds=orderAmounts(all.orderList);
  const audited=all.reports.filter(x=>x.date===day&&x.status==='已审核');
  return heading('工作台','测试账套')+
   panel('待办与账款',metrics([['客户',all.customers.length],['订单',all.orderList.length],['应收余额',money(funds.due)]])+
    actions(anchor('orders','新建或查看订单',true),anchor('daily','新增日报'),anchor('finance','查看财务')))+
   '<div class="grid">'+[['monitor','鸡场监控','保留点位清单，设备接入暂缓'],['clients','客户管理','档案、跟进与订单'],['production','鸡群批次','场区、批次和入栏'],['patrol','巡查记录','新增巡查与复查'],['contracts','合作协议','编号、版本和分账比例'],['status','功能与接口','查看可操作项与正式接入条件']].map(([href,label,text])=>'<a href="#'+href+'" class="shortcut"><strong>'+label+'</strong><small>'+text+'</small></a>').join('')+'</div>'+
   '<div class="topgap">'+panel('今日生产',metrics([['已审日报',audited.length],['产蛋',num(audited.reduce((n,x)=>n+x.eggs,0))+' 枚'],['待审核',all.reports.filter(x=>x.status==='待审核').length]])+actions(anchor('stock','查看库存')))+ '</div>';
}
function clients(){
  const data=all.customers;
  return heading('客户管理',subtitles.customers)+panel('客户档案',actions(add('customers'))+search('搜索客户')+
    list('客户',data.map(c=>{
      const orders=all.orderList.filter(o=>o.customer===c.id);const funds=canReadFeature('finance')?orderAmounts(orders):null;
      return infoRow(c.name,c.id+' · '+c.channel+(funds?' · '+orders.length+' 笔订单 · 未收 '+money(funds.due):''),detailBtn('customers',c.id),editBtn('customers',c.id),button('follow:'+c.id,'登记跟进'));
    }).join('')));
}
function contracts(){
 return heading('合作协议',subtitles.contracts)+panel('协议清单',actions(add('contracts'))+search('搜索协议')+
  list('协议',all.contracts.map(c=>infoRow(c.number+' · '+c.version,c.partner+' · '+c.start+' 至 '+c.end+' · '+c.status,
    detailBtn('contracts',c.id),c.status==='待确认'?editBtn('contracts',c.id):button('newversion:'+c.id,'新增版本'),
    c.status==='待确认'?button('act:contract-approve:'+c.id,'确认生效'):'')).join('')));
}
const quantityText=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:3});
const kg=value=>quantityText.format(value)+' 公斤';
const farmData=()=>shared?.snapshot.farmLedger??work.farmLedgerData(all);
const listedFarms=()=>all.farms.filter(farm=>!reportFarm||farm.id===reportFarm);

function farmChooser(){
 return '<label class="work-search">场区<select id="farm-ledger-filter" aria-label="场区">'+
   '<option value="">全部场区</option>'+all.farms.map(farm=>
     '<option value="'+esc(farm.id)+'"'+(reportFarm===farm.id?' selected':'')+'>'+esc(farm.name)+'</option>').join('')+'</select></label>';
}
function flockPanel(day,data){
 const allBalances=work.flockLedger(data,all.batches,day);
 const visible=allBalances.filter(row=>!reportFarm||row.farm===reportFarm);
 const total=visible.reduce((sum,row)=>sum+row.remaining,0);
 const direct=visible.reduce((sum,row)=>sum+row.todayDirect,0);
 const shipped=visible.reduce((sum,row)=>sum+row.todayShipment,0);
 return panel('存栏与当天销售',metrics([['现存栏',num(total)+' 只'],['当天直售土鸡',num(direct)+' 只'],['当天签收土鸡',num(shipped)+' 只']])+
   '<p class="muted">截至 '+esc(day)+'，存栏随日报保存和土鸡转商品库更新。商品库签收数量另列。</p>'+
   (listedFarms().map(farm=>{
     const rows=visible.filter(batch=>batch.farm===farm.id);
     if(!rows.length)return '';
     return '<h3>'+esc(farm.name)+' · '+num(rows.reduce((sum,row)=>sum+row.remaining,0))+' 只</h3>'+
       rows.map(row=>infoRow(row.id,'入栏 '+num(row.placed)+' · 死淘 '+num(row.loss)+' · 直售 '+num(row.sold)+
         ' · 转商品库 '+num(row.transferred)+' · 现存 '+num(row.remaining)+' 只'+(row.remaining<0?'（待核对）':''))).join('');
   }).join('')||empty('所选日期没有鸡群入栏记录。')));
}
function feedPanel(day,data,withEntry=false){
 const intro=withEntry?actions(button('feed-arrival','新增饲料到场',true),button('feed-opening','登记饲料期初'))+farmChooser():'';
 return panel('分场饲料结存',intro+'<p class="muted">截至 '+esc(day)+'，用量随日报保存更新。期初日期从当天开始计算。</p>'+
   (listedFarms().map(farm=>'<h3>'+esc(farm.name)+'</h3>'+work.feedLedger(data,farm.id,day).map(row=>{
     const remaining=row.remaining===null?'待登记期初或到场':'剩余 '+kg(row.remaining)+(row.remaining<0?'（待核对）':'');
     const line=(row.since?((row.hasOpening?'期初 '+kg(row.opening):'首次到场起算')+' · '+row.since+' 起 · '):'')+
       '到场 '+kg(row.received)+' · 已用 '+kg(row.used);
     return infoRow(row.label+' · '+remaining,line);
   }).join('')).join('')||empty('登记场区后可查看分场用料。')));
}
function production(){
 const amounts=new Map(work.flockLedger(farmData(),all.batches,today()).map(batch=>[batch.id,batch.remaining]));
 return heading('鸡群批次',subtitles.production)+panel('场区',actions(add('farms'))+
  all.farms.map(f=>infoRow(f.name,f.id+' · '+f.owner,editBtn('farms',f.id))).join(''))+
  panel('批次档案',actions(add('batches','新增鸡群批次'))+search('搜索批次')+
  list('鸡群批次',all.batches.map(x=>infoRow(x.id,name(all.farms,x.farm)+' · '+x.date+' 入栏 · '+num(x.placed)+' 只 · '+
    (amounts.has(x.id)?'现存 '+num(amounts.get(x.id))+' 只':'待入栏'),
    detailBtn('batches',x.id),!all.reports.some(r=>r.batch===x.id)&&!all.inspections.some(r=>r.batch===x.id)&&!all.stock.some(r=>r.batch===x.id)?editBtn('batches',x.id):'')).join('')));
}
function reports(){
 const batches=all.batches.filter(row=>!reportFarm||row.farm===reportFarm);
 const byId=new Map(batches.map(batch=>[batch.id,batch]));
 const data=all.reports.filter(row=>row.date===reportDay&&byId.has(row.batch));
 const audited=data.filter(row=>row.status==='已审核');
 const signedEggs=audited.reduce((sum,row)=>sum+row.eggs,0);
 const savedIds=new Set(data.map(row=>row.batch));
 const missing=batches.filter(batch=>batch.date<=reportDay&&!savedIds.has(batch.id));
 const ledger=farmData();
 return heading('养殖日报','记录产蛋、死淘、直售和日常用量')+panel('当日汇总',
  '<div class="delivery-toolbar"><label class="work-search">日报日期<input id="report-day" type="date" value="'+esc(reportDay)+'"></label>'+
  farmChooser()+add('reports','新增养殖日报')+'</div>'+
  metrics([['已审核',audited.length+' 条'],['审核产蛋',num(signedEggs)+' 枚'],['未报',missing.length+' 批']]))+
  flockPanel(reportDay,ledger)+feedPanel(reportDay,ledger)+
  headingRows('农户与批次明细',data.map(r=>{
    const farm=find(all.farms,byId.get(r.batch)?.farm);
    return infoRow(r.id+' · '+r.batch,(farm?.name||'')+' · '+(farm?.owner||'')+' · '+r.status+' · '+num(r.eggs)+' 枚'+
      ' · 死淘 '+num(r.loss)+' 只 · 直售 '+num(r.sold??0)+' 只 · 饲料 '+kg(r.feed),
      detailBtn('reports',r.id),r.status==='待审核'?editBtn('reports',r.id):'',r.status==='待审核'?button('act:report-approve:'+r.id,'审核通过'):'');
  }).concat(missing.map(x=>infoRow(x.id+' · '+name(all.farms,x.farm),'未上报',button('report-for:'+x.id,'填这批日报')))).join(''),'日报');
}
function inventory(){
 const stocks=all.stock.map(x=>infoRow(x.id+' · '+x.item,x.batch+' · 入库 '+num(x.quantity)+' '+units(x.item)+' · 可用 '+num(work.available(all,x.id))+' '+units(x.item),
  detailBtn('stock',x.id),all.shipments.some(s=>s.lot===x.id)?'':editBtn('stock',x.id)));
 const feedRows=all.purchases.filter(row=>row.material&&(!reportFarm||row.farm===reportFarm));
 const other=all.purchases.filter(row=>!row.material);
 return heading('采购库存','分场用料、产品库存和其他采购')+feedPanel(today(),farmData(),true)+
   panel('饲料到场台账',feedRows.map(x=>infoRow(x.id+' · '+x.item,name(all.farms,x.farm)+' · '+
     (x.opening?'期初':'到场')+' · '+kg(x.quantity)+' · '+x.date+(x.memo?' · '+x.memo:''),
     detailBtn('purchases',x.id),editBtn('purchases',x.id))).join('')||empty('暂无到场或期初记录。'))+
   panel('产品入库',actions(add('stock','新增产品入库'))+search('搜索产品批号')+list('产品入库',stocks.join('')))+
   panel('采购入库',actions(add('purchases','新增采购入库'))+
     (other.map(x=>infoRow(x.id+' · '+x.item,x.vendor+' · '+num(x.quantity)+' '+x.unit+' · '+x.date+(x.memo?' · '+x.memo:''),
       detailBtn('purchases',x.id),editBtn('purchases',x.id))).join('')||empty('暂无采购入库。')));
}
function patrol(){
 return heading('巡查记录','同时管理多个鸡群的巡查与复查')+panel('巡查台账',
  actions(add('inspections','新增巡查记录'),button('inspection-photo','照片打卡'))+
  (!shared?'<div class="notice">两台手机要查看同一条巡查，请先连 NetBird，再登录共享巡查。</div>'+
  actions('<span class="muted">已授权员工可在自己的工作台打开共享巡查。</span>'):'')+
  search('搜索巡查单')+list('巡查记录',all.inspections.map(x=>infoRow(x.id+' · '+x.batch,
    [x.date,x.owner,x.status,x.hasPhoto?'已拍照打卡':'',x.finding].filter(Boolean).join(' · '),
    detailBtn('inspections',x.id),x.status==='待复查'?editBtn('inspections',x.id):'',x.status==='待复查'?button('review:'+x.id,'登记复查'):'')).join('')));
}
const ordererName=order=>order.createdBy||'未记录';
const shipmentDay=(task,order)=>task.deliveryDate||order.deliveryDate||'';
const deliveryLabel=date=>date?'配送 '+date:'配送未排期';

function deliveryRows(date){
 const byOrder=new Map(all.orderList.map(order=>[order.id,{order,assigned:0,tasks:[]}]));
 for(const task of all.shipments){
   const entry=byOrder.get(task.order);
   if(!entry)continue;
   entry.assigned+=task.quantity;
   if(shipmentDay(task,entry.order)===date)entry.tasks.push(task);
 }
 const rows=[];
 for(const {order,assigned,tasks} of byOrder.values()){
   for(const task of tasks){
     rows.push({order,id:task.id,quantity:task.quantity,driver:name(all.people,task.driver),status:task.status});
   }
   if(order.deliveryDate===date&&assigned<order.quantity){
     rows.push({order,id:'',quantity:order.quantity-assigned,driver:'',status:'待分配'});
   }
 }
 return rows;
}
function deliverySummary(){
 if(!deliveryDay)return '请选择配送日期。';
 const rows=deliveryRows(deliveryDay);
 return rows.length?rows.length+' 条配送明细':'这天没有已排期的配送。';
}
function pendingDispatch(){
 const details=deliveryDay?work.dispatchRows(all,deliveryDay):[];
 const groups=new Map();
 for(const entry of details){
   const group=groups.get(entry.order.id)||{order:entry.order,day:entry.day,quantity:0};
   group.quantity+=entry.quantity;
   groups.set(entry.order.id,group);
 }
 return [...groups.values()];
}
function pendingDispatchList(){
 const rows=pendingDispatch();
 const disabled=rows.length===0;
 const tools='<div class="delivery-toolbar">'+button('dispatch-select','全选待发货',false,disabled)+
   button('export-pending','导出待发货清单',false,disabled)+button('dispatch-batch','批量发货',true,disabled)+'</div>';
 if(disabled)return tools+empty(deliveryDay?'所选日期及以前没有待发货订单。':'请选择发货日期。');
 return '<p class="muted">'+rows.length+' 笔待发货，含此前未发的订单。</p>'+tools+
   '<div class="dispatch-list">'+rows.map(({order,day,quantity})=>
     '<label class="dispatch-row"><input type="checkbox" data-dispatch-order="'+esc(order.id)+'"'+
     (selectedDispatchOrders.has(order.id)?' checked':'')+'><span><strong>'+esc(name(all.customers,order.customer))+ 
     ' · '+esc(order.item)+' '+num(quantity)+' '+units(order.item)+'</strong><small>'+
     esc(order.id+' · '+ordererName(order)+' · '+day+(day<deliveryDay?'（逾期）':''))+'</small><small>'+
     esc(order.deliveryAddress||'地址未填写')+'</small></span></label>').join('')+'</div>';
}
function confirmDispatch(){
 const rows=pendingDispatch().filter(row=>selectedDispatchOrders.has(row.order.id));
 if(!rows.length){say('请先勾选需要发货的订单。');return;}
 const selected=new Set(rows.map(row=>row.order.id));
 const needsDriver=work.dispatchRows(all,deliveryDay).some(row=>selected.has(row.order.id)&&!row.task);
 modalState={kind:'batch-ship',cutoff:deliveryDay,orders:[...selected],revision:shared.snapshot.revision};
 modal('确认批量发货','<form class="form" id="work-form"><p>'+rows.length+' 笔订单待发货。</p>'+
   (needsDriver?select('未分配订单的配送员','driver',selector(deliveryPeople(),'',deliveryPersonLabel))
     +'<p class="muted">未分配货品按入库先后自动分批。已有配送任务沿用原配送员。</p>':'')+
   '<p class="notice" id="work-form-error" role="alert" hidden></p><div><button type="submit" class="btn primary">确认发货</button></div></form>');
}

function deliveryList(){
 return panel('每日发货',
   '<div class="delivery-toolbar"><label class="work-search">配送日期<input id="delivery-day" type="date" value="'+esc(deliveryDay)+'"></label>'+
   button('export-delivery','导出当天配送排期')+'</div>'+
   '<p id="delivery-summary" class="muted" aria-live="polite">'+deliverySummary()+'</p>'+pendingDispatchList());
}
function csvCell(value){
 const text=String(value??'');
 const needsText=typeof value!=='number'&&/^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/u.test(text);
 return '"'+(needsText?"'":'')+text.replaceAll('"','""')+'"';
}
function downloadFile(parts,type,filename){
 const url=URL.createObjectURL(new Blob(parts,{type}));
 const link=document.createElement('a');
 link.href=url;
 link.download=filename;
 document.body.append(link);
 link.click();
 link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1200);
}
function exportDelivery(){
 if(!deliveryDay){say(deliverySummary());return;}
 const rows=deliveryRows(deliveryDay);
 if(!rows.length){say(deliverySummary());return;}
 const header=['配送日期','订单号','配送任务号','下单人','客户','商品','数量','单位','收货联系人和电话','配送地址','配送员','配送状态','配送备注'];
 const data=rows.map(({order,id,quantity,driver,status})=>[deliveryDay,order.id,id,ordererName(order),name(all.customers,order.customer),
   order.item,quantity,units(order.item),order.deliveryContact,order.deliveryAddress,driver,status,order.deliveryNote]);
 downloadCsv(header,data,'胡家嘴配送清单-'+deliveryDay+'.csv');
}
function downloadCsv(header,rows,filename){
 const csv=[header,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');
 downloadFile(['\ufeff',csv],'text/csv;charset=utf-8',filename);
}
function exportPending(){
 const rows=deliveryDay?work.dispatchRows(all,deliveryDay):[];
 if(!rows.length){say('没有可导出的待发货订单。');return;}
 const header=['计划配送日','订单号','配送任务号','下单人','客户','商品','待发数量','单位','收货联系人和电话','配送地址','配送员','配送状态','配送备注'];
 const data=rows.map(({order,task,day,quantity})=>[day,order.id,task?.id,ordererName(order),name(all.customers,order.customer),
   order.item,quantity,units(order.item),order.deliveryContact,order.deliveryAddress,task?name(all.people,task.driver):'',
   task?'待发货':'待分配',order.deliveryNote]);
 downloadCsv(header,data,'胡家嘴待发货清单-'+deliveryDay+'.csv');
}
function personalDeliveries(){
 return (shared?.snapshot.deliveryTasks||[]).slice().sort((a,b)=>
   Number(a.status==='已签收')-Number(b.status==='已签收')||
   (a.deliveryDate||'9999').localeCompare(b.deliveryDate||'9999')||a.id.localeCompare(b.id));
}
function personalDeliveryList(){
 const tasks=personalDeliveries();
 return panel('我的配送任务',actions(button('export-my-delivery','导出我的配送任务',false,tasks.length===0))+
   (tasks.map(task=>infoRow(task.order+' · '+task.customer,
     task.id+' · '+(task.deliveryDate||'未排期')+' · '+task.item+' '+num(task.quantity)+' '+units(task.item)+' · '+(task.channelHold||task.status)+
     ' · '+(task.address||'地址未填写'),button('view-my-delivery:'+task.id,'查看任务'),
     task.status==='待出库'&&!task.channelHold?button('act:ship:'+task.id,'确认出库'):task.status==='已出库'?button('sign:'+task.id,'登记签收'):''
   )).join('')||empty('暂无分配给你的配送任务。')));
}
function showPersonalDelivery(id){
 const task=personalDeliveries().find(item=>item.id===id);
 if(!task)return;
 modal('配送任务 '+esc(task.id),fields([
   ['关联订单',esc(task.order)],['客户',esc(task.customer)],['配送日期',esc(task.deliveryDate||'未排期')],
   ['本次配送',esc(task.item+' '+num(task.quantity)+' '+units(task.item))],['状态',esc(task.channelHold||task.status)],
   ['配送地址',esc(task.address||'—')],['收货联系人和电话',esc(task.contact||'—')],['配送备注',esc(task.note||'—')],
   ...(task.status==='已签收'?[['签收凭据',esc(task.proof||'—')],['实际签收日期',esc(task.signedOn||'待补录')]]:[])
 ])+actions(task.status==='已签收'&&!work.validDate(task.signedOn)?button('sign-date:'+task.id,'补录签收日期'):''));
}
function exportPersonalDelivery(){
 const tasks=personalDeliveries();
 if(!tasks.length){say('暂无分配给你的配送任务。');return;}
 const header=['配送任务号','订单号','客户','配送日期','商品','本次配送数量','单位','收货联系人和电话','配送地址','状态','配送备注'];
 const rows=tasks.map(task=>[task.id,task.order,task.customer,task.deliveryDate,task.item,task.quantity,units(task.item),
   task.contact,task.address,task.channelHold||task.status,task.note]);
 downloadCsv(header,rows,'胡家嘴我的配送任务-'+today()+'.csv');
}

function orders(){
 const personal=assignedDispatch()&&canReadFeature('dispatch');
 if(personal&&!canReadFeature('orders'))return heading('订单交付')+personalDeliveryList();
 const rows=all.orderList.filter(o=>!customerFilter||o.customer===customerFilter);
 const selected=find(rows,orderFilter);
 let detail='';
 if(selected){
   const f=work.finance(all,selected.id);
   const shipments=all.shipments.filter(x=>x.order===selected.id);
   const assigned=shipments.filter(x=>x.status!=='已取消').reduce((n,x)=>n+x.quantity,0);
   const addShipment=!assignedDispatch()&&canEditFeature('dispatch')&&assigned<selected.quantity&&!work.deliveryBlock(selected)?button('shipment:'+selected.id,'新增配送任务',true):'';
   const plan=shared&&(canEditFeature('orders')||canEditFeature('dispatch'))?button('plan-order:'+selected.id,'修改配送信息'):'';
   detail='<div id="order-delivery">'+panel('配送任务 · '+esc(selected.id),
    metrics([['订货',num(selected.quantity)+' '+units(selected.item)],['已分配',num(assigned)+' '+units(selected.item)],['已签收',num(f.signedQty)+' '+units(selected.item)]])+
    (shared?deliveryFields(selected):'')+(addShipment||plan?actions(addShipment,plan):'')+
    (shipments.map(s=>infoRow(s.id+' · '+name(all.people,s.driver),
      (shared?deliveryLabel(shipmentDay(s,selected))+' · ':'')+s.lot+' · '+num(s.quantity)+' '+units(selected.item)+' · '+s.status+(s.proof?' · '+s.proof:''),
      !canEditFeature('dispatch')?detailBtn('shipments',s.id):s.status==='待出库'&&!work.deliveryBlock(selected)?button('act:ship:'+s.id,'确认出库'):s.status==='已出库'?button('sign:'+s.id,'登记签收'):detailBtn('shipments',s.id))).join('')||empty('暂无配送任务。'))+
    (selected.channel?(shared?.snapshot.user.role==='admin'?actions('<a class="btn" href="/sales">查看商城订单与对账</a>'):''):actions(anchor('finance','查看应收与回款'))))+'</div>';
 }
 return heading('订单交付',orderer?'':subtitles.orders)+(personal?personalDeliveryList():shared&&canReadFeature('dispatch')?deliveryList():'')+
  panel(orderer&&shared.snapshot.user.orderScope==='own'?'我的订单':'订单清单',
   actions(add('orderList','新增订单'),orderer?add('customers','新增客户'):'',customerFilter?button('clear-customer','查看全部客户订单'):'')+
   search('搜索订单')+
   list('订单',rows.map(o=>infoRow(o.id+' · '+name(all.customers,o.customer),
     (shared?'下单 '+o.date+' · '+deliveryLabel(o.deliveryDate)+' · '+ordererName(o)+' · '+work.orderStatus(all,o):o.date)+' · '+o.item+' '+num(o.quantity)+' '+units(o.item)+(Number.isInteger(o.unitFen)?' · '+money(work.finance(all,o.id).ordered):''),
     button('select-order:'+o.id,'查看交付'),o.channel||all.shipments.some(s=>s.order===o.id)?'':editBtn('orderList',o.id))).join('')))+detail;
}
function deliveryFields(order){
 return fields([['下单人',esc(ordererName(order))],['配送日',esc(order.deliveryDate||'未排期')],
   ['收货联系人和电话',esc(order.deliveryContact||'—')],['配送地址',esc(order.deliveryAddress||'—')],['配送备注',esc(order.deliveryNote||'—')],['备注',esc(order.memo||'—')]]);
}
function balanceOrders(){
 return all.orderList.map(order=>{
   const amount=work.finance(all,order.id);
   return {order,due:amount.due,pending:amount.ordered-amount.signed};
 }).filter(row=>row.due!==0||row.pending>0);
}
function balanceLabel(field,id){
 return field==='createdBy'?(id||'下单人未记录'):name(all.customers,id);
}
function balanceGroup(field,rows){
 const groups=new Map();
 for(const {order,due,pending} of rows){
   const id=order[field]||'';
   const group=groups.get(id)||{id,count:0,due:0,pending:0};
   group.count++;
   group.due+=due;
   group.pending+=pending;
   groups.set(id,group);
 }
 const sorted=[...groups.values()].sort((a,b)=>b.due-a.due||b.pending-a.pending);
 return panel(field==='createdBy'?'按下单人查欠款':'按客户查欠款',
   sorted.map(({id,count,due,pending})=>infoRow(balanceLabel(field,id),
     '未收 '+money(due)+' · 待签收 '+money(pending)+' · '+count+' 笔',
     button('balance:'+field+':'+encodeURIComponent(id),'查看明细'))).join('')||empty('暂无欠款或待签收订单。'));
}
function showBalance(field,id){
 if(!['createdBy','customer'].includes(field))return;
 const rows=balanceOrders().filter(({order})=>(order[field]||'')===id);
 modal(esc(balanceLabel(field,id))+' · 欠款明细',rows.map(({order,due,pending})=>
   infoRow(order.id+' · '+(field==='createdBy'?name(all.customers,order.customer):ordererName(order)),
     '未收 '+money(due)+' · 待签收 '+money(pending),detailBtn('orderList',order.id,'订单详情'))).join(''));
}
const statementAmount=value=>value===null?'—':money(value);
const statementYuan=value=>value===null?'':(value/100).toFixed(2);
function monthlyStatement(){
 const {rows,cutoff,closed}=work.monthLedger(all,statementMonth,today());
 const total=rows.reduce((sum,row)=>({
   opening:sum.opening+(row.openingDue??0),period:sum.period+row.periodPaid,
   due:sum.due+(row.due??0),next:sum.next+row.nextPaid
 }),{opening:0,period:0,due:0,next:0});
 const missing=rows.filter(row=>row.unknownQty||row.undatedReceipts).length;
 const undatedReceipts=rows.some(row=>row.undatedReceipts);
 const dueLabel=closed?'月底欠款':'截至日欠款';
 return panel('月度对账',
   '<div class="delivery-toolbar"><label class="work-search">对账月份<input id="statement-month" type="month" value="'+esc(statementMonth)+'"></label>'+
   button('export-month','导出月度对账表',true)+'</div>'+
   (cutoff?'<p class="muted">'+rows.length+' 笔订单 · 对账截止 '+esc(cutoff)+(closed?'':'（本月未结束）')+' · 含往期结转订单</p>':'')+
   (missing?'<p class="notice">'+missing+' 笔订单的签收日或到账日待核。相关欠款暂不计合计。签收日期可在订单详情补录。</p>':'')+
   (rows.length?metrics([[missing?'已核对期初欠款':'期初欠款',money(total.opening)],[undatedReceipts?'已核对当月实收':'当月实收',money(total.period)],
       [missing?'已核对'+dueLabel:dueLabel,money(total.due)],[undatedReceipts?'已核对次月回款':'次月回款',money(total.next)]])+
     '<details open><summary>订单明细</summary>'+
     rows.map(({order,periodPaid,due,nextPaid,unknownQty,undatedReceipts})=>
       '<div class="statement-row"><strong>'+esc(order.id+' · '+name(all.customers,order.customer))+'</strong><small>'+
       esc(ordererName(order)+' · '+(order.deliveryAddress||'地址未填写')+' · '+order.item+' '+num(order.quantity)+' '+units(order.item))+
       '</small><small>'+esc('当月实收 '+money(periodPaid)+' · '+dueLabel+' '+statementAmount(due)+
       ' · 次月回款 '+money(nextPaid)+(unknownQty?' · 待补签收日期':'')+(undatedReceipts?' · 到账日期待核':''))+'</small>'+
       detailBtn('orderList',order.id,'订单详情')+'</div>').join('')+'</details>':empty('该月份没有可对账的记录。')));
}
function exportMonth(){
 const {rows,cutoff,closed}=work.monthLedger(all,statementMonth,today());
 if(!rows.length){say('该月份没有可导出的对账记录。');return;}
 const end=closed?'月底':'截至日';
 const header=['对账月份','对账截止日','下单日期','订单号','下单人','客户','计划配送日','配送地址','收货联系人和电话','商品','订货数量','单位',
   '订单金额（元）','期初欠款（元）','截至日已签收数量','截至日签收应收（元）','当月实收（元）',end+'欠款（元）',
   '次月回款（元）',end+'已收未抵（元）',end+'待签收金额（元）','核对状态','配送备注'];
 const data=rows.map(({order,ordered,openingDue,signedQty,signed,periodPaid,due,nextPaid,prepaid,unsigned,unknownQty,undatedReceipts})=>
   [statementMonth,cutoff,order.date,order.id,ordererName(order),name(all.customers,order.customer),order.deliveryDate,order.deliveryAddress,
     order.deliveryContact,order.item,order.quantity,units(order.item),statementYuan(ordered),statementYuan(openingDue),signedQty,
     statementYuan(signed),statementYuan(periodPaid),statementYuan(due),statementYuan(nextPaid),statementYuan(prepaid),
     statementYuan(unsigned),[unknownQty?'待补签收日期':'',undatedReceipts?'到账日期待核':''].filter(Boolean).join('、')||'已按日期核对',order.deliveryNote]);
 downloadCsv(header,data,'胡家嘴月度对账-'+statementMonth+'.csv');
}
function finance(){
 const totals=orderAmounts(all.orderList);
 const balances=shared?balanceOrders():[];
 const totalsRows=[['累计签收应收',money(totals.signed)],['已登记回款',money(totals.received)],['未收余额',money(totals.due)]];
 if(shared)totalsRows.push(['待签收金额',money(balances.reduce((sum,row)=>sum+row.pending,0))]);
 return heading('财务管理',orderer?'':'按订单确认应收、回款与分账')+(shared
   ?'<div class="balance-metrics">'+panel(orderer&&shared.snapshot.user.orderScope==='own'?'我的账款':'账款汇总',metrics(totalsRows))+'</div><div class="balance-groups">'+
     (orderer&&shared.snapshot.user.orderScope==='own'?'':balanceGroup('createdBy',balances))+balanceGroup('customer',balances)+'</div>':'')+(shared&&canReadFeature('finance')?monthlyStatement():'')+panel('订单往来',
  (shared?'':metrics(totalsRows))+
  search('搜索订单或客户')+list('订单往来',all.orderList.filter(o=>!o.channel).map(o=>{
    const f=work.finance(all,o.id);const set=all.settlements.find(x=>x.order===o.id);
    return infoRow(o.id+' · '+name(all.customers,o.customer),(shared?ordererName(o)+' · ':'')+'签收 '+money(f.signed)+' · 已收 '+money(f.received)+' · 余额 '+money(f.due)+
      (shared?' · 待签收 '+money(f.ordered-f.signed):''),detailBtn('orderList',o.id),
      canEditFeature('finance')&&f.due>0?button('receipt:'+o.id,'登记回款'):'',
      set?detailBtn('settlements',set.id,'看分账'):f.signedQty===o.quantity&&f.due===0?button('settle:'+o.id,'生成分账草案'):'');
  }).join('')))+panel('回款台账',all.receipts.map(x=>infoRow(x.id,x.order+' · '+x.date+' · '+money(x.fen))).join('')||empty('暂无回款。'));
}
function trace(){
 return heading('产品追溯','按批号从入库回查鸡群、日报与签收')+
  headingRows('入库批次',all.stock.map(x=>infoRow(x.id+' · '+x.item,'来源鸡群 '+x.batch+' · '+num(x.quantity)+' '+units(x.item),
    detailBtn('stock',x.id,'追溯'))).join(''),'批次号');
}
function settings(){
 if(orderer){
   const user=shared.snapshot.user;
   const entries=Object.entries(labels).filter(([route])=>route!=='settings'&&canAccessRoute(route));
   return heading('账号与数据')+panel('当前账号',infoRow(user.displayName||user.username,'员工账号 · '+user.username))+
     panel('我的工作栏目',entries.map(([route,label])=>row(label,'',anchor(route,'打开'))).join('')||empty('请联系总账号分配权限。'));
 }
 return heading('账号与数据')+(shared
  ?panel('共享账套',infoRow('总账号',shared.snapshot.user.username)+actions('<a class="btn" href="/imports">Excel 导入和记录</a>'))+(window.HJZAccounts?.section()||'')
  :panel('测试账套',infoRow('本浏览器保存','真实账号、组织权限和多端共享需企业后台。')+
  actions(button('export-work','导出本机业务记录'),button('reset-work','重开经营账套'),anchor('status','查看接入条件'))))+
  panel('人员目录 · 不开通登录权限',actions(add('people','新增人员'))+
  all.people.filter(x=>!x.accountUsername).map(x=>infoRow(x.name,x.id+' · '+x.role,editBtn('people',x.id))).join(''));
}
function status(){
 return heading('功能与接口','新增、修改、业务校验与接入条件')+
   panel(shared?'当前可办理事项':'这版测试账套',[
    ['home','从已保存日报、订单和回款汇总'],
    ['monitor','点位新增和导入已保留，摄像头实机接入暂停'],
    ['finance','逐单登记回款，结清后按确认协议形成分账草案'],
    ['clients','新增、编辑客户，登记多条跟进'],
    ['daily','新增不同日期、批次的日报，待审核时可改'],
    ['stock','新增产品入库、采购入库；已锁货不得改'],
    ['orders','新增和编辑未派单的订单，多订单分配送、签收'],
    ['production','新增场区与鸡群批次；已引用的批次限制修改'],
    ['patrol','新增巡查单，登记复查'],
    ['contracts','新增多份协议，草稿可改，确认后用新版本'],
    ['trace','从已入库批号回查日报、订单和签收，不重复录入'],
    ['library','登记、审核、发布、查看版本'],
    ['settings',shared?'查看当前账号、导入客户订单、维护业务人员':'新增和编辑测试人员；正式帐号、角色权限待企业端']
   ].map(([route,text])=>row(labels[route],text,anchor(route,'打开'))).join('')+
   (shared?'<p><a href="/imports">Excel 导入与记录</a> · 客户和订单保存到同一套业务账。旧系统接口按实际字段联调。</p>':'<p class="muted">公开站只保存当前浏览器测试账套。实际系统的数据不填进公开表。</p>'));
}
Object.assign(pages,{home,clients,contracts,production,daily:reports,stock:inventory,patrol,orders,finance,trace,settings,status});

function input(label,key,value='',type='text',extra=''){
 return '<label>'+label+'<input type="'+type+'" name="'+key+'" value="'+esc(value??'')+'" '+extra+'></label>';
}
function textarea(label,key,value=''){
 return '<label>'+label+'<textarea name="'+key+'" aria-label="'+esc(label)+'" rows="4" required maxlength="280">'+esc(value??'')+'</textarea></label>';
}
function select(label,key,options){return '<label>'+label+'<select name="'+key+'" aria-label="'+esc(label)+'" required>'+options+'</select></label>';}
const memoField=x=>'<label>备注（可空）<textarea name="memo" rows="2" maxlength="2000">'+esc(x.memo??'')+'</textarea></label>';
const measurement=(label,key,value,min=0)=>input(label,key,value,'number','required min="'+min+'" step="0.001"');
const dayField=(x,label='日期')=>input(label,'date',x.date||day,'date','required');
const numbers=(label,key,val,min=0)=>input(label,key,val,'number','required min="'+min+'" step="1"');
function deliveryInputs(order,required=false){
 return input('计划配送日期','deliveryDate',order.deliveryDate,'date',required?'required':'')+
   input('收货联系人和电话（可空）','deliveryContact',order.deliveryContact,'text','maxlength="80"')+
   input('配送地址（可空）','deliveryAddress',order.deliveryAddress,'text','maxlength="200"')+
   input('配送备注（可空）','deliveryNote',order.deliveryNote,'text','maxlength="250"');
}
function reportFields(x,batchOptions){
 return select('鸡群批次','batch',batchOptions)+dayField(x)+numbers('产蛋（枚）','eggs',x.eggs??0)+
   numbers('死淘（只）','loss',x.loss??0)+numbers('直售土鸡（只）','sold',x.sold??0)+
   '<label>销售记录（可空）<textarea name="salesNote" rows="2" maxlength="250">'+esc(x.salesNote??'')+'</textarea></label>'+
   measurement(shared?'饲料用量（公斤）':'用料（公斤）','feed',x.feed??0)+measurement('精料用量（公斤）','concentrate',x.concentrate??0)+
   measurement('发酵料用量（公斤）','fermented',x.fermented??0)+measurement('饮水量（升）','water',x.water??0)+
   '<p class="muted">直售只填从鸡群直接卖出的土鸡。已转商品库的土鸡由系统按签收统计。</p>'+memoField(x);
}
function feedArrivalFields(x){
 const category=Object.entries(work.feedMaterials).map(([key,label])=>
   '<option value="'+key+'"'+(key===x.material?' selected':'')+'>'+label+'</option>').join('');
 return select('场区','farm',selector(all.farms,x.farm||reportFarm))+select('用料品种','material',category)+
   dayField(x,x.opening?'期初日期':'到场日期')+measurement(x.opening?'期初数量（公斤）':'到场数量（公斤）','quantity',
   x.quantity,x.opening?0:0.001)+(x.opening?'':'<label>来料来源（可空）<input name="vendor" maxlength="100" value="'+esc(x.vendor||'')+'"></label>')+
   memoField(x);
}
const inspectionDay=()=>work.businessDay(shared?.now());
const inspectionTime=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'medium'});

function photoFields(){
 return '<label>现场拍照<input type="file" id="inspection-camera" accept="image/*" capture="environment"></label>'+
   '<label>从相册上传<input type="file" id="inspection-album" accept="image/*"></label>';
}

async function encodeInspectionPhoto(form){
 const file=form.querySelector('#inspection-camera').files[0]||form.querySelector('#inspection-album').files[0];
 if(!file)throw new Error('请拍照或从相册选择一张照片。');
 if(file.size>30*1024*1024)throw new Error('原照片超过 30 MB，请选择较小的照片。');
 const picture=new Image();
 try{
   picture.src=await new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result);
     reader.onerror=()=>reject(reader.error);
     reader.readAsDataURL(file);
   });
   await picture.decode();
 }catch{throw new Error('照片无法读取，请重新拍照或选择 JPG、PNG 照片。');}
 const maxSide=shared?1600:1080;
 const ratio=Math.min(1,maxSide/Math.max(picture.naturalWidth,picture.naturalHeight));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(picture.naturalWidth*ratio));
 canvas.height=Math.max(1,Math.round(picture.naturalHeight*ratio));
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#fff';
 ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.drawImage(picture,0,0,canvas.width,canvas.height);
 return canvas.toDataURL('image/jpeg',shared?0.8:0.72).split(',')[1];
}

function formFields(kind,x,editing){
 const id=(!shared&&!editing?input('自定义编号（可空）','id',x.id,'text','maxlength="36" placeholder="留空自动编号"'):'')+memoField(x);
 const batchOptions=selector(all.batches.filter(row=>kind!=='reports'||!reportFarm||row.farm===reportFarm||row.id===x.batch),x.batch,r=>r.id+' · '+name(all.farms,r.farm));
 if(kind==='customers')return id+input('客户名称','name',x.name,'text','required maxlength="100"')+select('客户类型','channel',choices(['团餐','批发','零售','电商','其他'],x.channel));
 if(kind==='farms')return id+input('场区名称','name',x.name,'text','required')+input('养殖负责人','owner',x.owner,'text','required');
 if(kind==='people')return id+input('人员姓名','name',x.name,'text','required maxlength="40"')+select('岗位','role',choices(['配送','仓库','财务','场长','养殖户','销售'],x.role));
 if(kind==='batches')return id+select('场区','farm',selector(all.farms,x.farm))+dayField(x,'入栏日期')+numbers('入栏数量（只）','placed',x.placed,1);
 if(kind==='reports')return reportFields(x,batchOptions);
 if(kind==='stock')return id+select('商品','item',choices(['鲜蛋','土鸡'],x.item))+dayField(x)+numbers('入库数量','quantity',x.quantity,1)+
  '<div id="egg-source">'+select('来源已审日报','report',selector(all.reports.filter(r=>r.status==='已审核'),x.report,r=>r.id+' · '+r.batch+' · '+r.date))+'</div><div id="hen-source">'+select('来源鸡群','batch',batchOptions)+'</div>';
 if(kind==='purchases'&&x.material)return feedArrivalFields(x);
 if(kind==='purchases')return id+input('供应方','vendor',x.vendor,'text','required')+input('物料名称','item',x.item,'text','required')+dayField(x)+numbers('入库数量','quantity',x.quantity,1)+select('单位','unit',choices(['公斤','件','袋'],x.unit));
 if(kind==='orderList')return id+select('客户','customer',selector(all.customers,x.customer))+
  (orderer?'<input name="date" type="hidden" value="'+esc(x.date||today())+'">':dayField(x,shared?'下单日期':'日期'))+
  select('商品','item',choices(['鲜蛋','土鸡'],x.item))+
  numbers('订货数量','quantity',x.quantity,1)+input('单价（元）','price',x.unitFen===undefined?x.price:(x.unitFen/100).toFixed(2),'number','required min="0.01" step="0.01"')+
  (shared?deliveryInputs(x,!editing):'');
 if(kind==='plan-order')return deliveryInputs(x);

 if(kind==='contracts')return input('协议编号','number',x.number,'text','required'+(editing?' readonly':''))+input('版本','version',x.version||'V1','text','required'+(editing?' readonly':''))+
  input('合作方','partner',x.partner,'text','required')+input('起始日期','start',x.start||day,'date','required')+input('截止日期','end',x.end||(shared&&!shared.snapshot.demo?'':day.slice(0,4)+'-12-31'),'date','required')+
  numbers('公司比例（%）','company',x.company??30)+numbers('养殖方比例（%）','grower',x.grower??50)+numbers('村集体比例（%）','village',x.village??20);
 if(kind==='inspections')return id+select('鸡群批次','batch',batchOptions)+
   '<label>巡查日期（北京时间）<input id="inspection-date" readonly value="'+esc(editing?x.date:inspectionDay())+'"></label>'+
   input('巡查人员','owner',x.owner??shared?.snapshot.user.displayName,'text','required maxlength="40"')+
   textarea('巡查事项','finding',x.finding);
 if(kind==='followups')return dayField(x)+textarea('跟进内容','content',x.content);
 if(kind==='shipments'){
   const order=find(all.orderList,x.order);
   const left=order.quantity-all.shipments.filter(s=>s.order===order.id).reduce((n,v)=>n+v.quantity,0);
   return select('配送员','driver',selector(deliveryPeople(),x.driver,deliveryPersonLabel))+
    select('入库批次','lot',selector(all.stock.filter(z=>z.item===order.item&&work.available(all,z.id)>0),x.lot,z=>z.id+' · '+work.available(all,z.id)+' '+units(z.item)+'可用'))+
    numbers('本次发货量 · 订单待分配 '+left,'quantity',x.quantity,1)+
    (shared?input('本次配送日期','deliveryDate',x.deliveryDate||order.deliveryDate,'date'):'');
 }
 if(kind==='receipts')return id+dayField(x,'到账日期')+input('到账金额（元）','amount',(work.finance(all,x.order).due/100).toFixed(2),'number','required min="0.01" step="0.01"');
 if(kind==='settlements'){
  const order=find(all.orderList,x.order);
  return select('生效协议版本','contract',selector(all.contracts.filter(c=>c.status==='已确认'&&order.date>=c.start&&order.date<=c.end),x.contract,c=>c.id+' · '+c.partner))+
   input('成本及调整（元）','cost',720,'number','required min="0" step="0.01"');
 }
 return '';
}
let modalState=null;
function showForm(kind,x={},editing=false,{photo=false}={}){
 modalState={kind,x,editing,photo,revision:shared?.snapshot.revision};
 const title=photo?'照片打卡':kind==='purchases'&&x.material?(x.opening?'饲料期初库存':'饲料到场登记'):kind==='plan-order'?'修改配送信息':
   (editing?'编辑':({shipments:'新增',receipts:'登记',settlements:'生成',followups:'登记'}[kind]||'新增'))+display[kind];
 modal(esc(title),'<form class="form" id="work-form">'+formFields(kind,x,editing)+
   (photo?photoFields()+(!shared?'<p class="muted">这张测试照片只保存在当前浏览器。</p>':''):'')+
   '<p class="notice" id="work-form-error" role="alert" hidden></p><div><button type="submit" class="btn primary">'+
   (photo?'提交打卡':'保存')+'</button></div></form>');
 if(kind==='stock')syncStockFields();
 if(kind==='inspections'&&!editing){
   const field=byId('inspection-date');
   const timer=setInterval(()=>{field.value=inspectionDay();},1000);
   byId('detail').addEventListener('close',()=>clearInterval(timer),{once:true});
 }
}
function syncStockFields(){
 const frm=byId('work-form'),isEgg=frm?.querySelector('[name=item]')?.value==='鲜蛋';
 for(const [id,active] of [['egg-source',isEgg],['hen-source',!isEgg]]){
  const e=byId(id);if(e){e.hidden=!active;e.querySelector('select').disabled=!active;}
 }
}
function showAction(k,id,label,key){
 const expectedDeliveryTask=assignedDispatch()?personalDeliveries().find(task=>task.id===id):undefined;
 modalState={kind:'action',k,id,key,revision:shared?.snapshot.revision,expectedDeliveryTask};
 const isSign=k==='sign', backfill=k==='record-sign-date';
 modal(label,'<form class="form" id="work-form">'+(backfill?'':input(key,'result','','text','required maxlength="280"'))+
   (isSign||backfill?input('实际签收日期','signedOn',isSign?today():'','date','required max="'+esc(today())+'"'):'')+
   '<p class="notice" id="work-form-error" role="alert" hidden></p><div><button type="submit" class="btn primary">保存</button></div></form>');
}
const fieldLabels={id:'编号',memo:'备注',name:'名称',number:'协议编号',version:'版本',partner:'合作方',channel:'客户类型',placed:'入栏只数',farm:'场区',batch:'鸡群批次',date:'日期',eggs:'产蛋（枚）',feed:'饲料（公斤）',concentrate:'精料（公斤）',fermented:'发酵料（公斤）',water:'饮水（升）',loss:'死淘（只）',sold:'直售土鸡（只）',salesNote:'销售记录',item:'商品',quantity:'数量',report:'来源日报',vendor:'供应方',unit:'单位',order:'关联订单',lot:'入库批次',driver:'配送员',proof:'签收凭据',deliveryDate:'配送日期',status:'状态',owner:'责任人',finding:'巡查事项',review:'复查结果',start:'起始日',end:'截止日',company:'公司',grower:'养殖合作方',village:'村集体',cost:'成本',profit:'可分配利润',contract:'协议版本',fen:'回款金额'};
function details(kind,id){
 const rec=find(all[kind],id);if(!rec)return;
 if(kind==='customers'){
  const orders=all.orderList.filter(o=>o.customer===id), totals=orderAmounts(orders);
  modal(esc(rec.name),fields([['客户号',esc(id)],['客户类型',esc(rec.channel)],...(canReadFeature('finance')?[['订单数',orders.length],['未收余额',money(totals.due)]]:[]) ] )+
   actions(button('customer-orders:'+id,'看该客户订单'),editBtn('customers',id),button('follow:'+id,'登记跟进'))+
   '<h3>跟进记录</h3>'+(all.followups.filter(f=>f.customer===id).map(f=>infoRow(f.date,f.content)).join('')||empty('暂无跟进。')));return;
 }
 if(kind==='orderList'){
  const f=work.finance(all,id);
  modal(esc(id),fields([['客户',esc(name(all.customers,rec.customer))],
   ...(Number.isInteger(rec.unitFen)?[['订单金额',money(f.ordered)]]:[]),['已签收',num(f.signedQty)+' '+units(rec.item)],
   ...(rec.channel?[['结算渠道',esc(rec.channel)]]:canReadFeature('finance')?[['已收',money(f.received)],['应收余额',money(f.due)],['待签收金额',money(f.ordered-f.signed)]]:[])])+
   (shared?deliveryFields(rec):'')+
   '<h3>本单凭据</h3>'+
   all.shipments.filter(x=>x.order===id&&x.status==='已签收').map(x=>infoRow(x.proof||x.id,
     x.id+' · '+name(all.people,x.driver)+' · '+(work.validDate(x.signedOn)?x.signedOn:'签收日期待补'),
     shared&&canEditFeature('dispatch')&&!work.validDate(x.signedOn)?button('sign-date:'+x.id,'补录签收日期'):'')).join('')+
   all.receipts.filter(x=>x.order===id).map(x=>infoRow(x.id,x.date+' · '+money(x.fen))).join(''));return;
 }
 const displayed=Object.entries(rec).filter(([k])=>fieldLabels[k]).map(([k,v])=>[fieldLabels[k],
  ['cost','profit','fen'].includes(k)||kind==='settlements'&&['company','grower','village'].includes(k)?money(v):
  kind==='contracts'&&['company','grower','village'].includes(k)?v+'%':esc(v)]);
 let more='';
 if(kind==='inspections'){
   if(rec.recordedAt)displayed.push(['登记时间（北京时间）',esc(inspectionTime.format(new Date(rec.recordedAt)))]);
   if(rec.recordedBy)displayed.push(['登记账号',esc(rec.recordedBy)]);
   const source=shared&&rec.hasPhoto?'/api/inspections/'+encodeURIComponent(id)+'/photo':
     !shared&&rec.photoData?'data:image/jpeg;base64,'+rec.photoData:'';
   if(source)more='<h3>打卡照片</h3><img class="inspection-photo" alt="巡查打卡照片" src="'+esc(source)+'">';
 }
 if(kind==='stock'){
   more='<h3>批次去向</h3>'+(all.shipments.filter(x=>x.lot===id).map(s=>infoRow(s.order+' · '+s.id,num(s.quantity)+' '+units(rec.item)+' · '+s.status+(s.proof?' · '+s.proof:''))).join('')||empty('暂无交付。'));
 }
 modal(esc(id),fields(displayed)+more);
}
document.addEventListener('click',async event=>{
 const c=event.target.closest('[data-work]');if(!c||!canUseWorkButton(c.dataset.work))return;
 const [what,a,v]=c.dataset.work.split(':');
 try{
  if(!shared&&what==='export-work'){
    downloadFile([JSON.stringify({version:4,data:all},null,2)],'application/json','胡家嘴本机测试账套.json');
  }
  if(shared&&what==='view-my-delivery')showPersonalDelivery(a);
  if(shared&&what==='export-my-delivery'){await shared.refresh();exportPersonalDelivery();}
  if(shared&&what==='export-delivery'){await shared.refresh();exportDelivery();}
  if(shared&&what==='export-pending'){await shared.refresh();exportPending();}
  if(shared&&what==='export-month'){await shared.refresh();exportMonth();}
  if(shared&&what==='dispatch-batch')confirmDispatch();
  if(shared&&what==='dispatch-select'){
    for(const {order} of pendingDispatch())selectedDispatchOrders.add(order.id);
    render(false);
  }
  if(shared&&what==='balance')showBalance(a,decodeURIComponent(v));
  if(shared&&what==='plan-order'){
    const order=find(all.orderList,a);
    if(order)showForm('plan-order',order);
  }
  if(!shared&&what==='reset-work')modal('重开经营账套','<p>清除本浏览器新增的客户、批次、协议和业务单据。监控点位与知识资料保留。</p>'+actions(button('reset-confirm-work','确认重开',true)));
  if(!shared&&what==='reset-confirm-work'){all=work.fresh();reportDay=day;orderFilter='';customerFilter='';persist('经营账套已重开。');}
  if(what==='create')showForm(a);
  if(what==='inspection-photo')showForm('inspections',{},false,{photo:true});
  if(what==='feed-arrival'||what==='feed-opening')showForm('purchases',{material:'feed',farm:reportFarm,opening:what==='feed-opening'});
  if(what==='home-create'&&shared){
    window.addEventListener('hashchange',()=>showForm(a),{once:true});
    location.hash=v;
  }
  if(what==='edit')showForm(a,find(all[a],v),true);
  if(what==='view')details(a,v);
  if(what==='follow')showForm('followups',{customer:a});
  if(what==='report-for')showForm('reports',{batch:a,date:reportDay});
  if(what==='shipment')showForm('shipments',{order:a});
  if(what==='receipt')showForm('receipts',{order:a});
  if(what==='settle')showForm('settlements',{order:a});
  if(what==='newversion'){
    const old=find(all.contracts,a);
    showForm('contracts',{...old,version:''});
  }
  if(what==='act'){
    if(shared){
      const expectedDeliveryTask=assignedDispatch()?personalDeliveries().find(task=>task.id===v):undefined;
      await shared.send({space:'work',verb:'action',kind:a,id:v,expectedDeliveryTask});
    }
    else work.action(all,a,v);
    persist('已保存。');
  }
  if(what==='sign')showAction('sign',a,'登记签收','签收凭据编号');
  if(what==='sign-date')showAction('record-sign-date',a,'补录实际签收日期');
  if(what==='review')showAction('inspection-close',a,'登记巡查复查','复查结果');
  if(what==='select-order'){
    orderFilter=a;
    render(false);
    if(shared)byId('order-delivery')?.scrollIntoView({block:'start'});
  }
  if(what==='clear-customer'){customerFilter='';render(false);}
  if(what==='customer-orders'){
    customerFilter=a;orderFilter='';byId('detail').close();
    if(current==='orders')render();else location.hash='orders';
  }
 }catch(error){say(error.message);}
});
document.addEventListener('submit',async event=>{
 if(event.target.getAttribute('id')!=='work-form'||!modalState)return;
 event.preventDefault();
 const values=Object.fromEntries(new FormData(event.target));
 const context=modalState;
 const actionValue=context.k==='sign'?{proof:values.result,date:values.signedOn}:
   context.k==='record-sign-date'?values.signedOn:values.result;
 const submitButton=event.target.querySelector('[type=submit]');
 if(submitButton.disabled)return;
 const errorOutput=byId('work-form-error');
 if(errorOutput)errorOutput.hidden=true;
 submitButton.disabled=true;
 try{
  if(shared){
    if(context.kind==='batch-ship'){
      await shared.send({space:'work',verb:'action',kind:'batch-ship',
        data:{extra:{cutoff:context.cutoff,orders:context.orders,driver:values.driver}}},context.revision);
      for(const id of context.orders)selectedDispatchOrders.delete(id);
      modalState=null;
      persist('已发货 '+context.orders.length+' 笔，请在订单交付登记后续签收。');
      return;
    }
    if(context.kind==='action')await shared.send({space:'work',verb:'action',kind:context.k,id:context.id,
      data:{extra:actionValue},expectedDeliveryTask:context.expectedDeliveryTask},context.revision);
    else if(context.kind==='plan-order')await shared.send({space:'work',verb:'action',kind:'plan-order',id:context.x.id,data:values},context.revision);
    else{
      const data={...context.x,...values};
      delete data.createdBy;
      const result=context.photo?await shared.checkIn(data,await encodeInspectionPhoto(event.target),context.revision):
        await shared.send({space:'work',verb:context.editing?'edit':'create',kind:context.kind,id:context.x.id,data},context.revision);
      const savedId=context.editing?context.x.id:result.work[context.kind]?.at(-1)?.id;
      if(context.kind==='orderList')orderFilter=savedId||'';
      if(context.kind==='reports')reportDay=data.date;
      if(orderer&&current==='orders'&&context.kind==='customers'&&savedId){
        showForm('orderList',{customer:savedId});
        return;
      }
    }
  }
  else if(context.photo){
   const photoData=await encodeInspectionPhoto(event.target);
   const latest=JSON.parse(localStorage.getItem(key));
   const current=latest?.version===4?latest.data:all;
   const next={...current,inspections:current.inspections.slice()};
   const row=work.create(next,'inspections',{...context.x,...values});
   row.hasPhoto=true;
   row.photoData=photoData;
   try{saveLocalWork(next);}catch{throw new Error('浏览器未能保存照片，请检查可用空间或选一张较小的照片。');}
   all=next;
   modalState=null;
   showSaved('照片打卡已保存。');
   return;
  }
  else if(context.kind==='action'){work.action(all,context.k,context.id,actionValue);}
  else{
   const merged={...context.x,...values};
   const result=context.editing?work.edit(all,context.kind,context.x.id,merged):work.create(all,context.kind,merged);
   if(context.kind==='orderList')orderFilter=result.id;
   if(context.kind==='reports')reportDay=result.date;
  }
  modalState=null;persist(context.photo?'照片打卡已保存。':'记录已保存。');
 }catch(error){
  if(errorOutput){errorOutput.textContent=error.message;errorOutput.hidden=false;}
  else say(error.message);
 }
 finally{submitButton.disabled=false;}
});
document.addEventListener('input',event=>{
 if(event.target.id!=='work-search')return;
 const term=event.target.value.trim().toLowerCase();
 for(const row of byId('work-list').querySelectorAll('.list-row'))row.hidden=!row.textContent.toLowerCase().includes(term);
});
document.addEventListener('change',event=>{
 const photoInputs={'inspection-camera':'inspection-album','inspection-album':'inspection-camera'};
 if(Object.hasOwn(photoInputs,event.target.id)&&event.target.files.length){
   byId(photoInputs[event.target.id]).value='';
 }
 if(event.target.id==='report-day'&&event.target.value){reportDay=event.target.value;render(false);}
 if(event.target.id==='farm-ledger-filter'){reportFarm=event.target.value;render(false);}
 if(event.target.id==='delivery-day'){
   deliveryDay=event.target.value;
   selectedDispatchOrders.clear();
   render(false);
 }
 if(event.target.id==='statement-month'){
   statementMonth=event.target.value;
   render(false);
 }
 if(event.target.dataset.dispatchOrder){
   if(event.target.checked)selectedDispatchOrders.add(event.target.dataset.dispatchOrder);
   else selectedDispatchOrders.delete(event.target.dataset.dispatchOrder);
 }
 if(event.target.name==='item'&&event.target.closest('#work-form')&&modalState?.kind==='stock')syncStockFields();
});
if(shared)shared.subscribe(snapshot=>{
 all=snapshot.work;
 if(byId('detail').open)return;
 const active=document.activeElement;
 const field=['work-search','point-filter','doc-filter'].includes(active?.id)?active:null;
 const value=field?.value;
 render(false);
 if(field){
   const replacement=byId(field.id);
   if(replacement){replacement.value=value;replacement.dispatchEvent(new Event('input',{bubbles:true}));replacement.focus();}
 }
});
render();
})();