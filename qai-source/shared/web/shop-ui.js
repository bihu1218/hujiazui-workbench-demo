'use strict';

const get=id=>document.getElementById(id);
const form=get('checkout-form');
const send=get('submit-order');
const cart=get('cart');
const skuRows=new Map();
const quantities=new Map();
const money=fen=>'¥'+(fen/100).toFixed(2);
let requestId=randomId();
let busy=false;

function randomId(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
}
function make(tag,value,className){
  const node=document.createElement(tag);
  if(value)node.textContent=value;
  if(className)node.className=className;
  return node;
}
function message(target,value,error=false){
  target.textContent=value;
  target.hidden=false;
  target.classList.toggle('error',error);
}
async function fetchJson(url,data){
  const request=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:undefined);
  const body=await request.json();
  if(!request.ok)throw new Error(body.error||'系统暂未响应。');
  return body;
}
function syncCart(){
  const items=[...quantities].filter(([,qty])=>qty>0);
  const count=items.reduce((a,[,qty])=>a+qty,0);
  const subtotal=items.reduce((a,[id,qty])=>a+skuRows.get(id).priceFen*qty,0);
  const mode=form.elements.namedItem('mode');
  for(const option of mode.options)option.disabled=items.some(([id])=>!skuRows.get(id).modes.includes(option.value));
  if(mode.selectedOptions[0]?.disabled)mode.value=[...mode.options].find(option=>!option.disabled)?.value??'';
  cart.textContent=count?count+' 件 · 商品小计 '+money(subtotal)+' · 运费待店家确认':'请先选商品。';
  send.disabled=!count||busy;
}
function draw(products){
  const shelf=get('catalog');
  for(const p of products){
    const card=make('article',null,'product');
    card.id='product-'+p.id;
    const image=make('img');
    image.src='/shop-image/'+p.id+'.webp';
    image.alt=p.name+'商品图';
    image.loading='lazy';
    card.append(image,make('p',p.category,'eyebrow'),make('h3',p.name),make('p',p.modes.map(m=>m==='local'?'同城配送':'快递').join(' · '),'muted'));
    for(const s of p.skus){
      skuRows.set(s.id,{...s,modes:p.modes});
      const label=make('label',s.label+' · '+money(s.priceFen),'sku');
      const input=make('input');
      input.type='number'; input.inputMode='numeric';input.min='0';input.max='20';input.step='1';input.value='0';
      input.addEventListener('input',()=>{
        const n=Number(input.value);
        quantities.set(s.id,Number.isSafeInteger(n)&&n>=0&&n<=20?n:0);
        syncCart();
      });
      label.append(input);card.append(label);
    }
    shelf.append(card);
  }
  if(!products.length)shelf.textContent='暂时没有开放订货的商品。';
  const item=new URLSearchParams(location.search).get('product');
  if(item)get('product-'+item)?.scrollIntoView();
}
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy)return;
  const lines=[...quantities].filter(([,qty])=>qty>0).map(([sku,qty])=>({sku,qty,quotedFen:skuRows.get(sku).priceFen}));
  if(!lines.length)return;
  const values=Object.fromEntries(new FormData(form));
  busy=true;syncCart();
  try{
    const result=await fetchJson('/api/shop/order',{...values,consent:form.elements.namedItem('consent').checked,lines,requestId});
    get('status-form').elements.namedItem('orderNo').value=result.orderNo;
    form.reset();
    for(const input of get('catalog').querySelectorAll('input[type=number]'))input.value='0';
    quantities.clear();
    requestId=randomId();
    message(get('order-receipt'),'订单已收到。订单号 '+result.orderNo+'，店家确认后安排配送和付款。');
  }catch(error){message(get('order-receipt'),error.message,true);}
  finally{busy=false;syncCart();}
});
get('status-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const id=event.currentTarget.elements.namedItem('orderNo').value.trim().toUpperCase();
  try{
    const result=await fetchJson('/api/shop/order-status?id='+encodeURIComponent(id));
    message(get('lookup'),result.orderNo+' · '+result.status);
  }catch(error){message(get('lookup'),error.message,true);}
});
fetchJson('/api/shop/catalog').then(data=>{draw(data.products);syncCart();}).catch(error=>message(get('order-receipt'),error.message,true));
syncCart();

