(() => {
'use strict';

const work=window.WorkOrders;
const key='hujiazui-workbench-v4';
const day=work.DAY;
let all;
try{
  const previous=JSON.parse(localStorage.getItem(key));
  all=previous?.version===4?previous.data:work.fresh(book);
}catch{all=work.fresh(book);}
let orderFilter='',customerFilter='',reportDay=day;
const display={customers:'客户',farms:'场区',people:'人员',batches:'鸡群批次',reports:'日报',stock:'产品入库',purchases:'采购入库',orderList:'订单',shipments:'配送任务',receipts:'回款',contracts:'合作协议',inspections:'巡查记录',settlements:'分账草案',followups:'跟进记录'};
const units=item=>item==='土鸡'?'只':'枚';
const name=(items,id)=>find(items,id)?.name||id;
const selector=(items,selected,desc=x=>x.id+' · '+(x.name||''))=>'<option value="">请选择</option>'+items.map(x=>'<option value="'+escapeText(x.id)+'"'+(x.id===selected?' selected':'')+'>'+escapeText(desc(x))+'</option>').join('');
const choices=(arr,value)=>arr.map(x=>'<option'+(x===value?' selected':'')+'>'+escapeText(x)+'</option>').join('');
const button=(action,label,primary=false)=>'<button type="button" class="btn'+(primary?' primary':'')+'" data-work="'+escapeText(action)+'">'+escapeText(label)+'</button>';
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
function saveLocalWork(state){localStorage.setItem(key,JSON.stringify({version:4,data:state}));}
function showSaved(message){
  if(byId('detail').open)byId('detail').close();
  render(false);
  say(message);
}
function persist(message){
  try{saveLocalWork(all);}catch{message+=' 本浏览器未能持久保存。';}
  showSaved(message);
}
function editBtn(kind,id,label='编辑'){return button('edit:'+kind+':'+id,label);}
function detailBtn(kind,id,label='查看'){return button('view:'+kind+':'+id,label);}
function orderAmounts(orders){
  return orders.reduce((a,x)=>{const f=work.finance(all,x.id);return {due:a.due+f.due,signed:a.signed+f.signed,received:a.received+f.received};},{due:0,signed:0,received:0});
}
function home(){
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
      const orders=all.orderList.filter(o=>o.customer===c.id);const funds=orderAmounts(orders);
      return infoRow(c.name,c.id+' · '+c.channel+' · '+orders.length+' 笔订单 · 未收 '+money(funds.due),detailBtn('customers',c.id),editBtn('customers',c.id),button('follow:'+c.id,'登记跟进'));
    }).join('')));
}
function contracts(){
 return heading('合作协议',subtitles.contracts)+panel('协议清单',actions(add('contracts'))+search('搜索协议')+
  list('协议',all.contracts.map(c=>infoRow(c.number+' · '+c.version,c.partner+' · '+c.start+' 至 '+c.end+' · '+c.status,
    detailBtn('contracts',c.id),c.status==='待确认'?editBtn('contracts',c.id):button('newversion:'+c.id,'新增版本'),
    c.status==='待确认'?button('act:contract-approve:'+c.id,'确认生效'):'')).join('')));
}
function production(){
 return heading('鸡群批次',subtitles.production)+panel('场区',actions(add('farms'))+
  all.farms.map(f=>infoRow(f.name,f.id+' · '+f.owner,editBtn('farms',f.id))).join(''))+
  panel('批次档案',actions(add('batches','新增鸡群批次'))+search('搜索批次')+
  list('鸡群批次',all.batches.map(x=>infoRow(x.id,name(all.farms,x.farm)+' · '+x.date+' 入栏 · '+num(x.placed)+' 只',
    detailBtn('batches',x.id),!all.reports.some(r=>r.batch===x.id)&&!all.inspections.some(r=>r.batch===x.id)&&!all.stock.some(r=>r.batch===x.id)?editBtn('batches',x.id):'')).join('')));
}
function reports(){
 const data=all.reports.filter(x=>x.date===reportDay), audited=data.filter(x=>x.status==='已审核');
 const signedEggs=audited.reduce((n,x)=>n+x.eggs,0),feed=audited.reduce((n,x)=>n+x.feed,0);
 const missing=all.batches.filter(x=>x.date<=reportDay&&!data.some(r=>r.batch===x.id));
 return heading('养殖日报','按日期查看农户上报和公司审核汇总')+panel('当日汇总',
  '<label class="work-search">日报日期<input id="report-day" type="date" value="'+esc(reportDay)+'"></label>'+
  metrics([['已审核',audited.length+' 条'],['审核产蛋',num(signedEggs)+' 枚'],['审核用料',num(feed)+' 公斤']])+
  '<p class="muted">未报 '+missing.length+' 批。待审核数据不计入合计。</p>'+actions(add('reports','新增养殖日报')))+
  headingRows('农户与批次明细',data.map(r=>{
    const batch=find(all.batches,r.batch), farm=find(all.farms,batch?.farm);
    return infoRow(r.id+' · '+r.batch,(farm?.name||'')+' · '+(farm?.owner||'')+' · '+r.status+' · '+num(r.eggs)+' 枚',
      detailBtn('reports',r.id),r.status==='待审核'?editBtn('reports',r.id):'',r.status==='待审核'?button('act:report-approve:'+r.id,'审核通过'):'');
  }).concat(missing.map(x=>infoRow(x.id+' · '+name(all.farms,x.farm),'未上报',button('report-for:'+x.id,'填这批日报')))).join(''),'日报');
}
function inventory(){
 const stocks=all.stock.map(x=>infoRow(x.id+' · '+x.item,x.batch+' · 入库 '+num(x.quantity)+' '+units(x.item)+' · 可用 '+num(work.available(all,x.id))+' '+units(x.item),
  detailBtn('stock',x.id),all.shipments.some(s=>s.lot===x.id)?'':editBtn('stock',x.id)));
 return heading('采购库存','产品库存和物料采购分列')+
   panel('产品入库',actions(add('stock','新增产品入库'))+search('搜索产品批号')+list('产品入库',stocks.join('')))+
   panel('采购入库',actions(add('purchases','新增采购入库'))+
     (all.purchases.map(x=>infoRow(x.id+' · '+x.item,x.vendor+' · '+num(x.quantity)+' '+x.unit+' · '+x.date,editBtn('purchases',x.id))).join('')||empty('暂无采购入库。')));
}
function patrol(){
 return heading('巡查记录','同时管理多个鸡群的巡查与复查')+panel('巡查台账',
  actions(add('inspections','新增巡查记录'),button('inspection-photo','照片打卡'))+
  '<div class="notice">两台手机要查看同一条巡查，请先连 NetBird，再登录共享巡查。</div>'+
  actions('<a class="btn" href="http://100.73.63.234:8784/workbench#patrol" rel="noreferrer">进入共享巡查</a>')+
  search('搜索巡查单')+list('巡查记录',all.inspections.map(x=>infoRow(x.id+' · '+x.batch,
    [x.date,x.owner,x.status,x.hasPhoto?'已拍照打卡':'',x.finding].filter(Boolean).join(' · '),
    detailBtn('inspections',x.id),x.status==='待复查'?editBtn('inspections',x.id):'',x.status==='待复查'?button('review:'+x.id,'登记复查'):'')).join('')));
}
function orders(){
 const rows=all.orderList.filter(o=>!customerFilter||o.customer===customerFilter);
 const selected=find(rows,orderFilter);
 let detail='';
 if(selected){
   const f=work.finance(all,selected.id);
   const shipments=all.shipments.filter(x=>x.order===selected.id);
   const assigned=shipments.reduce((n,x)=>n+x.quantity,0);
   detail=panel('配送任务 · '+esc(selected.id),metrics([['订货',num(selected.quantity)+' '+units(selected.item)],['已分配',num(assigned)+' '+units(selected.item)],['已签收',num(f.signedQty)+' '+units(selected.item)]])+
    (assigned<selected.quantity?actions(button('shipment:'+selected.id,'新增配送任务',true)):'')+
    (shipments.map(s=>infoRow(s.id+' · '+name(all.people,s.driver),s.lot+' · '+num(s.quantity)+' '+units(selected.item)+' · '+s.status+(s.proof?' · '+s.proof:''),
      s.status==='待出库'?button('act:ship:'+s.id,'确认出库'):s.status==='已出库'?button('sign:'+s.id,'登记签收'):detailBtn('shipments',s.id))).join('')||empty('暂无配送任务。'))+
    actions(anchor('finance','查看应收与回款')));
 }
 return heading('订单交付',subtitles.orders)+panel('订单清单',
  actions(add('orderList','新增订单'),customerFilter?button('clear-customer','查看全部客户订单'):'')+search('搜索订单')+
  list('订单',rows.map(o=>infoRow(o.id+' · '+name(all.customers,o.customer),
    o.date+' · '+o.item+' '+num(o.quantity)+' '+units(o.item)+' · '+money(work.finance(all,o.id).ordered),
    button('select-order:'+o.id,'查看交付'),all.shipments.some(s=>s.order===o.id)?'':editBtn('orderList',o.id))).join('')))+detail;
}
function finance(){
 const totals=orderAmounts(all.orderList);
 return heading('财务管理','按订单确认应收、回款与分账')+panel('订单往来',
  metrics([['累计签收应收',money(totals.signed)],['已登记回款',money(totals.received)],['未收余额',money(totals.due)]])+
  search('搜索订单或客户')+list('订单往来',all.orderList.map(o=>{
    const f=work.finance(all,o.id);const set=all.settlements.find(x=>x.order===o.id);
    return infoRow(o.id+' · '+name(all.customers,o.customer),'签收 '+money(f.signed)+' · 已收 '+money(f.received)+' · 余额 '+money(f.due),
      detailBtn('orderList',o.id),f.due>0?button('receipt:'+o.id,'登记回款'):'',
      set?detailBtn('settlements',set.id,'看分账'):f.signedQty===o.quantity&&f.due===0?button('settle:'+o.id,'生成分账草案'):'');
  }).join('')))+panel('回款台账',all.receipts.map(x=>infoRow(x.id,x.order+' · '+x.date+' · '+money(x.fen))).join('')||empty('暂无回款。'));
}
function trace(){
 return heading('产品追溯','按批号从入库回查鸡群、日报与签收')+
  headingRows('入库批次',all.stock.map(x=>infoRow(x.id+' · '+x.item,'来源鸡群 '+x.batch+' · '+num(x.quantity)+' '+units(x.item),
    detailBtn('stock',x.id,'追溯'))).join(''),'批次号');
}
function settings(){
 return heading('账号与数据')+panel('测试账套',infoRow('本浏览器保存','真实账号、组织权限和多端共享需企业后台。')+
  actions(button('export-work','导出本机业务记录'),button('reset-work','重开经营账套'),anchor('status','查看接入条件')))+
  panel('人员目录 · 不开通登录权限',actions(add('people','新增人员'))+
  all.people.map(x=>infoRow(x.name,x.id+' · '+x.role,editBtn('people',x.id))).join(''));
}
function status(){
 return heading('功能与接口','新增、修改、业务校验与接入条件')+
   panel('这版测试账套',[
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
    ['settings','新增和编辑测试人员；正式帐号、角色权限待企业端']
   ].map(([route,text])=>row(labels[route],text,anchor(route,'打开'))).join('')+
   '<p class="muted">公开站只保存当前浏览器测试账套。Excel 和旧系统接口在本机接入台独立验证，实际系统的数据不填进这张公开表。</p>');
}
Object.assign(pages,{home,clients,contracts,production,daily:reports,stock:inventory,patrol,orders,finance,trace,settings,status});

