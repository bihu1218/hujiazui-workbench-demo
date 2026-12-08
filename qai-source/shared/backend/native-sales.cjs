'use strict';

const {createHash,randomBytes}=require('node:crypto');
const {fault}=require('./imports.cjs');
const Work=require('../../public-demo/work-core.js');

const products=[
  {id:'eggs-daily',name:'鲜土鸡蛋',category:'土鸡蛋',modes:['local'],skus:[
    ['eggs-5','5 斤 · 粉壳绿壳混装',4500,'鲜蛋',null],['eggs-10','10 斤 · 粉壳绿壳混装',9000,'鲜蛋',null]]},
  {id:'eggs-gift',name:'散养土鸡蛋礼盒',category:'土鸡蛋',modes:['local'],skus:[
    ['eggs-60','60 枚礼盒',5000,'鲜蛋',60]]},
  {id:'chicken-local',name:'林间散养土鸡',category:'土鸡',modes:['local'],skus:[
    ['chicken-1','1 只 · 每只净重约 2 斤',6500,'土鸡',1],['chicken-2','2 只 · 每只净重约 2 斤',12500,'土鸡',2]]},
  {id:'chicken-dried',name:'风干土鸡',category:'土鸡',modes:['local','express'],skus:[
    ['dried-1','1 袋 · 每袋净重 500–700 克',6500,null,null],['dried-2','2 袋 · 每袋净重 500–700 克',12000,null,null]]},
  {id:'turtle',name:'鲜活甲鱼',category:'鲜活水产',modes:['local'],skus:[
    ['turtle-1','1 份 · 规格由客服核对',14000,null,null]]}
];
const modes={local:'同城配送',express:'快递'};
const manualInventory={'chicken-dried':'风干土鸡（袋）',turtle:'鲜活甲鱼（份）'};
const viewStatus={pending:'待确认',confirmed:'待发货',shipped:'已发货',signed:'已签收',cancelled:'已取消'};
const now=()=>new Date().toISOString();
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const allSkus=products.flatMap(p=>p.skus.map(([id,label,priceFen,item,units])=>({id,productId:p.id,name:p.name,label,priceFen,item,units,modes:p.modes})));

function check(value,message,status){if(!value)throw fault(message,status);}
function money(value,label,max=10000000){
  check(Number.isSafeInteger(value)&&value>=0&&value<=max,'请核对'+label+'（单位为分）。');
  return value;
}
function text(value,label,limit,optional=false){
  const out=typeof value==='string'?value.trim():'';
  check((out||optional)&&out.length<=limit&&!/\p{Cc}/u.test(out),'请核对'+label+'。');
  return out;
}
function normalize(input){
  check(input&&input.consent===true&&Object.hasOwn(modes,input.mode),'请选择配送方式并同意处理订单所需信息。');
  check(typeof input.requestId==='string'&&/^[a-f\d]{32}$/i.test(input.requestId),'订单提交凭据无效，请刷新页面。');
  check(Array.isArray(input.lines)&&input.lines.length>0&&input.lines.length<=10,'请先选商品，每单最多十种规格。');
  const rows=new Map();
  for(const line of input.lines){
    const sku=allSkus.find(s=>s.id===line?.sku);
    check(sku&&sku.modes.includes(input.mode),'所选商品和配送方式不匹配。');
    check(Number.isSafeInteger(line.qty)&&line.qty>0&&line.qty<=20&&!rows.has(sku.id),'件数须为 1 至 20，规格不可重复。');
    const quotedFen=money(line.quotedFen,'顾客确认的报价',1000000);
    rows.set(sku.id,{sku:sku.id,qty:line.qty,quotedFen});
  }
  const phone=text(input.phone,'联系电话',30);
  check(/^\+?[\d ()-]{7,25}$/.test(phone),'请输入正确的联系电话。');
  return {requestId:input.requestId.toLowerCase(), mode:input.mode,
    name:text(input.name,'收货联系人',48),phone,address:text(input.address,'收货地址',160),
    note:text(input.note,'备注',140,true),lines:[...rows.values()].sort((a,b)=>a.sku.localeCompare(b.sku))};
}
function remainingTasks(work,refs){
  const ids=new Set(refs);
  return work.shipments.filter(s=>ids.has(s.order)&&s.status!=='已取消');
}
function progress(record,work){
  if(record.state!=='confirmed')return viewStatus[record.state];
  const jobs=remainingTasks(work,record.refs);
  const any=jobs.length>0||record.manualCount>0;
  const manualSent=!record.manualCount||Boolean(record.manualSent);
  const manualSigned=!record.manualCount||Boolean(record.manualSigned);
  if(any&&jobs.every(s=>s.status==='已签收')&&manualSigned)return viewStatus.signed;
  if(any&&jobs.every(s=>s.status==='已签收'||s.status==='已出库')&&manualSent)return viewStatus.shipped;
  return record.refundHold?'退款待复核':viewStatus.confirmed;
}
function totals(order){
  const subtotal=order.lines.reduce((sum,l)=>sum+l.priceFen*l.qty,0);
  const total=order.shippingFen==null?null:subtotal+order.shippingFen;
  const paid=order.money.filter(m=>m.kind==='pay').reduce((sum,m)=>sum+m.amount,0);
  const refunded=order.money.filter(m=>m.kind==='refund').reduce((sum,m)=>sum+m.amount,0);
  const charge=order.state==='cancelled'?0:total==null?null:total-refunded;
  return {subtotal,total,charge,paid,refunded,balance:charge==null?null:Math.max(0,charge-(paid-refunded))};
}

