'use strict';

const {fault} = require('./imports.cjs');
const Growth = require('./growth.cjs');
const Work = require('../../public-demo/work-core.js');

const modules = Object.freeze({
  orders:'下单与订单',
  dispatch:'配送、发货与签收',
  finance:'财务回款与分账',
  clients:'客户档案与跟进',
  daily:'养殖日报',
  production:'场区与鸡群批次',
  stock:'采购库存',
  patrol:'巡查与复查',
  monitor:'鸡场监控点位',
  contracts:'合作协议',
  trace:'产品追溯',
  library:'知识库',
  growth:'推广与询价'
});
const legacy = Object.freeze({orders:'write',finance:'read'});
const canView = (user,key) => user.role === 'admin' || Boolean(user.access?.[key]);
const canWrite = (user,key) => user.role === 'admin' || user.access?.[key] === 'write';
const orderAllowed = (user,order) => Boolean(order && (user.orderScope === 'company' || order.createdBy === user.username));

const personalActions=new Set(['ship','sign','record-sign-date']);

function assignedDriver(user,work){
  return user.dispatchScope==='assigned'&&work.people.some(person=>person.id===user.assignedDriverId&&person.role==='配送'&&!person.deliveryPaused)
    ?user.assignedDriverId:null;
}

function normalizeAccess(input){
  if(!input || typeof input!=='object' || Array.isArray(input))throw fault('请核对员工功能权限。');
  for(const [key,value] of Object.entries(input)){
    if(!Object.hasOwn(modules,key)||!['read','write'].includes(value)||(key==='trace'&&value==='write')){
      throw fault('有无法识别的员工功能权限。');
    }
  }
  return Object.fromEntries(Object.keys(modules).filter(key=>Object.hasOwn(input,key)).map(key=>[key,input[key]]));
}

const records = {
  orderList:'orders',shipments:'dispatch',receipts:'finance',settlements:'finance',customers:'clients',
  followups:'clients',reports:'daily',farms:'production',batches:'production',stock:'stock',purchases:'stock',
  inspections:'patrol',contracts:'contracts'
};
const actions = {
  'plan-order':'orders','batch-ship':'dispatch',ship:'dispatch',sign:'dispatch','record-sign-date':'dispatch',
  'report-approve':'daily','contract-approve':'contracts','inspection-close':'patrol'
};

function authorize(state,command){
  const {user,work}=state, {space,verb,kind,id,data}=command;
  if(user.role==='admin')return;
  const denied=()=>{throw fault('当前账号无权进行该操作。',403);};
  if(space==='growth'){
    if(!canWrite(user,'growth'))return denied();
    if(kind==='convert-lead'&&(!canWrite(user,'orders')||!canWrite(user,'clients')))return denied();
    return;
  }
  if(space==='aux'){
    const module=kind==='documents'?'library':(['points','alert'].includes(kind)?'monitor':null);
    if(!module||!canWrite(user,module))return denied();
    return;
  }
  if(space!=='work')return denied();
  const module=verb==='action'?(Object.hasOwn(actions,kind)?actions[kind]:null):
    (['create','edit'].includes(verb)&&Object.hasOwn(records,kind)?records[kind]:null);
  if(kind==='customers'&&verb==='create'&&canWrite(user,'orders'))return;
  if(!module||(!canWrite(user,module)&&!(kind==='plan-order'&&canWrite(user,'dispatch'))))return denied();

  if(user.dispatchScope==='assigned'&&module==='dispatch'){
    if(verb==='action'&&personalActions.has(kind)){
      const driver=assignedDriver(user,work);
      if(driver&&work.shipments.some(task=>task.id===id&&task.driver===driver))return;
    }
    return denied();
  }
  if(user.dispatchScope==='assigned'&&kind==='plan-order'&&!canWrite(user,'orders'))return denied();

  const inScope=orderId=>orderAllowed(user,work.orderList.find(order=>order.id===orderId));
  if(kind==='orderList'&&verb==='edit'&&!inScope(id))return denied();
  if(kind==='plan-order'&&!inScope(id))return denied();
  if(kind==='batch-ship'){
    const ids=data?.extra?.orders;
    if(!Array.isArray(ids)||!ids.every(inScope))return denied();
  }
  if(['ship','sign','record-sign-date'].includes(kind)&&!inScope(work.shipments.find(task=>task.id===id)?.order))return denied();
  if(['shipments','receipts','settlements'].includes(kind)&&!inScope(data?.order))return denied();
}

function projectAssignedTasks(work,user){
  const driver=assignedDriver(user,work);
  if(!driver||!canView(user,'dispatch'))return [];
  const orders=new Map(work.orderList.map(order=>[order.id,order]));
  const customers=new Map(work.customers.map(customer=>[customer.id,customer.name]));
  return work.shipments.filter(task=>task.driver===driver&&orders.has(task.order)).map(task=>{
    const order=orders.get(task.order);
    return {id:task.id,order:order.id,customer:customers.get(order.customer)??order.customer,item:order.item,
      quantity:task.quantity,deliveryDate:task.deliveryDate||order.deliveryDate||'',status:task.status,
      address:order.deliveryAddress,contact:order.deliveryContact,note:order.deliveryNote,
      proof:task.proof,signedOn:task.signedOn,...(Work.deliveryBlock(order)&&{channelHold:Work.deliveryBlock(order)})};
  });
}