function input(label,key,value='',type='text',extra=''){
 return '<label>'+label+'<input type="'+type+'" name="'+key+'" value="'+esc(value??'')+'" '+extra+'></label>';
}
function textarea(label,key,value=''){
 return '<label>'+label+'<textarea name="'+key+'" aria-label="'+esc(label)+'" rows="4" required maxlength="280">'+esc(value??'')+'</textarea></label>';
}
function select(label,key,options){return '<label>'+label+'<select name="'+key+'" aria-label="'+esc(label)+'" required>'+options+'</select></label>';}
const idField=x=>input('自定义编号（可空）','id',x.id,'text','maxlength="36" placeholder="留空自动编号"');
const dayField=(x,label='日期')=>input(label,'date',x.date||day,'date','required');
const numbers=(label,key,val,min=0)=>input(label,key,val,'number','required min="'+min+'" step="1"');
const inspectionDay=()=>work.businessDay();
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
 const maxSide=1080;
 const ratio=Math.min(1,maxSide/Math.max(picture.naturalWidth,picture.naturalHeight));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(picture.naturalWidth*ratio));
 canvas.height=Math.max(1,Math.round(picture.naturalHeight*ratio));
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#fff';
 ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.drawImage(picture,0,0,canvas.width,canvas.height);
 return canvas.toDataURL('image/jpeg',0.72).split(',')[1];
}
function formFields(kind,x,editing){
 const id=editing?'':idField(x);
 const batchOptions=selector(all.batches,x.batch,r=>r.id+' · '+name(all.farms,r.farm));
 if(kind==='customers')return id+input('客户名称','name',x.name,'text','required maxlength="100"')+select('客户类型','channel',choices(['团餐','批发','零售','电商','其他'],x.channel));
 if(kind==='farms')return id+input('场区名称','name',x.name,'text','required')+input('养殖负责人','owner',x.owner,'text','required');
 if(kind==='people')return id+input('人员姓名','name',x.name,'text','required maxlength="40"')+select('岗位','role',choices(['配送','仓库','财务','场长','养殖户','销售'],x.role));
 if(kind==='batches')return id+select('场区','farm',selector(all.farms,x.farm))+dayField(x,'入栏日期')+numbers('入栏数量（只）','placed',x.placed,1);
 if(kind==='reports')return select('鸡群批次','batch',batchOptions)+dayField(x)+numbers('产蛋（枚）','eggs',x.eggs)+numbers('用料（公斤）','feed',x.feed)+numbers('死亡（只）','loss',x.loss??0);
 if(kind==='stock')return id+select('商品','item',choices(['鲜蛋','土鸡'],x.item))+dayField(x)+numbers('入库数量','quantity',x.quantity,1)+
  '<div id="egg-source">'+select('来源已审日报','report',selector(all.reports.filter(r=>r.status==='已审核'),x.report,r=>r.id+' · '+r.batch+' · '+r.date))+'</div><div id="hen-source">'+select('来源鸡群','batch',batchOptions)+'</div>';
 if(kind==='purchases')return id+input('供应方','vendor',x.vendor,'text','required')+input('物料名称','item',x.item,'text','required')+dayField(x)+numbers('入库数量','quantity',x.quantity,1)+select('单位','unit',choices(['公斤','件','袋'],x.unit));
 if(kind==='orderList')return id+select('客户','customer',selector(all.customers,x.customer))+dayField(x)+select('商品','item',choices(['鲜蛋','土鸡'],x.item))+
  numbers('订货数量','quantity',x.quantity,1)+input('单价（元）','price',x.unitFen===undefined?x.price:(x.unitFen/100).toFixed(2),'number','required min="0.01" step="0.01"');
 if(kind==='contracts')return input('协议编号','number',x.number,'text','required'+(editing?' readonly':''))+input('版本','version',x.version||'V1','text','required'+(editing?' readonly':''))+
  input('合作方','partner',x.partner,'text','required')+input('起始日期','start',x.start||day,'date','required')+input('截止日期','end',x.end||'2026-12-31','date','required')+
  numbers('公司比例（%）','company',x.company??30)+numbers('养殖方比例（%）','grower',x.grower??50)+numbers('村集体比例（%）','village',x.village??20);
 if(kind==='inspections')return id+select('鸡群批次','batch',batchOptions)+
   '<label>巡查日期（北京时间）<input id="inspection-date" readonly value="'+esc(editing?x.date:inspectionDay())+'"></label>'+
   input('巡查人员','owner',x.owner,'text','required maxlength="40"')+textarea('巡查事项','finding',x.finding);
 if(kind==='followups')return dayField(x)+textarea('跟进内容','content',x.content);
 if(kind==='shipments'){
   const order=find(all.orderList,x.order);
   const left=order.quantity-all.shipments.filter(s=>s.order===order.id).reduce((n,v)=>n+v.quantity,0);
   return select('配送员','driver',selector(all.people.filter(p=>p.role==='配送'),x.driver))+
    select('入库批次','lot',selector(all.stock.filter(z=>z.item===order.item&&work.available(all,z.id)>0),x.lot,z=>z.id+' · '+work.available(all,z.id)+' '+units(z.item)+'可用'))+
    numbers('本次发货量 · 订单待分配 '+left,'quantity',x.quantity,1);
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
 modalState={kind,x,editing,photo};
 const title=photo?'照片打卡':(editing?'编辑':({shipments:'新增',receipts:'登记',settlements:'生成',followups:'登记'}[kind]||'新增'))+display[kind];
 modal(esc(title),'<form class="form" id="work-form">'+formFields(kind,x,editing)+
   (photo?photoFields()+'<p class="muted">这张测试照片只保存在当前浏览器。</p>':'')+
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
 modalState={kind:'action',k,id,key};
 modal(label,'<form class="form" id="work-form">'+input(key,'result','','text','required maxlength="280"')+
 '<div><button type="submit" class="btn primary">保存</button></div></form>');
}
const fieldLabels={id:'编号',name:'名称',number:'协议编号',version:'版本',partner:'合作方',channel:'客户类型',placed:'入栏只数',farm:'场区',batch:'鸡群批次',date:'日期',eggs:'产蛋',feed:'用料（公斤）',loss:'死亡只数',item:'商品',quantity:'数量',report:'来源日报',vendor:'供应方',unit:'单位',order:'关联订单',lot:'入库批次',driver:'配送员',proof:'签收凭据',status:'状态',owner:'责任人',finding:'巡查事项',review:'复查结果',start:'起始日',end:'截止日',company:'公司',grower:'养殖合作方',village:'村集体',cost:'成本',profit:'可分配利润',contract:'协议版本',fen:'回款金额'};
function details(kind,id){
 const rec=find(all[kind],id);if(!rec)return;
 if(kind==='customers'){
  const orders=all.orderList.filter(o=>o.customer===id), totals=orderAmounts(orders);
  modal(esc(rec.name),fields([['客户号',esc(id)],['客户类型',esc(rec.channel)],['订单数',orders.length],['未收余额',money(totals.due)]])+
   actions(button('customer-orders:'+id,'看该客户订单'),editBtn('customers',id),button('follow:'+id,'登记跟进'))+
   '<h3>跟进记录</h3>'+(all.followups.filter(f=>f.customer===id).map(f=>infoRow(f.date,f.content)).join('')||empty('暂无跟进。')));return;
 }
 if(kind==='orderList'){
  const f=work.finance(all,id);
  modal(esc(id),fields([['客户',esc(name(all.customers,rec.customer))],['订单金额',money(f.ordered)],['已签收',num(f.signedQty)+' '+units(rec.item)],['已收',money(f.received)],['应收余额',money(f.due)]])+
   '<h3>本单凭据</h3>'+
   all.shipments.filter(x=>x.order===id&&x.proof).map(x=>infoRow(x.proof,x.id+' · '+name(all.people,x.driver))).join('')+
   all.receipts.filter(x=>x.order===id).map(x=>infoRow(x.id,x.date+' · '+money(x.fen))).join(''));return;
 }
 const displayed=Object.entries(rec).filter(([k])=>fieldLabels[k]).map(([k,v])=>[fieldLabels[k],
  ['cost','profit','fen'].includes(k)||kind==='settlements'&&['company','grower','village'].includes(k)?money(v):
  kind==='contracts'&&['company','grower','village'].includes(k)?v+'%':esc(v)]);
 let more='';
 if(kind==='inspections'){
   if(rec.recordedAt)displayed.push(['登记时间（北京时间）',esc(inspectionTime.format(new Date(rec.recordedAt)))]);
   if(rec.photoData)more='<h3>打卡照片</h3><img class="inspection-photo" alt="巡查打卡照片" src="data:image/jpeg;base64,'+
     esc(rec.photoData)+'">';
 }
 if(kind==='stock'){
   more='<h3>批次去向</h3>'+(all.shipments.filter(x=>x.lot===id).map(s=>infoRow(s.order+' · '+s.id,num(s.quantity)+' '+units(rec.item)+' · '+s.status+(s.proof?' · '+s.proof:''))).join('')||empty('暂无交付。'));
 }
 modal(esc(id),fields(displayed)+more);
}
document.addEventListener('click',event=>{
 const c=event.target.closest('[data-work]');if(!c)return;
 const [what,a,v]=c.dataset.work.split(':');
 try{
  if(what==='export-work'){
    const blob=new Blob([JSON.stringify({version:4,data:all},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=url;link.download='胡家嘴本机测试账套.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  if(what==='reset-work')modal('重开经营账套','<p>清除本浏览器新增的客户、批次、协议和业务单据。监控点位与知识资料保留。</p>'+actions(button('reset-confirm-work','确认重开',true)));
  if(what==='reset-confirm-work'){all=work.fresh();reportDay=day;orderFilter='';customerFilter='';persist('经营账套已重开。');}
  if(what==='create')showForm(a);
  if(what==='inspection-photo')showForm('inspections',{},false,{photo:true});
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
  if(what==='act'){work.action(all,a,v);persist('已保存。');}
  if(what==='sign')showAction('sign',a,'登记签收','签收凭据编号');
  if(what==='review')showAction('inspection-close',a,'登记巡查复查','复查结果');
  if(what==='select-order'){orderFilter=a;render(false);}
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
 const submitButton=event.target.querySelector('[type=submit]');
 if(submitButton.disabled)return;
 const errorOutput=byId('work-form-error');
 if(errorOutput)errorOutput.hidden=true;
 submitButton.disabled=true;
 try{
  if(context.photo){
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
  if(context.kind==='action'){work.action(all,context.k,context.id,values.result);}
  else{
   const merged={...context.x,...values};
   const result=context.editing?work.edit(all,context.kind,context.x.id,merged):work.create(all,context.kind,merged);
   if(context.kind==='orderList')orderFilter=result.id;
   if(context.kind==='reports')reportDay=result.date;
  }
  modalState=null;persist('记录已保存。');
 }catch(error){
  if(errorOutput){errorOutput.textContent=error.message;errorOutput.hidden=false;}
  else say(error.message);
 }finally{submitButton.disabled=false;}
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
 if(event.target.name==='item'&&event.target.closest('#work-form')&&modalState?.kind==='stock')syncStockFields();
});
render();
})();