function openSales(db){
  db.exec(`
  CREATE TABLE IF NOT EXISTS shop_inventory_offer(
    sku TEXT PRIMARY KEY, price_fen INTEGER NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)));
  CREATE TABLE IF NOT EXISTS shop_orders(
    id TEXT PRIMARY KEY, request_hash TEXT NOT NULL UNIQUE, digest TEXT NOT NULL,
    date TEXT NOT NULL, record TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS shop_orders_date_index ON shop_orders(date DESC);
  CREATE TABLE IF NOT EXISTS shop_money_receipts(
    kind TEXT NOT NULL, receipt TEXT NOT NULL, order_id TEXT NOT NULL REFERENCES shop_orders(id),
    PRIMARY KEY(kind,receipt));
  CREATE TABLE IF NOT EXISTS shop_manual_stock(product TEXT PRIMARY KEY, quantity INTEGER NOT NULL CHECK(quantity>=0));
  CREATE TABLE IF NOT EXISTS shop_stock_events(id INTEGER PRIMARY KEY, product TEXT NOT NULL, before_qty INTEGER NOT NULL,
    after_qty INTEGER NOT NULL, note TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL);
  `);
  const setup=db.prepare('INSERT OR IGNORE INTO shop_inventory_offer(sku,price_fen,active) VALUES (?,?,1)');
  for(const sku of allSkus)setup.run(sku.id,sku.priceFen);
  const initStock=db.prepare('INSERT OR IGNORE INTO shop_manual_stock VALUES (?,0)');
  for(const id of Object.keys(manualInventory))initStock.run(id);
  const selectStock=db.prepare('SELECT quantity FROM shop_manual_stock WHERE product=?');
  const updateStock=db.prepare('UPDATE shop_manual_stock SET quantity=? WHERE product=?');
  const stockEvent=db.prepare('INSERT INTO shop_stock_events(product,before_qty,after_qty,note,actor,at) VALUES (?,?,?,?,?,?)');
  const offers=db.prepare('SELECT * FROM shop_inventory_offer');
  const itemById=db.prepare('SELECT price_fen,active FROM shop_inventory_offer WHERE sku=?');
  const changeOffer=db.prepare('UPDATE shop_inventory_offer SET price_fen=?,active=? WHERE sku=?');
  const get=db.prepare('SELECT record FROM shop_orders WHERE id=?');
  const existing=db.prepare('SELECT digest,record FROM shop_orders WHERE request_hash=?');
  const insert=db.prepare('INSERT INTO shop_orders VALUES (?,?,?,?,?)');
  const change=db.prepare('UPDATE shop_orders SET record=? WHERE id=?');
  const scan=db.prepare('SELECT record FROM shop_orders ORDER BY date DESC,rowid DESC LIMIT 100');
  const moneyReceipt=db.prepare('SELECT order_id FROM shop_money_receipts WHERE kind=? AND receipt=?');
  const recordReceipt=db.prepare('INSERT INTO shop_money_receipts VALUES (?,?,?)');

  function catalog(admin=false){
    const settings=new Map(offers.all().map(row=>[row.sku,row]));
    return products.map(p=>({id:p.id,name:p.name,category:p.category,modes:p.modes,
      skus:p.skus.map(([id,label])=>({id,label,priceFen:settings.get(id).price_fen,active:Boolean(settings.get(id).active)}))
        .filter(s=>admin||s.active)})).filter(p=>admin||p.skus.length);
  }
  function offer(input){
    check(input&&allSkus.some(sku=>sku.id===input.sku)&&typeof input.active==='boolean','请选择商品规格。');
    const price=money(input.priceFen,'售价',1000000);
    check(price>0,'售价须大于零。');
    changeOffer.run(price,Number(input.active),input.sku);
  }
  function submit(input){
    const req=normalize(input);
    const key=digest(req.requestId);
    const fingerprint=digest(req);
    const prior=existing.get(key);
    if(prior){
      check(prior.digest===fingerprint,'此凭据已经提交过不同订单，请按原订单查询。',409);
      return {orderNo:JSON.parse(prior.record).id,status:'订单已收到'};
    }
    const id='HJZ-'+randomBytes(10).toString('hex').toUpperCase();
    const date=Work.businessDay();
    const lines=req.lines.map(line=>{
      const row=itemById.get(line.sku);
      const config=allSkus.find(x=>x.id===line.sku);
      check(row?.active,'有商品已暂停接单，请刷新商品清单。',409);
      check(row.price_fen===line.quotedFen,'商品售价已调整，请刷新后重新确认价格。',409);
      return {sku:line.sku,qty:line.qty,priceFen:row.price_fen,name:config.name,label:config.label,item:config.item,units:config.units};
    });
    const order={id,date,at:now(),mode:req.mode,name:req.name,phone:req.phone,address:req.address,note:req.note,
      lines,state:'pending',refs:[],shippingFen:null,manualCount:lines.filter(l=>l.item==null).length,money:[],history:[]};
    insert.run(id,key,fingerprint,date,JSON.stringify(order));
    return {orderNo:id,status:'待确认',subtotal:totals(order).subtotal};
  }
  function setStock(input,actor){
    check(input&&Object.hasOwn(manualInventory,input.product),'请选择库存品项。');
    check(Number.isSafeInteger(input.quantity)&&input.quantity>=0&&input.quantity<=200000,'请填写实际可用库存。');
    const note=text(input.note,'盘点或入库说明',120);
    adjustStock(input.product,input.quantity,note,actor);
  }
  function adjustStock(id,quantity,note,actor){
    const before=selectStock.get(id).quantity;
    check(quantity>=0,manualInventory[id]+'可用库存不足，本次未确认或锁定任何商品。',409);
    updateStock.run(quantity,id);
    stockEvent.run(id,before,quantity,note,actor,now());
  }
  function orderFor(id){
    check(typeof id==='string'&&/^HJZ-[A-F\d]{20}$/.test(id),'订单号无效。');
    const row=get.get(id);
    check(row,'没有这笔订单。',404);
    return JSON.parse(row.record);
  }
  function buyerStatus(id,work){
    const order=orderFor(id);
    return {orderNo:order.id,status:progress(order,work)};
  }
  function dashboard(work,orderId){
    const records=orderId?[orderFor(orderId)]:scan.all().map(row=>JSON.parse(row.record));
    return {catalog:catalog(true),drivers:work.people.filter(p=>p.role==='配送'&&!p.deliveryPaused).map(({id,name})=>({id,name})),
      manualStock:Object.entries(manualInventory).map(([id,label])=>({id,label,quantity:selectStock.get(id).quantity})),
      orders:records.map(o=>{
        return {...o,status:progress(o,work),...totals(o)};
      })};
  }

  function approve(order,input,work,actor){
    check(order.state==='pending','订单已经确认或结束。',409);
    const shipping=money(input.shippingFen,'配送费',100000);
    const day=input.deliveryDate||Work.businessDay();
    check(Work.validDate(day)&&day>=order.date,'配送日期不能早于下单日期。');
    if(order.manualCount)check(input.manualStockVerified===true,'风干鸡或甲鱼须确认实际库存再接单。');
    const tracked=order.lines.filter(line=>line.item);
    if(tracked.length)check(typeof input.driver==='string'&&work.people.some(p=>p.id===input.driver&&p.role==='配送'&&!p.deliveryPaused),
      '请先选择 QAI 里可派单的配送员。');
    let customer;
    const lots=work.stock.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
    for(const line of tracked){
      const quantity = line.units==null ? input.units?.[line.sku] : line.units*line.qty;
      check(Number.isSafeInteger(quantity)&&quantity>0&&quantity<=200000,'按斤销售的鲜蛋请填实际要出库的总枚数。');
      if(!customer)customer=Work.create(work,'customers',{name:'商城订单 '+order.id.slice(-8),channel:'电商'});
      const child=Work.create(work,'orderList',{customer:customer.id,date:order.date,item:line.item,quantity,
        deliveryDate:day,deliveryAddress:order.address,deliveryContact:order.name+' '+order.phone,
        memo:'胡家嘴自有商城 '+order.id+' · '+line.name+' '+line.label}, {createdBy:actor,channelOrder:true,channelKind:order.mode,channelName:'自有商城'});
      order.refs.push(child.id);
      let left=quantity;
      for(const lot of lots){
        if(lot.item!==line.item)continue;
        const amount=Math.min(left,Work.available(work,lot.id));
        if(amount<=0)continue;
        Work.create(work,'shipments',{order:child.id,lot:lot.id,driver:input.driver,quantity:amount});
        left-=amount;
        if(!left)break;
      }
      check(left===0,line.name+'可用库存不足，本次未确认或锁定任何商品。',409);
    }
    const allocated=new Map();
    for(const line of order.lines.filter(row=>!row.item)){
      const key=allSkus.find(s=>s.id===line.sku).productId;
      const units=line.sku==='dried-2'?2:1;
      allocated.set(key,(allocated.get(key)||0)+units*line.qty);
    }
    order.manualAllocations=[...allocated].map(([id,qty])=>{
      adjustStock(id,selectStock.get(id).quantity-qty,'订单 '+order.id+' 配货',actor);
      return {id,qty};
    });
    order.state='confirmed';
    order.shippingFen=shipping;
    order.deliveryDate=day;
  }
  function finance(order,action,input){
    check(order.state==='confirmed','订单先确认后登记收退款。',409);
    const receipt=text(input.receipt,'凭据编号',60);
    const amount=money(input.amountFen,'实收或实退',10000000);
    check(amount>0,'金额须大于零。');
    const prior=order.money.find(x=>x.receipt===receipt);
    if(prior){
      check(prior.kind===action&&prior.amount===amount,'凭据已有不同金额，未重复入账。',409);
      return false;
    }
    const current=totals(order);
    const cap=action==='pay'?current.balance:current.paid-current.refunded;
    check(amount<=cap,action==='pay'?'本次到账超出未收余额。':'退款不能超过已收未退金额。',409);
    const used=moneyReceipt.get(action,receipt);
    check(!used,'此凭据已在其他订单登记，未重复入账。',409);
    recordReceipt.run(action,receipt,order.id);
    order.money.push({kind:action,receipt,amount,at:now()});
    return true;
  }
  function act(input,work,actor){
    const order=orderFor(input?.orderNo);
    if(input.action==='confirm')approve(order,input,work,actor);
    else if(input.action==='cancel'){
      if(order.state==='cancelled')return {changed:false};
      const tasks=remainingTasks(work,order.refs);
      check(!order.manualSent&&tasks.every(s=>s.status==='待出库'),'已有货物发出，请先线下核对退回情况。',409);
      const amounts=totals(order);
      check(amounts.paid===amounts.refunded,'有已收款项，请先登记退款再取消。',409);
      const reason=text(input.note,'取消原因',140);
      for(const task of tasks){task.status='已取消';task.cancelReason=reason;task.cancelledAt=now();}
      for(const ref of order.refs){
        const child=work.orderList.find(x=>x.id===ref);
        if(child)child.channelHold='自有商城订单已取消';
      }
      for(const allocation of order.manualAllocations??[]){
        adjustStock(allocation.id,selectStock.get(allocation.id).quantity+allocation.qty,'订单 '+order.id+' 取消释放',actor);
      }
      order.state='cancelled';
    } else if(input.action==='pay'||input.action==='refund'){
      if(!finance(order,input.action,input))return {changed:false};
      if(input.action==='refund'&&progress(order,work)!=='已签收'){
        order.refundHold=true;
        for(const ref of order.refs){
          const child=work.orderList.find(row=>row.id===ref);
          if(child)child.channelHold='商城退款待复核';
        }
      }
    } else if(input.action==='resume'){
      const amount=totals(order);
      check(order.state==='confirmed'&&order.refundHold&&amount.paid>amount.refunded,'全额退款订单请核对后办理取消。',409);
      text(input.note,'恢复履约原因',140);
      order.refundHold=false;
      for(const ref of order.refs){
        const child=work.orderList.find(row=>row.id===ref);
        if(child?.channelHold==='商城退款待复核')child.channelHold='';
      }
    } else if(input.action==='manual-send'){
      check(order.state==='confirmed'&&!order.refundHold&&order.manualCount&&!order.manualSent,'没有待发的手工配送商品。',409);
      order.manualSent={at:now(),proof:text(input.note,'发货凭据',100)};
    } else if(input.action==='manual-sign'){
      check(order.state==='confirmed'&&order.manualSent&&!order.manualSigned,'须先登记手工发货。',409);
      order.manualSigned={at:now(),proof:text(input.note,'签收凭据',100)};
    } else throw fault('请选择有效的操作。');
    const note=text(input.note,'操作备注',140,true);
    order.history.push({action:input.action,note,actor,at:now()});
    change.run(JSON.stringify(order),order.id);
    return {changed:true,status:progress(order,work)};
  }
  return {catalog,offer,setStock,submit,buyerStatus,dashboard,act};
}
module.exports={openSales};

