(() => {
'use strict';
const shared=window.HJZShared;
let catalog,loadError,loading=false;
const presets={
 sales:{scope:'own',access:{orders:'write',clients:'write'}},
 delivery:{scope:'own',dispatch:'assigned',access:{dispatch:'write'}},
 finance:{scope:'company',access:{finance:'write'}},
 farm:{scope:'own',access:{daily:'write',production:'read',stock:'write',patrol:'write',monitor:'read'}}
};
const accountButton=(verb,label,id='')=>'<button class="btn" type="button" data-account="'+verb+'" data-user="'+escapeText(id)+'">'+label+'</button>';
async function request(method='GET',input){
 const response=await fetch('/api/accounts',{
  method,credentials:'same-origin',cache:'no-store',
  ...(input?{headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{})
 });
 if(response.status===401)location.replace('/login');
 const result=await response.json();
 if(!response.ok)throw new Error(result.error||'账号设置暂时无法读取。');
 return result;
}
async function load(){
 if(loading||!isAdminUser())return;
 loading=true;
 try{catalog=await request();loadError=null;}
 catch(error){loadError=error.message;}
 finally{loading=false;if(current==='settings'&&!byId('detail').open)render(false);}
}
function section(){
 if(!catalog&&!loadError)void load();
 if(loadError)return panel('员工子账号','<p class="notice">'+escapeText(loadError)+'</p>'+accountButton('reload','重新读取'));
 if(!catalog)return panel('员工子账号','<p class="muted">正在读取员工账号…</p>');
 const employees=catalog.accounts.filter(account=>account.role==='orderer');
 const usable=employees.filter(account=>!account.disabled).length;
 return panel('员工子账号',
  '<p class="muted">'+employees.length+' 个员工账号 · '+usable+' 个启用</p>'+
  actions(accountButton('new-delivery','新增配送账号'),accountButton('new','新增子账号'),accountButton('reload','刷新账号清单'))+
  (employees.map(account=>row(
   escapeText(account.displayName?account.displayName+' · '+account.username:account.username),
   escapeText((account.disabled?'已停用':'已启用')+' · '+(account.orderScope==='company'?'公司订单':'本人订单')+
     (account.dispatchScope==='assigned'?' · 配送仅本人':'')+' · '+Object.keys(account.access).length+' 项功能'),
   accountButton('edit','设置权限',account.username)
  )).join('')||empty('还没有员工子账号。')));
}

function show(account,deliveryOnly=false){
 const editing=Boolean(account),access=account?.access||{},drivers=catalog.drivers||[];
 const check=(name,label,checked)=>'<label class="account-check"><input type="checkbox" name="'+name+'"'+
  (checked?' checked':'')+'><span>'+label+'</span></label>';
 const modules=Object.entries(catalog.modules).map(([key,label])=>
  '<div class="account-permission"><strong>'+escapeText(label)+'</strong>'+check('read-'+key,'查看',Boolean(access[key]))+
  (key==='trace'?'<span></span>':check('write-'+key,'办理',access[key]==='write'))+'</div>').join('');
 const title=editing?'设置员工权限':deliveryOnly?'新增配送账号':'新增员工子账号';
 modal(title,'<form id="account-form" class="form" data-version="'+(account?.version??'')+'" data-delivery-only="'+deliveryOnly+'">'+
  '<label>登录账号<input name="username" autocomplete="off" required minlength="2" maxlength="64"'+
  (editing?' readonly value="'+escapeText(account.username)+'"':'')+'></label>'+
  (deliveryOnly?'':'<label>姓名（可选）<input name="displayName" maxlength="40" value="'+escapeText(account?.displayName||'')+'"></label>')+
  '<label>'+ (editing?'重设密码（留空则保留）':'初始密码')+
  '<input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="256"'+(editing?'':' required')+'></label>'+
  (deliveryOnly?actions(accountButton('generate-delivery-password','生成初始密码'))+
    '<p class="muted">可直接向这个登录账号派单。员工只看分配给自己的配送任务。</p>':
  (editing?check('disabled','停用账号（保存后员工需退出）',account.disabled):'')+
  '<label>常用权限<select name="preset"><option value="">自行勾选</option><option value="sales">销售下单</option>'+
  '<option value="delivery">配送发货</option><option value="finance">财务对账</option><option value="farm">鸡场管理</option></select></label>'+
  '<label>订单可见范围<select name="orderScope" aria-label="订单可见范围"><option value="own">本人录入的订单</option>'+
  '<option value="company"'+(account?.orderScope==='company'?' selected':'')+'>公司全部订单</option></select></label>'+
  '<label>配送任务可见范围<select name="dispatchScope" aria-label="配送任务可见范围"><option value="inherited">沿用订单可见范围</option>'+
  '<option value="assigned"'+(account?.dispatchScope==='assigned'?' selected':'')+'>只看分配给我的配送任务</option></select></label>'+
  '<div data-driver-binding'+(account?.dispatchScope==='assigned'?'':' hidden')+'><label>派单对象<select name="assignedDriverId" aria-label="派单对象"'+
  (account?.dispatchScope==='assigned'?' required':' disabled')+'><option value="@account">直接使用当前子账号</option>'+
  drivers.map(person=>'<option value="'+escapeText(person.id)+'"'+(account?.assignedDriverId===person.id?' selected':'')+'>'+
    escapeText(person.name+' · '+person.id)+'</option>').join('')+'</select></label></div>'+
  '<fieldset class="account-permissions"><legend>分配功能</legend>'+modules+'</fieldset>'+
  '<p class="muted">勾选「办理」会同时授予查看。配送可直接按账号派单。其他栏目按各自权限开放。</p>')+
  '<p class="notice" role="alert" id="account-error" hidden></p><div><button class="btn primary" type="submit">保存账号</button></div></form>');
}

function showNewDeliveryAccess(username,password){
 modal('配送账号已开通','<p>登录账号 <strong>'+escapeText(username)+'</strong></p>'+
  '<div class="form"><label>初始密码<input id="new-delivery-secret" type="password" readonly></label>'+
  actions(accountButton('copy-delivery-password','复制初始密码'),accountButton('toggle-delivery-password','显示初始密码'))+
  '<p class="muted" id="delivery-access-status" role="status">保存好密码后关闭。需要时可由总账号重设密码。</p></div>');
 byId('new-delivery-secret').value=password;
}
function copyDeliveryPassword(){
 const secret=byId('new-delivery-secret'),status=byId('delivery-access-status');
 if(!secret||!status)return;
 const scratch=document.createElement('textarea');
 scratch.value=secret.value;
 scratch.readOnly=true;
 scratch.style.position='fixed';
 scratch.style.left='-9999px';
 byId('detail').append(scratch);
 let copied=false;
 try{scratch.select();copied=document.execCommand('copy');}
 finally{scratch.remove();}
 status.textContent=copied?'已复制初始密码。':'可点显示初始密码，再手动复制。';
}

document.addEventListener('click',async event=>{
 const trigger=event.target.closest('[data-account]');
 if(!trigger||!isAdminUser())return;
 if(trigger.dataset.account==='generate-delivery-password'){
   const form=trigger.closest('#account-form');
   if(!form)return;
   const bytes=crypto.getRandomValues(new Uint8Array(24));
   form.elements.password.value=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_');
   form.dataset.generated='true';
   return;
 }
 if(trigger.dataset.account==='copy-delivery-password'){copyDeliveryPassword();return;}
 if(trigger.dataset.account==='toggle-delivery-password'){
   const secret=byId('new-delivery-secret');
   if(secret){
     const show=secret.type==='password';
     secret.type=show?'text':'password';
     trigger.textContent=show?'隐藏初始密码':'显示初始密码';
   }
   return;
 }
 if(trigger.dataset.account==='reload'){void load();return;}
 await load();
 if(!catalog||loadError)return;
 if(trigger.dataset.account==='new')show();
 if(trigger.dataset.account==='new-delivery')show(null,true);
 if(trigger.dataset.account==='edit'){
   const account=catalog.accounts.find(item=>item.username===trigger.dataset.user&&item.role==='orderer');
   if(account)show(account);
 }
});
function syncDriverBinding(form){
 const active=form.elements.dispatchScope.value==='assigned';
 const select=form.elements.assignedDriverId;
 form.querySelector('[data-driver-binding]').hidden=!active;
 select.disabled=!active;
 select.required=active;
}

document.addEventListener('change',event=>{
 const form=event.target.closest('#account-form');
 if(!form)return;
 if(event.target.name==='preset'){
   const preset=presets[event.target.value];
   if(!preset)return;
   form.elements.orderScope.value=preset.scope;
   form.elements.dispatchScope.value=preset.dispatch||'inherited';
   syncDriverBinding(form);
   for(const key of Object.keys(catalog.modules)){
     form.elements['read-'+key].checked=Boolean(preset.access[key]);
     if(form.elements['write-'+key])form.elements['write-'+key].checked=preset.access[key]==='write';
   }
 }
 if(event.target.name==='dispatchScope')syncDriverBinding(form);
 if(event.target.name.startsWith('write-')&&event.target.checked)form.elements['read-'+event.target.name.slice(6)].checked=true;
 if(event.target.name.startsWith('read-')&&!event.target.checked){
   const write=form.elements['write-'+event.target.name.slice(5)];
   if(write)write.checked=false;
 }
});
document.addEventListener('submit',async event=>{
 const form=event.target;
 if(form.id!=='account-form')return;
 event.preventDefault();
 if(!isAdminUser())return;
 const submit=form.querySelector('[type="submit"]');
 if(submit.disabled)return;
 submit.disabled=true;
 const errorBox=byId('account-error');
 errorBox.hidden=true;
 const inputs=new FormData(form);
 const access={};
 for(const key of Object.keys(catalog.modules)){
   if(inputs.has('write-'+key))access[key]='write';
   else if(inputs.has('read-'+key))access[key]='read';
 }
 const deliveryOnly=form.dataset.deliveryOnly==='true';
 const input={username:inputs.get('username'),displayName:inputs.get('displayName')||'',password:inputs.get('password'),
  orderScope:deliveryOnly?'own':inputs.get('orderScope'),dispatchScope:deliveryOnly?'assigned':inputs.get('dispatchScope'),
  assignedDriverId:deliveryOnly?'@account':inputs.get('assignedDriverId'),
  access:deliveryOnly?{dispatch:'write'}:access,disabled:inputs.has('disabled')};
 const editing=form.dataset.version!=='';
 if(editing)input.version=Number(form.dataset.version);
 try{
   const saved=await request(editing?'PATCH':'POST',input);
   catalog={...catalog,accounts:[...catalog.accounts.filter(account=>account.username!==saved.username),saved]};
   const showAccess=deliveryOnly&&form.dataset.generated==='true';
   const initialPassword=showAccess?form.elements.password.value:'';
   form.elements.password.value='';
   if(!showAccess)byId('detail').close();
   render(false);
   if(showAccess)showNewDeliveryAccess(saved.username,initialPassword);
   else say(editing?'员工权限已更新。':deliveryOnly?'配送账号已开通，可直接派单。':'员工子账号已开通。');
   await shared.refresh().catch(()=>{});
 }catch(error){errorBox.textContent=error.message;errorBox.hidden=false;}
 finally{submit.disabled=false;}
});
byId('detail').addEventListener('close',()=>{
 const password=byId('new-delivery-secret');
 if(password){password.value='';password.remove();}
});
window.HJZAccounts={section};
if(current==='settings')render(false);
})();
