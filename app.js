'use strict';

const byId = id => document.getElementById(id);
const integer = new Intl.NumberFormat('zh-CN');
const currency = new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'});
const num = value => integer.format(value);
const money = value => currency.format(value/100);
const labels = {
  home:'工作台',monitor:'鸡场监控',finance:'财务管理',clients:'客户管理',
  daily:'养殖日报',stock:'采购库存',orders:'订单交付',production:'鸡群批次',
  patrol:'巡查记录',contracts:'合作协议',trace:'产品追溯',library:'知识库',
  settings:'账号与数据',status:'功能与接口'
};
const bottom = [['home','首页'],['monitor','监控'],['finance','财务'],['clients','客户'],['status','全部']];
let current = 'home';
let toastTimer;
const pill = (text,type='ready') => '<span class="status '+type+'">'+text+'</span>';
const anchor = (route,label,primary=false) => '<a class="btn'+(primary?' primary':'')+'" href="#'+route+'">'+label+'</a>';
const heading = (title,subtitle='') => '<div class="title"><div><h1>'+title+'</h1>'+(subtitle?'<p>'+subtitle+'</p>':'')+'</div></div>';
const panel = (title,body) => '<section class="panel"><h2>'+title+'</h2>'+body+'</section>';
const fields = rows => '<dl class="fields">'+rows.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
const metrics = rows => '<div class="metrics">'+rows.map(([label,value])=>'<div class="metric"><span>'+label+'</span><b>'+value+'</b></div>').join('')+'</div>';
const actions = (...controls) => '<div class="actions">'+controls.join('')+'</div>';
const empty = message => '<div class="empty">'+message+'</div>';
const row = (title,subtitle,control='') => '<div class="list-row"><div><strong>'+title+'</strong><small>'+subtitle+'</small></div>'+control+'</div>';

const pages={
  contracts(){
    return heading('合作协议','测试三方协议 XY-01')+
      panel('利润分配口径',fields([['公司','30%'],['养殖合作方','50%'],['村集体','20%'],['生效范围','本测试订单']])+
      '<p class="muted">实际分账审核合同版本、成本和期间，由三方确认。</p>'+actions(anchor('finance','查看本单分账',true)));
  }
};
function say(message){
  const node=byId('message');
  node.textContent=message;
  node.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>node.hidden=true,4400);
}
function modal(title,body){
  byId('detail-body').innerHTML='<h2 id="detail-title">'+title+'</h2>'+body;
  const dialog=byId('detail');
  if(!dialog.open)dialog.showModal();
}
function navLink(route,label){
  return '<a href="#'+route+'"'+(current===route?' aria-current="page"':'')+'>'+label+'</a>';
}
function render(scroll=true){
  const hash=location.hash.slice(1);
  current=Object.hasOwn(pages,hash)?hash:'home';
  document.title=labels[current]+'｜胡家嘴经营工作台';
  byId('main').innerHTML=pages[current]();
  byId('side').innerHTML='<p class="nav-label">业务菜单</p><nav aria-label="业务菜单">'+Object.entries(labels).map(([route,label])=>navLink(route,label)).join('')+'</nav>';
  byId('mobile').innerHTML=bottom.map(([route,label])=>navLink(route,label)).join('');
  if(scroll)window.scrollTo(0,0);
}
window.addEventListener('hashchange',()=>{if(byId('detail').open)byId('detail').close();render();});
