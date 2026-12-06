'use strict';

const byId = id => document.getElementById(id);
const storageKey = 'hujiazui-public-demo-v2';
const batch = 'JC-1206-01';
const eggLot = 'DP-1206-01';
const order = 'DD-1206-01';
const client = '东岭团餐（虚构）';
const qty = 1200;
const excluded = 200;
const priceFen = 90;
const costFen = 72000;
const orderFen = qty * priceFen;
const profitFen = orderFen - costFen;
const integer = new Intl.NumberFormat('zh-CN');
const currency = new Intl.NumberFormat('zh-CN', {style:'currency', currency:'CNY'});
const num = value => integer.format(value);
const money = value => currency.format(value / 100);
const example = {stage:0, eggs:3200, feed:450, death:0, alert:false, contact:false};
const labels = {
  home:'工作台', monitor:'鸡场监控', finance:'财务管理', clients:'客户管理',
  daily:'养殖日报', stock:'采购库存', orders:'订单交付', production:'鸡群批次',
  patrol:'巡查记录', contracts:'合作协议', trace:'产品追溯', library:'资料柜',
  settings:'账号与数据', status:'功能与接入'
};
const stageNames = ['待填日报','待分拣','待配货','待出库','待签收','待收款','待分账','草案待确认'];
const flowParts = [
  ['daily','养殖日报',0,1],['stock','分拣入库',1,2],
  ['orders','订单交付',2,5],['finance','回款分账',5,7]
];
let state = readState();
let current = 'home';
let toastTimer;

function readState(){
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey));
    if (raw && Number.isInteger(raw.stage) && raw.stage >= 0 && raw.stage <= 7 &&
        Number.isInteger(raw.eggs) && raw.eggs >= 0 && raw.eggs <= 4500 &&
        Number.isFinite(raw.feed) && raw.feed >= 0 && raw.feed <= 2000 &&
        Number.isInteger(raw.death) && raw.death >= 0 && raw.death <= 4500 &&
        (raw.stage < 2 || raw.eggs >= excluded) &&
        (raw.stage < 3 || raw.eggs - excluded >= qty)) {
      return {...raw, alert:raw.alert===true, contact:raw.contact===true};
    }
  } catch {}
  return {...example};
}
function save(){
  try {localStorage.setItem(storageKey, JSON.stringify(state));}
  catch {return false;}
  return true;
}
function change(patch, message){
  Object.assign(state, patch);
  const saved = save();
  render(false);
  say(saved ? message : message + ' 当前浏览器只能在本页保留。');
}
function say(message){
  const node = byId('message');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>node.hidden=true,3400);
}
const pill = (text, type='ready') => '<span class="status '+type+'">'+text+'</span>';
const anchor = (route,label,primary=false) => '<a class="btn'+(primary?' primary':'')+'" href="#'+route+'">'+label+'</a>';
const button = (action,label,primary=false) => '<button type="button" class="btn'+(primary?' primary':'')+'" data-do="'+action+'">'+label+'</button>';
const heading = (title,subtitle='',right='') => '<div class="title"><div><h1>'+title+'</h1>'+(subtitle?'<p>'+subtitle+'</p>':'')+'</div>'+right+'</div>';
const panel = (title,body,extra='') => '<section class="panel '+extra+'">'+(title?'<h2>'+title+'</h2>':'')+body+'</section>';
const fields = rows => '<dl class="fields">'+rows.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
const metrics = rows => '<div class="metrics">'+rows.map(([label,value])=>'<div class="metric"><span>'+label+'</span><b>'+value+'</b></div>').join('')+'</div>';
const actions = (...controls) => '<div class="actions">'+controls.join('')+'</div>';
const empty = message => '<div class="empty">'+message+'</div>';
const alertBox = message => '<p class="notice">'+message+'</p>';
const row = (title,subtitle,control='') => '<div class="list-row"><div><strong>'+title+'</strong><small>'+subtitle+'</small></div>'+control+'</div>';

