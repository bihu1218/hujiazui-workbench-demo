(function (global,factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else global.WorkOrders=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const DAY='2026-12-06';
  function ensure(cond,message){if(!cond)throw new Error(message);}
  function clean(value,label,max=100){
    const x=String(value??'').trim();ensure(x&&x.length<=max,'请核对'+label+'。');return x;
  }
  function identifier(value,label){
    const x=clean(value,label,36);ensure(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(x),label+'使用字母、数字、下划线或短横线。');return x.toUpperCase();
  }
  function int(value,min,max,label){
    ensure(value!==''&&value!==undefined&&value!==null,'请填写'+label+'。');
    const n=Number(value);ensure(Number.isInteger(n)&&n>=min&&n<=max,'请核对'+label+'。');return n;
  }
  function fen(value,label,min=0){
    ensure(value!==''&&value!==undefined&&value!==null&&/^\d+(\.\d{1,2})?$/.test(String(value)),'请填写合法的'+label+'。');
    const v=Math.round(Number(value)*100);return int(v,min,100000000,label);
  }
  function validDate(value){
    if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))return false;
    const day=new Date(value+'T00:00:00Z');
    return Number.isFinite(day.valueOf())&&day.toISOString().slice(0,10)===value;
  }
  function date(value){
    const day=String(value??'');
    ensure(validDate(day),'请选择有效日期。');
    return day;
  }
  function deliveryDate(value){
    if(value==null||value==='')return '';
    ensure(typeof value==='string','请选择有效配送日期。');
    return date(value);
  }
  function deliveryText(value,label,max,multiline=false){
    if(value==null)return '';
    ensure(typeof value==='string','请核对'+label+'。');
    const text=value.trim();
    const controls=multiline?/\p{Cc}/u.test(text.replace(/[\r\n]/g,'')):/\p{Cc}/u.test(text);
    ensure(text.length<=max&&!controls,'请核对'+label+'。');
    return text;
  }
  function applyDelivery(order,input){
    const fields={
      deliveryDate,
      deliveryAddress:value=>deliveryText(value,'配送地址',200),
      deliveryContact:value=>deliveryText(value,'配送联系人及电话',80),
      deliveryNote:value=>deliveryText(value,'配送备注',250,true)
    };
    const updated={...order};
    for(const [key,normalize] of Object.entries(fields)){
      if(!Object.hasOwn(input,key))continue;
      const value=normalize(input[key]);
      if(value)updated[key]=value;
      else delete updated[key];
    }
    return updated;
  }
  const find=(rows,id)=>rows.find(x=>x.id===id);
  function get(rows,id,message){const x=find(rows,id);ensure(x,message);return x;}
  function insert(rows,value,label='编号'){ensure(!find(rows,value.id),label+'已存在。');rows.push(value);return value;}
  function next(rows,prefix){let n=rows.length+1;while(find(rows,prefix+'-'+String(n).padStart(3,'0')))n++;return prefix+'-'+String(n).padStart(3,'0');}
  function fresh(old){
    const copy=(old&&typeof old==='object')?old:{};
    return {
      farms:[{id:'F01',name:'测试一场',owner:'农户甲'},{id:'F02',name:'测试二场',owner:'农户乙'},{id:'F03',name:'测试三场',owner:'农户丙'}],
      batches:[{id:'JC-01',farm:'F01',placed:5000,date:'2026-09-01'},{id:'JC-02',farm:'F02',placed:3000,date:'2026-09-08'},{id:'JC-03',farm:'F03',placed:2400,date:'2026-09-15'}],
      people:[{id:'Y01',name:'配送甲',role:'配送'},{id:'Y02',name:'配送乙',role:'配送'},{id:'Y03',name:'配送丙',role:'配送'}],
      customers:[{id:'KH-01',name:'东岭团餐（测试客户）',channel:'团餐'}],
      followups:copy.follow?[{id:'GJ-001',customer:'KH-01',date:DAY,content:'已联系客户确认送货安排。'}]:[],
      reports:(copy.reports||[]).map((x,i)=>({id:'RB-'+String(i+1).padStart(3,'0'),batch:'JC-0'+x.farm.slice(-1),date:x.day,eggs:x.eggs,feed:x.feed,loss:x.loss,status:x.status})),
      stock:(copy.stock||[]).map(x=>({id:x.id,batch:'JC-0'+x.farm.slice(-1),item:'鲜蛋',quantity:x.quantity,report:'',date:DAY})),
      purchases:[],orderList:[{id:'DD-1206-01',customer:'KH-01',date:DAY,item:'鲜蛋',quantity:1200,unitFen:90}],
      shipments:(copy.shipments||[]).map(x=>({...x,order:'DD-1206-01'})),
      receipts:(copy.receipts||[]).map(x=>({...x,order:'DD-1206-01',date:DAY})),
      settlements:copy.settlement?[{...copy.settlement,id:'JS-001',order:'DD-1206-01',contract:'XY-01/V1'}]:[],
      contracts:[{id:'XY-01/V1',number:'XY-01',version:'V1',partner:'测试合作方',start:'2026-01-01',end:'2026-12-31',company:30,grower:50,village:20,status:'已确认'}],
      inspections:[]
    };
  }

  const feedMaterials=Object.freeze({feed:'饲料',concentrate:'精料',fermented:'发酵料'});
  const grams=value=>Math.round((value??0)*1000);
  function measure(value,label,maximum,allowZero=true){
    const raw=String(value??'');
    ensure(/^\d+(\.\d{1,3})?$/.test(raw),'请填写'+label+'，最多保留三位小数。');
    const amount=Number(raw);
    ensure(amount>=0&&amount<=maximum&&(allowZero||amount>0),'请核对'+label+'。');
    return amount;
  }
  function birdRemovals(state,batchId){
    const recorded=state.reports.filter(row=>row.batch===batchId).reduce((sum,row)=>sum+row.loss+(row.sold??0),0);
    const transferred=state.stock.filter(lot=>lot.item==='土鸡'&&lot.batch===batchId).reduce((sum,lot)=>sum+lot.quantity,0);
    return recorded+transferred;
  }
  function farmLedgerData(state,{flocks=true,feed=true}={}){
    const batches=new Map(state.batches.map(batch=>[batch.id,batch]));
    const movements=[];
    if(flocks){
      for(const report of state.reports){
        movements.push({batch:report.batch,date:report.date,loss:report.loss,sold:report.sold??0});
      }
      const birdLots=new Map();
      for(const lot of state.stock.filter(row=>row.item==='土鸡')){
        birdLots.set(lot.id,lot.batch);
        movements.push({batch:lot.batch,date:lot.date,transferred:lot.quantity});
      }
      for(const task of state.shipments){
        if(task.status==='已签收'&&birdLots.has(task.lot)&&validDate(task.signedOn)){
          movements.push({batch:birdLots.get(task.lot),date:task.signedOn,shipmentSale:task.quantity});
        }
      }
    }
    const usage=new Map();
    if(feed){
      for(const report of state.reports){
        const farm=batches.get(report.batch)?.farm;
        if(!farm)continue;
        const key=JSON.stringify([farm,report.date]);
        const row=usage.get(key)??{farm,date:report.date,feed:0,concentrate:0,fermented:0};
        for(const material of Object.keys(feedMaterials))row[material]+=grams(report[material]);
        usage.set(key,row);
      }
    }
    return {movements,usage:[...usage.values()],arrivals:feed?state.purchases.filter(row=>row.farm&&Object.hasOwn(feedMaterials,row.material))
      .map(({farm,material,date,quantity,opening})=>({farm,material,date,grams:grams(quantity),opening})):[]};
  }
  function flockLedger(data,batches,day){
    const byBatch=new Map(batches.filter(batch=>batch.date<=day).map(batch=>[batch.id,{
      ...batch,loss:0,sold:0,transferred:0,todayDirect:0,todayShipment:0,remaining:batch.placed
    }]));
    for(const event of data.movements){
      const batch=byBatch.get(event.batch);
      if(!batch||event.date>day)continue;
      batch.loss+=event.loss??0;
      batch.sold+=event.sold??0;
      batch.transferred+=event.transferred??0;
      batch.remaining-=(event.loss??0)+(event.sold??0)+(event.transferred??0);
      if(event.date===day){
        batch.todayDirect+=event.sold??0;
        batch.todayShipment+=event.shipmentSale??0;
      }
    }
    return [...byBatch.values()];
  }
  function feedLedger(data,farm,day){
    const arrivals=data.arrivals.filter(row=>row.farm===farm&&row.date<=day);
    const usage=data.usage.filter(row=>row.farm===farm&&row.date<=day);
    return Object.entries(feedMaterials).map(([material,label])=>{
      const receipts=arrivals.filter(row=>row.material===material);
      const opening=receipts.find(row=>row.opening);
      const since=opening?.date||(receipts.length?receipts.reduce((first,row)=>row.date<first?row.date:first,day):'');
      const relevant=receipts.filter(row=>row.date>=since);
      const received=relevant.filter(row=>!row.opening).reduce((sum,row)=>sum+row.grams,0);
      const used=usage.filter(row=>row.date>=since).reduce((sum,row)=>sum+row[material],0);
      return {label,since,hasOpening:Boolean(opening),opening:(opening?.grams??0)/1000,received:received/1000,
        used:used/1000,remaining:since?((opening?.grams??0)+received-used)/1000:null};
    });
  }
  function create(state,kind,x,options={}){
    const legacyMemo=typeof x.id==='string'&&x.id.trim()&&!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(x.id.trim());
    const input=legacyMemo?{...x,id:undefined,memo:x.memo??x.id}:x;
    const memo=recordMemo(input.memo);
    const row=createRecord(state,kind,input,options);
    if(memo)row.memo=memo;
    return row;
  }
  function recordMemo(value){
    if(value==null)return '';
    ensure(typeof value==='string'&&value.length<=2000,'备注最多 2000 字。');
    return value;
  }
  function inspectionFields(state,x,day){
    const batch=get(state.batches,x.batch,'请选择鸡群批次。');
    ensure(day>=batch.date,'巡查日期不能早于入栏。');
    return {batch:batch.id,owner:clean(x.owner,'巡查人员',40),finding:clean(x.finding,'巡查事项',280)};
  }
  function createRecord(state,kind,x,{createdBy,channelOrder=false,channelKind,channelName}={}){
    const idFor=(rows,prefix)=>x.id?.trim()?identifier(x.id,'编号'):next(rows,prefix);
    if(kind==='farms')return insert(state.farms,{id:idFor(state.farms,'F'),name:clean(x.name,'场区名'),owner:clean(x.owner,'养殖负责人')});
    if(kind==='people'){
      ensure(['配送','仓库','财务','场长','养殖户','销售'].includes(x.role),'请选择岗位。');
      return insert(state.people,{id:idFor(state.people,'RY'),name:clean(x.name,'人员姓名',40),role:x.role});
    }
    if(kind==='customers'){
      ensure(['团餐','批发','零售','电商','其他'].includes(x.channel),'请选择客户类型。');
      return insert(state.customers,{id:idFor(state.customers,'KH'),name:clean(x.name,'客户名称'),channel:x.channel});
    }
    if(kind==='followups'){
      get(state.customers,x.customer,'客户不存在。');
      return insert(state.followups,{id:next(state.followups,'GJ'),customer:x.customer,date:date(x.date),content:clean(x.content,'跟进内容',250)});
    }
    if(kind==='batches'){
      get(state.farms,x.farm,'场区不存在。');
      return insert(state.batches,{id:idFor(state.batches,'JC'),farm:x.farm,date:date(x.date),placed:int(x.placed,1,200000,'入栏数量')});
    }
    if(kind==='reports'){
      const batch=get(state.batches,x.batch,'鸡群批次不存在。'), day=date(x.date);
      ensure(day>=batch.date,'日报日期早于入栏。');
      ensure(!state.reports.some(r=>r.date===day&&r.batch===x.batch),'该批次当天已有日报。');
      const loss=int(x.loss,0,batch.placed,'死淘数'),sold=int(x.sold??0,0,batch.placed,'直售土鸡数');
      ensure(birdRemovals(state,batch.id)+loss+sold<=batch.placed,'本批次死淘、直售及土鸡入库合计超过入栏数量。');
      return insert(state.reports,{id:next(state.reports,'RB'),batch:batch.id,date:day,eggs:int(x.eggs,0,batch.placed,'产蛋数'),
        feed:measure(x.feed,'饲料公斤数',200000),concentrate:measure(x.concentrate??0,'精料公斤数',200000),
        fermented:measure(x.fermented??0,'发酵料公斤数',200000),water:measure(x.water??0,'饮水升数',2000000),
        loss,sold,salesNote:deliveryText(x.salesNote,'销售记录',250,true),status:'待审核'});
    }
    if(kind==='stock'){
      const day=date(x.date), id=idFor(state.stock,'DP');
      if(x.item==='鲜蛋'){
        const row=get(state.reports,x.report,'请选择日报。');
        ensure(row.status==='已审核'&&day>=row.date,'入库需要已审核的来源日报，日期不能早于日报。');
        const used=state.stock.filter(z=>z.report===row.id).reduce((n,z)=>n+z.quantity,0);
        return insert(state.stock,{id,item:'鲜蛋',batch:row.batch,report:row.id,date:day,quantity:int(x.quantity,1,row.eggs-used,'本次入库数量')});
      }
      ensure(x.item==='土鸡','请选择商品。');
      const batch=get(state.batches,x.batch,'请选择鸡群批次。');
      ensure(day>=batch.date,'入库日期不能早于入栏。');
      const quantity=int(x.quantity,1,batch.placed,'本次入库数量');
      ensure(birdRemovals(state,batch.id)+quantity<=batch.placed,'土鸡入库超过该批次当前存栏。');
      return insert(state.stock,{id,item:'土鸡',batch:batch.id,report:'',date:day,quantity});
    }
    if(kind==='purchases'){
      if(x.material){
        ensure(Object.hasOwn(feedMaterials,x.material),'请选择用料品种。');
        const farm=get(state.farms,x.farm,'请选择到场的场区。');
        const opening=x.opening===true;
        if(opening)ensure(!state.purchases.some(row=>row.farm===farm.id&&row.material===x.material&&row.opening),
          '本场已有这一品种的期初库存，可在到场台账修改。');
        return insert(state.purchases,{id:idFor(state.purchases,'CG'),farm:farm.id,material:x.material,
          item:feedMaterials[x.material],vendor:deliveryText(x.vendor,'来料来源',100)||(opening?'期初盘点':'到场登记'),
          date:date(x.date),quantity:measure(x.quantity,'到场数量（公斤）',1000000,opening),unit:'公斤',opening});
      }
      ensure(['公斤','件','袋'].includes(x.unit),'请选择采购单位。');
      return insert(state.purchases,{id:idFor(state.purchases,'CG'),vendor:clean(x.vendor,'供应方'),item:clean(x.item,'物料'),date:date(x.date),quantity:int(x.quantity,1,1000000,'入库数量'),unit:x.unit});
    }
    if(kind==='orderList'){
      get(state.customers,x.customer,'请选择客户。');ensure(['鲜蛋','土鸡'].includes(x.item),'请选择商品。');
      const order={id:idFor(state.orderList,'DD'),customer:x.customer,date:date(x.date),item:x.item,quantity:int(x.quantity,1,200000,'订货数量')};
      if(channelOrder){order.channel=channelName||'渠道订单';order.channelKind=channelKind;}
      else order.unitFen=fen(x.price,'单价',1);
      if(createdBy)order.createdBy=createdBy;
      return insert(state.orderList,applyDelivery(order,x));
    }
    if(kind==='shipments'){
      const order=get(state.orderList,x.order,'请选择订单。'),lot=get(state.stock,x.lot,'请选择入库批次。'),driver=get(state.people,x.driver,'请选择配送员。');
      ensure(!deliveryBlock(order),deliveryBlock(order));
      ensure(lot.item===order.item&&driver.role==='配送','配送员或入库商品与订单不符。');
      ensure(!driver.deliveryPaused,'该配送账号已停用或未开通配送权限。');
      const orderedLeft=order.quantity-state.shipments.filter(s=>s.order===order.id&&s.status!=='已取消').reduce((n,s)=>n+s.quantity,0);
      const quantity=int(x.quantity,1,Math.min(available(state,lot.id),orderedLeft),'发货数量，不能超过库存或订单余量');
      const day=deliveryDate(x.deliveryDate)||order.deliveryDate;
      const shipment={id:next(state.shipments,'TH'),order:order.id,lot:lot.id,driver:driver.id,quantity,status:'待出库'};
      if(day)shipment.deliveryDate=day;
      return insert(state.shipments,shipment);
    }
    if(kind==='receipts'){
      const order=get(state.orderList,x.order,'请选择订单。'), totals=finance(state,order.id);
      ensure(!order.channel,'商城或渠道订单的到账请在各自订单中登记。');
      const amount=fen(x.amount,'到账金额',1);ensure(amount<=totals.due,'到账金额超过当前应收余额。');
      const receiptDate=date(x.date);ensure(receiptDate>=order.date,'收款日期不能早于订单日期。');
      return insert(state.receipts,{id:idFor(state.receipts,'SK'),order:order.id,date:receiptDate,fen:amount},'回款凭据编号');
    }
    if(kind==='contracts'){
      const number=identifier(x.number,'协议编号'),version=identifier(x.version,'协议版本');
      const start=date(x.start),end=date(x.end);ensure(start<=end,'协议结束日期不能早于起始日期。');
      const company=int(x.company,0,100,'公司比例'),grower=int(x.grower,0,100,'养殖方比例'),village=int(x.village,0,100,'村集体比例');
      ensure(company+grower+village===100,'各方比例合计应为 100%。');
      return insert(state.contracts,{id:number+'/'+version,number,version,start,end,partner:clean(x.partner,'合作方'),company,grower,village,status:'待确认'},'协议编号和版本');
    }
    if(kind==='inspections'){
      const instant=new Date(),day=businessDay(instant);
      return insert(state.inspections,{id:idFor(state.inspections,'XC'),date:day,recordedAt:instant.toISOString(),
        ...(createdBy&&{recordedBy:createdBy}),...inspectionFields(state,x,day),status:'待复查'});
    }
    if(kind==='settlements'){
      const order=get(state.orderList,x.order,'请选择订单。'),rule=get(state.contracts,x.contract,'请选择已确认协议。');
      ensure(!order.channel,'商城或渠道订单请在各自订单中对账。');
      ensure(rule.status==='已确认'&&order.date>=rule.start&&order.date<=rule.end,'协议未确认或不覆盖订单日期。');
      ensure(!state.settlements.some(s=>s.order===order.id),'该订单已有分账草案。');
      const totals=finance(state,order.id);ensure(totals.signedQty===order.quantity&&totals.due===0,'整单签收并结清后才可分账。');
      const cost=fen(x.cost,'成本');ensure(cost<=totals.received,'成本超过实收，需人工处理。');
      const profit=totals.received-cost;
      const result={id:next(state.settlements,'JS'),order:order.id,contract:rule.id,cost,profit,company:0,grower:0,village:0,status:'待三方签认'};
      result.company=Math.floor(profit*rule.company/100);
      result.grower=Math.floor(profit*rule.grower/100);
      result.village=profit-result.company-result.grower;
      return insert(state.settlements,result);
    }
    throw new Error('未知业务栏目。');
  }

  function edit(state,kind,id,patch){
    const rows=state[kind],old=get(rows,id,'记录不存在。');
    const index=rows.indexOf(old);
    const note=Object.hasOwn(patch,'memo')?{memo:recordMemo(patch.memo)}:{};
    if(kind==='farms'){
      rows[index]={...old,...note,name:clean(patch.name,'场区名'),owner:clean(patch.owner,'养殖负责人')};return rows[index];
    }
    if(kind==='customers'){
      ensure(['团餐','批发','零售','电商','其他'].includes(patch.channel),'请选择客户类型。');
      rows[index]={...old,...note,name:clean(patch.name,'客户名称'),channel:patch.channel};return rows[index];
    }
    if(kind==='people'){
      ensure(!old.accountUsername,'账号派单权限请在员工子账号中维护。');
      ensure(['配送','仓库','财务','场长','养殖户','销售'].includes(patch.role),'请选择岗位。');
      ensure(!state.shipments.some(s=>s.driver===id)||patch.role===old.role,'已有配送关联，不能更换岗位。');
      rows[index]={...old,...note,name:clean(patch.name,'人员姓名',40),role:patch.role};return rows[index];
    }
    if(kind==='reports')ensure(old.status==='待审核','已审核日报需走更正流程。');
    if(kind==='batches')ensure(!state.reports.some(x=>x.batch===id)&&!state.stock.some(x=>x.batch===id)&&!state.inspections.some(x=>x.batch===id),'已引用的鸡群批次不能改场区、日期或数量。');
    if(kind==='stock')ensure(!state.shipments.some(x=>x.lot===id),'已配货批次不能直接改入库数量。');
    if(kind==='orderList'){
      ensure(!old.channel,'商城和渠道订单请从来源订单管理。配送信息可单独修改。');
      ensure(!state.shipments.some(x=>x.order===id),'已分配配送任务的订单不能直接改数量和价格。');
    }
    if(kind==='contracts')ensure(old.status==='待确认','已确认协议请新增版本。');
    if(kind==='inspections'){
      ensure(old.status==='待复查','已复查巡查单请另建复查记录。');
      rows[index]={...old,...note,...inspectionFields(state,{...old,...patch},old.date)};
      return rows[index];
    }
    ensure(['reports','batches','stock','purchases','orderList','contracts'].includes(kind),'该记录不能直接修改。');
    const input={...old,...patch,id};
    if(kind==='orderList'&&patch.price===undefined)input.price=(old.unitFen/100).toFixed(2);
    if(kind==='contracts'){input.number=old.number;input.version=old.version;}
    const staging={...state,[kind]:rows.filter(x=>x.id!==id)};
    const updated=create(staging,kind,input,{createdBy:old.createdBy});
    updated.id=id;
    rows[index]=updated;
    return updated;
  }

  function deliveryBlock(order){
    if(!order?.channel)return '';
    if(order.channelHold)return order.channelHold;
    if(order.channelKind!=='pickup'&&(!order.deliveryAddress||!order.deliveryContact))return '待确认配送资料';
    return '';
  }
  function dispatchRows(state,cutoff){
    const assignments=new Map();
    for(const task of state.shipments){
      if(task.status==='已取消')continue;
      const group=assignments.get(task.order)||[];
      group.push(task);
      assignments.set(task.order,group);
    }
    const rows=[];
    for(const order of state.orderList){
      if(deliveryBlock(order))continue;
      const tasks=assignments.get(order.id)||[];
      const planned=order.deliveryDate||order.date;
      let unassigned=order.quantity;
      for(const task of tasks){
        unassigned-=task.quantity;
        const day=task.deliveryDate||planned;
        if(task.status==='待出库'&&day<=cutoff)rows.push({order,task,day,quantity:task.quantity});
      }
      if(unassigned>0&&planned<=cutoff)rows.push({order,task:null,day:planned,quantity:unassigned});
    }
    return rows.sort((a,b)=>a.day.localeCompare(b.day)||a.order.id.localeCompare(b.order.id));
  }
  function shipBatch(state,input){
    ensure(input&&typeof input==='object'&&!Array.isArray(input),'请核对发货清单。');
    const cutoff=date(input.cutoff);
    ensure(Array.isArray(input.orders)&&input.orders.length>0&&input.orders.every(id=>typeof id==='string'),'请勾选待发货订单。');
    const selected=new Set(input.orders);
    const rows=dispatchRows(state,cutoff).filter(row=>selected.has(row.order.id));
    ensure(new Set(rows.map(row=>row.order.id)).size===selected.size,'有订单已发货或不在所选日期内，请刷新清单。');

    const staging={...state,shipments:state.shipments.map(task=>({...task}))};
    const lots=state.stock.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
    for(const {order,task,quantity} of rows){
      if(task){
        action(staging,'ship',task.id);
        continue;
      }
      let remaining=quantity;
      for(const lot of lots){
        if(lot.item!==order.item)continue;
        const take=Math.min(remaining,available(staging,lot.id));
        if(take<=0)continue;
        const created=create(staging,'shipments',{order:order.id,lot:lot.id,driver:input.driver,quantity:take,deliveryDate:cutoff});
        action(staging,'ship',created.id);
        remaining-=take;
        if(!remaining)break;
      }
      ensure(!remaining,order.id+' 的'+order.item+'库存不足，本次批量发货未保存。');
    }
    state.shipments=staging.shipments;
  }
  function orderStatus(state,order){
    let shipped=0,signed=0;
    for(const task of state.shipments){
      if(task.order!==order.id)continue;
      if(task.status==='已签收')signed+=task.quantity;
      if(task.status==='已出库'||task.status==='已签收')shipped+=task.quantity;
    }
    if(signed===order.quantity)return '已签收';
    if(shipped===order.quantity)return '已发货';
    return deliveryBlock(order)||(shipped?'部分发货':'待发货');
  }

  const shanghaiDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
  function businessDay(instant=new Date()){
    return shanghaiDay.format(instant);
  }
  function signedDate(state,task,value){
    const day=date(value);
    const order=get(state.orderList,task.order,'订单不存在。');
    ensure(day>=order.date&&day<=businessDay(),'实际签收日期须在下单日与今天之间。');
    return day;
  }
  function monthLedger(state,month,today=businessDay()){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return {rows:[],cutoff:'',closed:false};
    const start=month+'-01';
    const end=new Date(start+'T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth()+1);
    end.setUTCDate(0);
    const monthEnd=end.toISOString().slice(0,10);
    if(today<start)return {rows:[],cutoff:'',closed:false};
    const closed=today>monthEnd;
    const cutoff=closed?monthEnd:today;
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth()+1);
    const nextMonth=end.toISOString().slice(0,7);
    const byOrder=new Map(state.orderList.filter(order=>!order.channel).map(order=>[order.id,{
      order, openingQty:0, signedQty:0, openingPaid:0, periodPaid:0, nextPaid:0, unknownQty:0, undatedReceipts:0
    }]));
    for(const task of state.shipments){
      if(task.status!=='已签收')continue;
      const row=byOrder.get(task.order);
      if(!row)continue;
      if(!validDate(task.signedOn)){row.unknownQty+=task.quantity;continue;}
      if(task.signedOn<start)row.openingQty+=task.quantity;
      if(task.signedOn<=cutoff)row.signedQty+=task.quantity;
    }
    for(const receipt of state.receipts){
      const row=byOrder.get(receipt.order);
      if(!row)continue;
      if(!validDate(receipt.date)){row.undatedReceipts++;continue;}
      if(receipt.date>today)continue;
      if(receipt.date<start)row.openingPaid+=receipt.fen;
      else if(receipt.date<=cutoff)row.periodPaid+=receipt.fen;
      else if(receipt.date.slice(0,7)===nextMonth)row.nextPaid+=receipt.fen;
    }
    const rows=[];
    for(const row of byOrder.values()){
      const {order,openingQty,signedQty,openingPaid,periodPaid,nextPaid,unknownQty,undatedReceipts}=row;
      if(order.date>cutoff)continue;
      const openingBalance=openingQty*order.unitFen-openingPaid;
      const incomplete=Boolean(unknownQty||undatedReceipts);
      if(order.date<start&&!openingBalance&&signedQty===openingQty&&!periodPaid&&!incomplete)continue;
      const ordered=order.quantity*order.unitFen;
      const signed=signedQty*order.unitFen;
      const balance=signed-openingPaid-periodPaid;
      rows.push({order,ordered,periodPaid,nextPaid,unknownQty,undatedReceipts,
        openingDue:incomplete?null:Math.max(0,openingBalance),
        signedQty:unknownQty?null:signedQty,signed:unknownQty?null:signed,
        due:incomplete?null:Math.max(0,balance),
        prepaid:incomplete?null:Math.max(0,-balance),
        unsigned:unknownQty?null:ordered-signed
      });
    }
    rows.sort((a,b)=>a.order.date.localeCompare(b.order.date)||a.order.id.localeCompare(b.order.id));
    return {rows,cutoff,closed};
  }
  function action(state,kind,id,extra){
    if(kind==='batch-ship')return shipBatch(state,extra);
    if(kind==='plan-order'){
      const order=get(state.orderList,id,'订单不存在。');
      ensure(extra&&typeof extra==='object'&&!Array.isArray(extra),'请填写配送信息。');
      const updated=applyDelivery(order,extra);
      state.orderList[state.orderList.indexOf(order)]=updated;
      return updated;
    }
    if(kind==='report-approve'){
      const item=get(state.reports,id,'日报不存在。');ensure(item.status==='待审核','该日报已审核。');
      const batch=get(state.batches,item.batch,'鸡群批次不存在。');
      ensure(birdRemovals(state,batch.id)<=batch.placed,'该批次累计出栏超过入栏数量，请先核对日报与土鸡入库。');
      item.status='已审核';return item;
    }
    if(kind==='contract-approve'){
      const item=get(state.contracts,id,'协议版本不存在。');ensure(item.status==='待确认','该协议已确认。');
      ensure(!state.contracts.some(x=>x.id!==id&&x.number===item.number&&x.status==='已确认'&&x.start<=item.end&&item.start<=x.end),'同协议的已确认版本日期重叠。');
      item.status='已确认';return item;
    }
    if(kind==='inspection-close'){
      const item=get(state.inspections,id,'巡查单不存在。');ensure(item.status==='待复查','该记录已复查。');
      item.review=clean(extra,'复查结果',280);item.status='已复查';return item;
    }
    if(kind==='record-sign-date'){
      const item=get(state.shipments,id,'配送任务不存在。');
      ensure(item.status==='已签收'&&!validDate(item.signedOn),'仅可补录没有日期的已签收任务。');
      item.signedOn=signedDate(state,item,extra);
      return item;
    }
    if(kind==='ship'||kind==='sign'){
      const item=get(state.shipments,id,'配送任务不存在。');
      if(kind==='ship'){
        ensure(item.status==='待出库','该配送任务不能再次出库。');
        const block=deliveryBlock(get(state.orderList,item.order,'订单不存在。'));
        ensure(!block,block);
        item.status='已出库';
      }
      else{ensure(item.status==='已出库','登记出库后才可签收。');
        const input=typeof extra==='string'?{proof:extra,date:businessDay()}:extra;
        const proof=clean(input?.proof,'签收凭据号',50);
        ensure(!state.shipments.some(s=>s.proof===proof),'签收凭据号已存在。');
        item.signedOn=signedDate(state,item,input?.date);
        item.proof=proof;
        item.status='已签收';
      }
      return item;
    }
    throw new Error('未知操作。');
  }
  function finance(state,id){
    const order=find(state.orderList,id);
    if(!order)return {ordered:0,signed:0,signedQty:0,received:0,due:0};
    const signedQty=state.shipments.filter(x=>x.order===id&&x.status==='已签收').reduce((n,x)=>n+x.quantity,0);
    if(order.channel)return {ordered:0,signed:0,signedQty,received:0,due:0};
    const signed=signedQty*order.unitFen;
    const received=state.receipts.filter(x=>x.order===id).reduce((n,x)=>n+x.fen,0);
    return {ordered:order.quantity*order.unitFen,signedQty,signed,received,due:signed-received};
  }
  function available(state,id){
    const lot=find(state.stock,id);
    return lot?lot.quantity-(lot.reserved??state.shipments.filter(x=>x.lot===id&&x.status!=='已取消').reduce((n,x)=>n+x.quantity,0)):0;
  }
  return {DAY,fresh,create,edit,action,finance,available,dispatchRows,deliveryBlock,orderStatus,monthLedger,validDate,businessDay,feedMaterials,farmLedgerData,flockLedger,feedLedger};
});