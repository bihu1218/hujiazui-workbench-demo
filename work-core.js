(function (global,factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else global.WorkOrders=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const DAY='2026-12-06';
  const shanghaiDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
  const businessDay=(instant=new Date())=>shanghaiDay.format(instant);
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
  function date(value){
    const x=String(value??'');const d=new Date(x+'T00:00:00Z');
    ensure(/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===x,'请选择有效日期。');
    return x;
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
  function inspectionFields(state,x,day){
    const batch=get(state.batches,x.batch,'请选择鸡群批次。');
    ensure(day>=batch.date,'巡查日期不能早于入栏。');
    return {batch:batch.id,owner:clean(x.owner,'巡查人员',40),finding:clean(x.finding,'巡查事项',280)};
  }
  function create(state,kind,x){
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
      return insert(state.reports,{id:next(state.reports,'RB'),batch:x.batch,date:day,eggs:int(x.eggs,0,batch.placed,'产蛋数'),feed:int(x.feed,0,200000,'用料公斤数'),loss:int(x.loss,0,batch.placed,'死亡数'),status:'待审核'});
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
      const used=state.stock.filter(z=>z.item==='土鸡'&&z.batch===batch.id).reduce((n,z)=>n+z.quantity,0);
      const loss=state.reports.filter(z=>z.batch===batch.id&&z.status==='已审核').reduce((n,z)=>n+z.loss,0);
      return insert(state.stock,{id,item:'土鸡',batch:batch.id,report:'',date:day,quantity:int(x.quantity,1,batch.placed-used-loss,'本次入库数量')});
    }
    if(kind==='purchases'){
      ensure(['公斤','件','袋'].includes(x.unit),'请选择采购单位。');
      return insert(state.purchases,{id:idFor(state.purchases,'CG'),vendor:clean(x.vendor,'供应方'),item:clean(x.item,'物料'),date:date(x.date),quantity:int(x.quantity,1,1000000,'入库数量'),unit:x.unit});
    }
    if(kind==='orderList'){
      get(state.customers,x.customer,'请选择客户。');ensure(['鲜蛋','土鸡'].includes(x.item),'请选择商品。');
      return insert(state.orderList,{id:idFor(state.orderList,'DD'),customer:x.customer,date:date(x.date),item:x.item,quantity:int(x.quantity,1,200000,'订货数量'),unitFen:fen(x.price,'单价',1)});
    }
    if(kind==='shipments'){
      const order=get(state.orderList,x.order,'请选择订单。'),lot=get(state.stock,x.lot,'请选择入库批次。'),driver=get(state.people,x.driver,'请选择配送员。');
      ensure(lot.item===order.item&&driver.role==='配送','配送员或入库商品与订单不符。');
      const orderedLeft=order.quantity-state.shipments.filter(s=>s.order===order.id).reduce((n,s)=>n+s.quantity,0);
      const quantity=int(x.quantity,1,Math.min(available(state,lot.id),orderedLeft),'发货数量，不能超过库存或订单余量');
      return insert(state.shipments,{id:next(state.shipments,'TH'),order:order.id,lot:lot.id,driver:driver.id,quantity,status:'待出库'});
    }
    if(kind==='receipts'){
      const order=get(state.orderList,x.order,'请选择订单。'), totals=finance(state,order.id);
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
        ...inspectionFields(state,x,day),status:'待复查'});
    }
    if(kind==='settlements'){
      const order=get(state.orderList,x.order,'请选择订单。'),rule=get(state.contracts,x.contract,'请选择已确认协议。');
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
    if(kind==='farms'){
      rows[index]={...old,name:clean(patch.name,'场区名'),owner:clean(patch.owner,'养殖负责人')};return rows[index];
    }
    if(kind==='customers'){
      ensure(['团餐','批发','零售','电商','其他'].includes(patch.channel),'请选择客户类型。');
      rows[index]={...old,name:clean(patch.name,'客户名称'),channel:patch.channel};return rows[index];
    }
    if(kind==='people'){
      ensure(['配送','仓库','财务','场长','养殖户','销售'].includes(patch.role),'请选择岗位。');
      ensure(!state.shipments.some(s=>s.driver===id)||patch.role===old.role,'已有配送关联，不能更换岗位。');
      rows[index]={...old,name:clean(patch.name,'人员姓名',40),role:patch.role};return rows[index];
    }
    if(kind==='reports')ensure(old.status==='待审核','已审核日报需走更正流程。');
    if(kind==='batches')ensure(!state.reports.some(x=>x.batch===id)&&!state.stock.some(x=>x.batch===id)&&!state.inspections.some(x=>x.batch===id),'已引用的鸡群批次不能改场区、日期或数量。');
    if(kind==='stock')ensure(!state.shipments.some(x=>x.lot===id),'已配货批次不能直接改入库数量。');
    if(kind==='orderList')ensure(!state.shipments.some(x=>x.order===id),'已分配配送任务的订单不能直接改数量和价格。');
    if(kind==='contracts')ensure(old.status==='待确认','已确认协议请新增版本。');
    if(kind==='inspections'){
      ensure(old.status==='待复查','已复查巡查单请另建复查记录。');
      rows[index]={...old,...inspectionFields(state,{...old,...patch},old.date)};
      return rows[index];
    }
    ensure(['reports','batches','stock','purchases','orderList','contracts'].includes(kind),'该记录不能直接修改。');
    const input={...old,...patch,id};
    if(kind==='orderList'&&patch.price===undefined)input.price=(old.unitFen/100).toFixed(2);
    if(kind==='contracts'){input.number=old.number;input.version=old.version;}
    const staging={...state,[kind]:rows.filter(x=>x.id!==id)};
    const updated=create(staging,kind,input);
    updated.id=id;
    rows[index]=updated;
    return updated;
  }

  function action(state,kind,id,extra){
    if(kind==='report-approve'){
      const item=get(state.reports,id,'日报不存在。');ensure(item.status==='待审核','该日报已审核。');item.status='已审核';return item;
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
    if(kind==='ship'||kind==='sign'){
      const item=get(state.shipments,id,'配送任务不存在。');
      if(kind==='ship'){ensure(item.status==='待出库','该配送任务不能再次出库。');item.status='已出库';}
      else{ensure(item.status==='已出库','登记出库后才可签收。');
        const proof=clean(extra,'签收凭据号',50);ensure(!state.shipments.some(s=>s.proof===proof),'签收凭据号已存在。');item.proof=proof;item.status='已签收';}
      return item;
    }
    throw new Error('未知操作。');
  }
  function finance(state,id){
    const order=find(state.orderList,id);
    if(!order)return {ordered:0,signed:0,signedQty:0,received:0,due:0};
    const signedQty=state.shipments.filter(x=>x.order===id&&x.status==='已签收').reduce((n,x)=>n+x.quantity,0);
    const signed=signedQty*order.unitFen;
    const received=state.receipts.filter(x=>x.order===id).reduce((n,x)=>n+x.fen,0);
    return {ordered:order.quantity*order.unitFen,signedQty,signed,received,due:signed-received};
  }
  function available(state,id){
    const lot=find(state.stock,id);
    return lot?lot.quantity-state.shipments.filter(x=>x.lot===id).reduce((n,x)=>n+x.quantity,0):0;
  }
  return {DAY,fresh,create,edit,action,finance,available,businessDay};
});