function flow(){
  return '<nav class="steps" aria-label="本单进度">'+flowParts.map(([route,name,needed,done])=>
    '<a href="#'+route+'"'+(current===route?' aria-current="step"':'')+'>'+name+'<small>'+
    (state.stage>=done?'已完成':state.stage>=needed?'待处理':'等待上一步')+'</small></a>'
  ).join('')+'</nav>';
}
function quantityReady(){return state.stage >= 2 ? state.eggs - excluded : 0;}
function available(){return quantityReady() - (state.stage >= 3 ? qty : 0);}
function due(){return state.stage === 5 ? orderFen : 0;}
function received(){return state.stage >= 6 ? orderFen : 0;}
function linkCards(entries){
  return '<div class="grid">'+entries.map(([route,title,subtitle])=>'<a class="shortcut" href="#'+route+'"><strong>'+title+'</strong><small>'+subtitle+'</small></a>').join('')+'</div>';
}
function home(){
  const next = state.stage===0?'daily':state.stage===1?'stock':state.stage<=4?'orders':'finance';
  return heading('工作台','示范场 A')+
    '<section class="panel hero"><span>团餐订单 '+order+'</span><h2>'+stageNames[state.stage]+'</h2><p>鲜蛋 1,200 枚 · '+client+'</p>'+
    anchor(next,state.stage===0?'开始试用':'继续办理',true)+'</section>'+
    linkCards([['monitor','鸡场监控',state.alert?'告警已确认 · 3 个点位':'1 条待确认告警 · 3 个点位'],['finance','财务管理',state.stage>=5?'应收余额 '+money(due()):'应收、回款、成本、分账'],['clients','客户管理','客户资料、跟进、订单']])+
    '<div style="height:16px"></div>'+panel('今天的业务',
      metrics([['日报产蛋',state.stage?num(state.eggs)+' 枚':'待填'],['可售鲜蛋',state.stage>=2?num(available())+' 枚':'待入库'],['已收货款',money(received())]])+
      actions(anchor('daily','养殖日报'),anchor('orders','订单交付'),anchor('status','全部功能与接入')));
}
function monitor(){
  return heading('鸡场监控','示范场 A')+
    panel('设备点位', '<div class="cards">'+[
      ['鸡舍门口','摄像头 A-01','查看示例点位','cam-door'],
      ['集蛋间','摄像头 A-02','查看示例点位','cam-eggs'],
      ['1 号鸡舍','温湿度点位 A-03','查看示例读数','cam-sensor']
    ].map(([name,device,label,action])=>row(name,device+' · 未接设备',button(action,label))).join('')+'</div>')+
    panel('告警记录',
      row('1 号鸡舍温度偏离设定值','示例 · 09:26 · 请场长到场复核',pill(state.alert?'已确认':'待确认',state.alert?'ready':''))+
      (state.alert?'':actions(button('ack','确认告警',true)))+
      actions(anchor('patrol','看巡查记录'),anchor('status','查看设备接入条件')));
}
function daily(){
  const done = state.stage>=1;
  return heading('养殖日报','示范场 A · '+batch)+panel('12 月 6 日 · 日报',flow()+
    (done?fields([['日报编号','RB-1206-01'],['产蛋',num(state.eggs)+' 枚'],['用料',num(state.feed)+' 公斤'],['死亡',num(state.death)+' 只']])+actions(anchor('stock','去分拣入库',true)):
      '<form class="form" id="daily-form">'+
        '<label>产蛋（枚）<input name="eggs" type="number" inputmode="numeric" required min="0" max="4500" step="1" value="3200"></label>'+
        '<label>用料（公斤）<input name="feed" type="number" inputmode="decimal" required min="0" max="2000" step="0.1" value="450"></label>'+
        '<label>死亡（只）<input name="death" type="number" inputmode="numeric" required min="0" max="4500" step="1" value="0"></label>'+
        '<div><button type="submit" class="btn primary">保存日报</button></div></form>'));
}
function stock(){
  let body = flow();
  if(state.stage<1) body+=empty('先填养殖日报。')+actions(anchor('daily','去填日报',true));
  else {
    body+=fields([['来源','RB-1206-01 · '+batch],['蛋品批次',eggLot],['入库核对',num(state.eggs)+' 枚 − 200 枚分拣扣除']]);
    if(state.stage===1) body+=actions(button('stock','确认入库',true));
    else body+=metrics([['合计入库',num(quantityReady())+' 枚'],[state.stage>=4?'已出库':'已锁货',num(state.stage>=3?qty:0)+' 枚'],['可售',num(available())+' 枚']])+actions(anchor('orders','去订单交付',true));
  }
  return heading('采购库存','示范场 A')+panel('鲜蛋入库',body)+panel('物料台账',row('产蛋期饲料','示例库存 4,500 公斤',pill('样表','later'))+row('包装箱','示例库存 200 个',pill('样表','later')));
}
function orders(){
  let action = '';
  if(state.stage<2) action=anchor('stock','去确认入库',true);
  if(state.stage===2) action=button('lock','锁定 1,200 枚',true);
  if(state.stage===3) action=button('ship','确认出库',true);
  if(state.stage===4) action=button('sign','登记签收',true);
  if(state.stage>=5) action=anchor('finance','去财务管理',true);
  return heading('订单交付',order)+panel(client,flow()+
    fields([['订单金额','1,200 枚 × '+money(priceFen)+' = '+money(orderFen)],['来源批次',state.stage>=3?eggLot:'待配货'],['交付状态',state.stage<3?'待配货':state.stage===3?'已锁货':state.stage===4?'已出库，待签收':'已签收 · QS-1206-01'],['应收',state.stage<5?'签收后入账':state.stage===5?money(orderFen)+' 待收':'已收清']])+
    actions(action,anchor('clients','看客户')));
}
function finance(){
  const settled=state.stage>=7;
  let payment=flow()+metrics([['应收余额',state.stage<5?'待签收':money(due())],['实收',money(received())],['可分配金额',settled?money(profitFen):'待确认']]);
  payment+=row(order, client+' · '+(state.stage<5?'待交付':state.stage===5?'已签收，待回款':'已收款 · SK-1206-01'),state.stage>=6?pill('已核销'):pill(state.stage>=5?'待收款':'待签收','later'));
  if(state.stage<5) payment+=actions(anchor('orders','去看交付',true));
  if(state.stage===5) payment+=actions(button('pay','登记收款 '+money(orderFen),true));
  let settlement=fields([['收入',money(orderFen)],['成本及调整（示例）',money(costFen)],['协议','XY-01 · 示例三方协议'],['状态',settled?'草案待三方确认':state.stage>=6?'待生成草案':'待收款']]);
  if(state.stage===6) settlement+=actions(button('settle','生成分账草案',true),anchor('contracts','看协议'));
  if(settled) settlement+='<div class="ledger"><table><thead><tr><th>分配对象</th><th>比例</th><th class="amt">应分</th></tr></thead><tbody>'+
    [['公司',30],['养殖合作方',50],['村集体',20]].map(([party,percent])=>'<tr><td>'+party+'</td><td>'+percent+'%</td><td class="amt">'+money(profitFen*percent/100)+'</td></tr>').join('')+
    '</tbody></table></div><p class="muted">草案 JS-1206-01 · 待三方签认</p>'+actions(anchor('orders','回看订单'),anchor('contracts','查看比例'));
  return heading('财务管理','应收、回款、成本、村集体分账')+panel('应收与实收',payment)+panel('合作分账',settlement)+
    panel('其他账目',row('应付账款 / 费用凭证','月结与付款需要对接财务账套',pill('待接入','later')));
}
function clients(){
  return heading('客户管理','团餐、批发、零售')+
    panel('客户档案',row(client,'团餐客户 · KH-01 · 周结',button('client','查看档案'))+
      row('兴禾商行（虚构）','批发客户 · KH-02 · 样例',button('wholesale','查看档案')))+
    panel('跟进记录',row('核对下次送货日期',client+' · 销售跟进',pill(state.contact?'已确认送货安排':'待跟进',state.contact?'ready':''))+
      actions(state.contact?'':button('follow','登记已跟进',true),anchor('orders','看关联订单')))+
    panel('这笔订单',row(order,client+' · '+stageNames[state.stage],anchor('finance','看应收与回款')));
}
function production(){
  return heading('鸡群批次','示范场 A')+panel(batch,fields([['鸡群','产蛋鸡'],['养殖场','示范场 A'],['入场','5,000 只（示例）'],['日报',state.stage?'RB-1206-01 · '+num(state.eggs)+' 枚':'待填']])+actions(anchor('daily','看这批日报',true),anchor('trace','查产品批次')));
}
function patrol(){
  return heading('巡查记录','示范场 A')+panel('待查点位',row('1 号鸡舍 · 温湿度','由监控告警转入，待现场复核',pill(state.alert?'告警已确认':'告警待确认',state.alert?'ready':''))+
  actions(anchor('monitor','打开监控',true)))+panel('巡查单样表',fields([['检查项','通风、饮水、用料记录'],['记录人','当班饲养员（示例）'],['复核','场长待核'],['附件','正式使用时由现场人员上传']]));
}
function contracts(){
  return heading('合作协议','村企合作')+panel('XY-01 · 三方协议样表',
    fields([['甲方','公司（示例）'],['乙方','养殖合作方（示例）'],['丙方','村集体（示例）'],['可分配利润比例','30% / 50% / 20%']])+
    '<p class="muted">这里用固定比例试算。正式分账按对应合同版本、核准成本和可分配资金确认。</p>'+actions(anchor('finance','查看本单分账',true)));
}
function trace(){
  return heading('产品追溯','按批号查产地和去向')+panel('查询蛋品批次',
    '<form id="trace-form" class="form"><label>蛋品批号<input name="lot" maxlength="22" value="'+eggLot+'" autocomplete="off" required></label><div><button class="btn primary" type="submit">查询批次</button></div></form><div id="trace-result" aria-live="polite"></div>');
}
function library(){
  return heading('资料柜')+panel('样表',row('鸡场日报','饲养员：产蛋、用料、死亡',anchor('daily','打开'))+
    row('巡查记录','场长：点位、问题、复核',anchor('patrol','打开'))+
    row('三方协议','财务：分账比例和凭据',anchor('contracts','打开')));
}
function settings(){
  return heading('账号与数据')+panel('使用范围',row('登录和岗位权限','场长、销售、财务、村集体需分别授权',pill('待接入','later'))+
    row('浏览器内的演示记录','由您本机保存，其他人打开是自己的演示',pill('可试用'))+
    actions(button('reset-question','重开一笔演示'),anchor('status','查看系统接入条件')));
}
const readiness=[
  ['monitor','部分可用','看点位、查看模拟读数、确认告警。','真实画面、回放和告警需核对摄像机或录像机型号、厂商接口、权限和场区网络。','先选一个鸡舍，验直播、断线恢复、告警送达。'],
  ['finance','可试用','一笔订单应收入账、示例收款核销、成本扣除和村方分账草案。','财务软件账套、应收及流水凭证、成本口径、现行合同。','先用脱敏账单对上余额和分账。总账、开票、支付留在正式财务系统。'],
  ['clients','可试用','看客户档案、登记跟进、查该客户订单与应收。','客户表、销售归属和跟进授权；可先用表格导入再考虑客户系统接口。','用几笔实际订单核对客户归属、跟进记录、欠款和复购。'],
  ['daily','可试用','填日报并保存，产蛋数量带入入库。','在营场点、鸡群批次、填报及审核人员。','用一个鸡舍先跑日报和漏报复核。'],
  ['stock','部分可用','鲜蛋分拣入库、锁货、扣库存；饲料物料只看样表。','期初库存、物料编码、箱规格、领料单和采购来源。','先核鲜蛋日库存，采购审批和成本归集后接。'],
  ['orders','可试用','锁货、出库、签收、生成应收。库存不足时不锁货。','商品、客户、价格、签收单和账期。团餐、零售、电商分别核权限。','优先走完一笔团餐单，核数量和到账。'],
  ['production','可试用','查看鸡群批次，跳到日报和产品追溯。','场区、鸡舍、入场、转群、出栏的真实批次编码。','先核在养鸡群和实际日报归属。'],
  ['patrol','部分可用','查看已确认告警、访问点位和巡查样表。','正式派单、现场记录、复查人和凭据。','先和监控试点一起验异常谁接、谁关闭。'],
  ['contracts','仅展示','阅览模拟合作规则，跳转查看分账。','生效协议及版本、合作方边界和签认流程。','用一个现行合同校验；原件进入内部受限资料库。'],
  ['trace','可试用','按批号查日报、分拣、签收。','实际批号、质检、仓库和出库记录；公开查询字段需审核。','从一笔签收单反查批次，再测查无记录。'],
  ['library','仅展示','查看工作样表入口。','企业批准的制度、文件、供应商手册。','等内部资料稳定后再录入；首期无需单独建库。'],
  ['settings','待接入','演示浏览器只保存自己的示例状态。','正式账号、角色、企业后台和备份；交接时验证权限隔离。','实际录入客户和财务之前完成。'],
  ['home','可试用','看本单状态和三类入口，继续未办完的步骤。','对接正式场点、财务和客户系统后才显示真实经营数据。','上线前与来源逐项核数。']
];
function statusPage(){
  return heading('功能与接入','手机演示与实际接入范围')+panel('建议先做',
      '<p>先选一座鸡舍试接监控，一类团餐客户试跑从接单到回款，一份现行协议试算分账。客户和财务正式录入前先分好权限。</p>')+
    panel('逐项查看','<div class="cards">'+readiness.map(([route,level,now,need,test])=>
      '<article class="card-row"><h3><a href="#'+route+'">'+labels[route]+'</a></h3>'+pill(level,level==='可试用'?'ready':'later')+
      '<p>'+now+'</p><details><summary>接入要什么</summary><p>'+need+'</p><p>'+test+'</p></details></article>'
    ).join('')+'</div>');
}
const pages={home,monitor,finance,clients,daily,stock,orders,production,patrol,contracts,trace,library,settings,status:statusPage};
const bottom = [['home','首页'],['monitor','监控'],['finance','财务'],['clients','客户'],['status','全部']];
const navOrder = ['home','monitor','finance','clients','daily','stock','orders','production','patrol','contracts','trace','library','settings','status'];
function navLink(route,label){
  return '<a href="#'+route+'"'+(current===route?' aria-current="page"':'')+'>'+label+'</a>';
}
function render(scroll=true){
  const hash=location.hash.slice(1);
  current=Object.hasOwn(pages,hash)?hash:'home';
  document.title=labels[current]+'｜胡家嘴经营工作台';
  byId('main').innerHTML=pages[current]();
  byId('side').innerHTML='<p class="nav-label">业务菜单</p><nav aria-label="业务菜单">'+navOrder.map(route=>navLink(route,labels[route])).join('')+'</nav>';
  byId('mobile').innerHTML=bottom.map(([route,label])=>navLink(route,label)).join('');
  if(scroll) window.scrollTo(0,0);
}
function modal(title,body){
  byId('detail-body').innerHTML='<h2 id="detail-title">'+title+'</h2>'+body;
  const dialog=byId('detail');
  if(!dialog.open)dialog.showModal();
}
const dialogs={
  'cam-door':['鸡舍门口 · A-01','<div class="camera"><div>暂无实时画面<small>摄像头未接入</small></div></div><p>接入后在此查看实时画面、在线状态与最后更新时间。</p>'],
  'cam-eggs':['集蛋间 · A-02','<div class="camera"><div>暂无实时画面<small>摄像头未接入</small></div></div><p>接入后从此点位查看当天的分拣录像。</p>'],
  'cam-sensor':['1 号鸡舍 · A-03',metrics([['示例温度','29.4 ℃'],['示例湿度','66%']])+alertBox('当前读数为示例。正式阈值由场长按批次和日龄设置。')],
  'client':[client,fields([['客户号','KH-01'],['类型','团餐'],['账期','周结（示例）'],['在办订单',order]])+actions(anchor('orders','打开订单',true),anchor('finance','看应收'))],
  'wholesale':['兴禾商行（虚构）',fields([['客户号','KH-02'],['类型','批发'],['账期','现结（示例）'],['在办订单','暂无']])],
  'reset-question':['重开一笔演示','<p>本浏览器中的演示进度、告警和跟进都会重置。</p>'+actions(button('reset','重置并回工作台',true))]
};
const transitions={
  stock:[1,2,'已确认分拣入库。'],
  lock:[2,3,'已锁货 1,200 枚。'],
  ship:[3,4,'已扣减锁货，登记出库。'],
  sign:[4,5,'已签收，生成应收 '+money(orderFen)+'。'],
  pay:[5,6,'已登记回款，应收余额为零。'],
  settle:[6,7,'已生成分账草案。']
};
document.addEventListener('click',event=>{
  if(event.target.closest('#detail a[href^="#"]')) byId('detail').close();
  const target=event.target.closest('[data-do]');
  if(!target)return;
  const action=target.dataset.do;
  if(Object.hasOwn(dialogs,action)){modal(...dialogs[action]);return;}
  if(action==='ack'){change({alert:true},'告警已确认，现场复核仍待登记。');return;}
  if(action==='follow'){change({contact:true},'已记一条跟进。');return;}
  if(action==='reset'){
    byId('detail').close();
    change({...example},'已重置演示。');
    if(current!=='home') location.hash='home';
    return;
  }
  if(!Object.hasOwn(transitions,action))return;
  const [from,to,message]=transitions[action];
  if(state.stage!==from)return;
  if(action==='stock' && state.eggs<excluded){say('产蛋少于本例的分拣扣除量。请到「账号与数据」重开演示。');return;}
  if(action==='lock' && available()<qty){say('可售库存不足 1,200 枚，暂时不能锁货。');return;}
  change({stage:to},message);
});
document.addEventListener('submit',event=>{
  if(event.target.id==='daily-form'){
    event.preventDefault();
    if(state.stage!==0)return;
    const form=new FormData(event.target);
    const eggs=Number(form.get('eggs')),feed=Number(form.get('feed')),death=Number(form.get('death'));
    if(!Number.isInteger(eggs)||eggs<0||eggs>4500||!Number.isFinite(feed)||feed<0||feed>2000||!Number.isInteger(death)||death<0||death>4500){say('请核对数量。');return;}
    change({stage:1,eggs,feed,death},'日报已保存。');
  }
  if(event.target.id==='trace-form'){
    event.preventDefault();
    const form=new FormData(event.target);
    const lot=String(form.get('lot')).trim().toUpperCase();
    byId('trace-result').innerHTML=lot!==eggLot?empty('没查到这个批号。可试查 '+eggLot+'。'):
      state.stage<2?empty('这批鲜蛋还没确认入库。')+actions(anchor('stock','打开库存')):
      fields([['来源','示范场 A · '+batch],['日报','RB-1206-01'],['分拣入库',num(quantityReady())+' 枚'],['销售去向',state.stage>=5?order+' · 已签收 '+num(qty)+' 枚':'待签收']])+actions(anchor('orders','查看订单'));
  }
});
window.addEventListener('hashchange',()=>render());
render();
