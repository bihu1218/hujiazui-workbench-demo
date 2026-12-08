'use strict';

const get=id=>document.getElementById(id);
const price=value=>value==null?'待确认':'¥'+(value/100).toFixed(2);
const modeNames={local:'同城配送',express:'快递'};
let current;
let busy=false;

function element(tag,text,className){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(className)node.className=className;
  return node;
}
function field(form,label,name,type='text',opts={}){
  const caption=element('label',label);
  const node=element('input');
  node.name=name;node.type=type;
  Object.assign(node,opts);
  caption.append(node);form.append(caption);
  return node;
}
function feedback(text,error=false){
  const target=get('status');
  target.textContent=text;
  target.hidden=false;
  target.classList.toggle('error',error);
}
async function request(url,data){
  const response=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:undefined);
  if(response.status===401){location.assign('/login');throw Error('请重新登录。');}
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'操作暂未完成。');
  return result;
}
const fen=value=>Math.round(Number(value)*100);
function setAction(form,text,operation){
  const button=element('button',text);
  button.type='submit';
  form.append(button);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    run(()=>operation(Object.fromEntries(new FormData(form))));
  });
  return form;
}
function subform(card,label){
  const detail=element('details');
  detail.append(element('summary',label));
  const form=element('form',null,'inline-form');
  detail.append(form);card.append(detail);
  return form;
}
async function submit(order,action,data){
  await request('/api/sales/order',{orderNo:order.id,action,revision:current.revision,...data});
  await refresh();
  feedback('订单 '+order.id+' 已更新。');
}
function renderConfirm(card,order){
  const form=subform(card,'确认订单与库存');
  field(form,'配送费（元）','fee','number',{min:'0',step:'0.01',required:true});
  field(form,'配送日期','deliveryDate','date');
  if(order.lines.some(l=>l.item)){
    const wrapper=element('label','配送员');
    const select=element('select');
    select.name='driver';select.required=true;
    select.append(new Option('请选择',''));
    for(const driver of current.drivers)select.append(new Option(driver.name,driver.id));
    wrapper.append(select);form.append(wrapper);
    if(!current.drivers.length)form.append(element('p','请先在工作台新增可派单的配送员。','muted'));
  }
  for(const l of order.lines.filter(l=>l.item&&l.units==null)){
    field(form,l.label+' 实际出库总数量（枚）','unit-'+l.sku,'number',{min:'1',step:'1',required:true,max:'200000'});
  }
  if(order.manualCount){
    field(form,'已人工确认风干鸡／甲鱼可供货','manual','checkbox',{required:true});
  }
  setAction(form,'确认并配货',values=>submit(order,'confirm',{
    shippingFen:fen(values.fee),deliveryDate:values.deliveryDate,driver:values.driver,
    units:Object.fromEntries(Object.entries(values).filter(([k])=>k.startsWith('unit-')).map(([k,v])=>[k.slice(5),Number(v)])),
    manualStockVerified:values.manual==='on'
  }));
}
function renderFinance(card,order,action,label){
  const form=subform(card,label);
  field(form,'金额（元）','amount','number',{min:'0.01',step:'0.01',required:true});
  field(form,'凭据编号','receipt','text',{maxLength:60,required:true});
  setAction(form,label,values=>submit(order,action,{amountFen:fen(values.amount),receipt:values.receipt}));
}
function renderNote(card,order,action,label){
  const form=subform(card,label);
  field(form,action==='cancel'?'取消原因':'交付凭据','note','text',{maxLength:100,required:true});
  setAction(form,label,values=>submit(order,action,{note:values.note}));
}
function drawOrders(){
  const root=get('orders');
  root.replaceChildren();
  get('export').disabled=current.orders.length===0;
  if(!current.orders.length)root.append(element('p','暂无商城订单。','muted'));
  for(const o of current.orders){
    const card=element('article',null,'order-card');
    card.append(element('h3',o.id+' · '+o.status),element('p',o.date+' · '+modeNames[o.mode]));
    const lines=element('ol');
    for(const l of o.lines)lines.append(element('li',l.name+' · '+l.label+' × '+l.qty+' · '+price(l.priceFen*l.qty)));
    card.append(lines);
    card.append(element('p','收货人 '+o.name+' · '+o.phone+' · '+o.address));
    if(o.note)card.append(element('p',o.note,'muted'));
    card.append(element('p','商品 '+price(o.subtotal)+' · 配送 '+price(o.shippingFen)+' · 净应付 '+price(o.charge)+' · 已收 '+price(o.paid)+' · 已退 '+price(o.refunded)+' · 余额 '+price(o.balance)));
    if(o.refs.length)card.append(element('p','QAI 履约子单 '+o.refs.join('、'),'muted'));
    if(o.state==='pending')renderConfirm(card,o);
    if(o.state==='confirmed'){
      if(o.balance>0)renderFinance(card,o,'pay','登记实收');
      if(o.paid>o.refunded)renderFinance(card,o,'refund','登记实退');
      if(o.manualCount&&!o.manualSent&&!o.refundHold)renderNote(card,o,'manual-send','登记手工配送商品发货');
      if(o.manualSent&&!o.manualSigned)renderNote(card,o,'manual-sign','登记手工配送商品签收');
    }
    if(o.refundHold&&o.state==='confirmed'&&o.paid>o.refunded)renderNote(card,o,'resume','复核退款后恢复履约');
    if(['待确认','待发货','退款待复核'].includes(o.status))renderNote(card,o,'cancel','取消未发货订单');
    root.append(card);
  }
}
function drawOffers(){
  const root=get('offers');
  root.replaceChildren();
  for(const product of current.catalog){
    root.append(element('h3',product.name));
    for(const s of product.skus){
      const form=element('form',null,'inline-form');
      field(form,s.label+' 售价（元）','price','number',{min:'0.01',step:'0.01',required:true,value:(s.priceFen/100).toFixed(2)});
      field(form,'开放订货','active','checkbox',{checked:s.active});
      setAction(form,'保存规格',async val=>{
        await request('/api/sales/offer',{revision:current.revision,sku:s.id,priceFen:fen(val.price),active:val.active==='on'});
        await refresh();feedback('商品规格已更新。');
      });
      root.append(form);
    }
  }
}
function drawStock(){
  const root=get('stock');
  root.replaceChildren();
  for(const s of current.manualStock){
    const form=element('form',null,'inline-form');
    field(form,s.label+'实际可用量','quantity','number',{min:'0',step:'1',required:true,value:s.quantity});
    field(form,'盘点或入库说明','note','text',{maxLength:120,required:true});
    setAction(form,'保存实际库存',async values=>{
      await request('/api/sales/stock',{revision:current.revision,product:s.id,quantity:Number(values.quantity),note:values.note});
      await refresh();feedback('实际可用库存已记录。');
    });
    root.append(form);
  }
}
let selectedOrder='';
async function refresh(){
  current=await request('/api/sales'+(selectedOrder?'?order='+encodeURIComponent(selectedOrder):''));
  drawOrders();drawOffers();drawStock();
}
get('find-order').addEventListener('submit',event=>{
  event.preventDefault();
  const id=event.currentTarget.elements.namedItem('orderNo').value.trim().toUpperCase();
  run(async()=>{selectedOrder=id;await refresh();});
});
async function run(action){
  if(busy)return;busy=true;
  try{await action();}
  catch(error){feedback(error.message,true);}
  finally{busy=false;}
}
get('refresh').addEventListener('click',()=>run(async()=>{selectedOrder='';await refresh();}));
const csv=value=>'"'+String(value??'').replaceAll('"','""')+'"';
get('export').addEventListener('click',()=>{
  if(!current?.orders.length)return;
  const rows=[['订单号','日期','状态','商品金额（分）','配送（分）','净应付（分）','已收（分）','已退（分）','余额（分）'],
    ...current.orders.map(o=>[o.id,o.date,o.status,o.subtotal,o.shippingFen,o.charge,o.paid,o.refunded,o.balance])];
  const url=URL.createObjectURL(new Blob(['\uFEFF',rows.map(r=>r.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const node=element('a');
  node.href=url;node.download='胡家嘴自有商城对账-最近记录.csv';
  document.body.append(node);node.click();node.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});
run(refresh);