function matchesDeliveryTask(state,input){
  if(state.user.dispatchScope!=='assigned'||input.space!=='work'||input.verb!=='action'||
     !personalActions.has(input.kind)||!input.expectedDeliveryTask)return false;
  const current=projectAssignedTasks(state.work,state.user).find(task=>task.id===input.id);
  return Boolean(current&&JSON.stringify(current)===JSON.stringify(input.expectedDeliveryTask));
}

function project(state){
  const {user}=state;
  if(user.role==='admin')return state;
  const work=state.work;
  const view=key=>canView(user,key);
  const dispatchUsesOrders=view('dispatch')&&user.dispatchScope!=='assigned';
  const hasOrderData=dispatchUsesOrders||['orders','finance','trace'].some(view);
  const scopedOrders=hasOrderData?work.orderList.filter(order=>orderAllowed(user,order)):[];
  const ids=new Set(scopedOrders.map(order=>order.id));
  const shipments=hasOrderData?work.shipments.filter(row=>ids.has(row.order)):[];
  const projected=Object.fromEntries(Object.keys(work).map(key=>[key,[]]));
  if(view('clients')||hasOrderData||view('growth')){
    projected.customers=(view('clients')||canWrite(user,'orders')?work.customers:
      work.customers.filter(customer=>scopedOrders.some(order=>order.customer===customer.id)))
      .map(({id,name,channel,memo})=>({id,name,channel,memo:view('clients')?memo:undefined}));
  }
  if(view('clients'))projected.followups=work.followups;
  if(dispatchUsesOrders||['orders','finance'].some(view)){
    projected.orderList=view('orders')||view('finance')?scopedOrders:scopedOrders.map(
      ({id,customer,date,item,quantity,createdBy,deliveryDate,deliveryAddress,deliveryContact,deliveryNote,channel,channelKind,channelHold})=>
        ({id,customer,date,item,quantity,createdBy,deliveryDate,deliveryAddress,deliveryContact,deliveryNote,channel,channelKind,channelHold}));
    projected.shipments=shipments;
    if(dispatchUsesOrders||view('orders')||view('finance')){
      projected.people=work.people.filter(person=>person.role==='配送').map(({id,name,role,accountUsername,deliveryPaused})=>({id,name,role,accountUsername,deliveryPaused}));
    }
  }
  if(view('trace')&&!projected.shipments.length){
    projected.shipments=shipments.map(({id,order,lot,quantity,status})=>({id,order,lot,quantity,status}));
  }
  if(view('finance')){
    projected.receipts=work.receipts.filter(row=>ids.has(row.order));
    projected.settlements=work.settlements.filter(row=>ids.has(row.order));
  }
  if(view('contracts')||canWrite(user,'finance'))projected.contracts=view('contracts')?work.contracts:
    work.contracts.filter(row=>row.status==='已确认').map(({id,number,version,start,end,status})=>({id,number,version,start,end,status}));
  if(['production','daily','stock','patrol','monitor','trace'].some(view)){
    projected.farms=work.farms.map(({id,name,owner})=>({id,name,owner:view('production')||view('daily')?owner:undefined}));
  }
  if(['production','daily','stock','patrol','trace'].some(view))projected.batches=work.batches;
  if(view('daily'))projected.reports=work.reports;
  else if(canWrite(user,'stock'))projected.reports=work.reports.filter(row=>row.status==='已审核').map(
    ({id,batch,date,status})=>({id,batch,date,status}));
  if(view('stock')||(dispatchUsesOrders&&canWrite(user,'dispatch'))||view('trace')){
    const reserved=new Map();
    for(const task of work.shipments){if(task.status!=='已取消')reserved.set(task.lot,(reserved.get(task.lot)||0)+task.quantity);}
    projected.stock=work.stock.map(lot=>{
      const count=reserved.get(lot.id)||0;
      if(view('stock')||view('trace'))return {...lot,reserved:count};
      const {id,item,quantity}=lot;
      return {id,item,quantity,reserved:count};
    });
  }
  if(view('stock'))projected.purchases=work.purchases;
  if(view('patrol'))projected.inspections=work.inspections;

  const flocks=view('daily')||view('production'),feed=view('daily')||view('stock');
  const farmLedger=flocks||feed?Work.farmLedgerData(work,{flocks,feed}):undefined;
  return {revision:state.revision,user,demo:state.demo,work:projected,farmLedger,deliveryTasks:projectAssignedTasks(work,user),aux:{
    points:view('monitor')?state.aux.points:[],alert:view('monitor')?state.aux.alert:undefined,
    docs:view('library')?state.aux.docs.filter(doc=>canWrite(user,'library')||doc.status==='已发布'):[]
  },growth:view('growth')?state.growth:Growth.fresh()};
}

module.exports={modules,legacy,normalizeAccess,authorize,canView,project,matchesDeliveryTask};
