import {filingIndex,statuses} from '../filings.mjs';
import {parseAmount,quota} from './model.mjs';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('en-CA',{maximumFractionDigits:2});
const money=cents=>'$'+fmt.format(cents/100);
const amount=$('amount'),type=$('type'),context=$('context');
const buttons=[...document.querySelectorAll('[data-value]')];
let ticket=0;
function clearSource(){
 ticket++;
 if(location.hash)history.replaceState(null,'',location.pathname+location.search);
 context.textContent='Illustrative amount. Choose a filing below to use a reported average.';
 mark();
}
function mark(){
 for(const a of document.querySelectorAll('.choices a'))a.setAttribute('aria-current',String(a.hash===location.hash));
}
function render(){
 const cents=parseAmount(amount.value), q=quota(cents,type.value);
 for(const b of buttons)b.setAttribute('aria-pressed',String(cents===Number(b.dataset.value)*100));
 $('error').hidden=!!q;
 $('result').hidden=!q;
 amount.setAttribute('aria-invalid',String(!q));
 if(!q){
  $('error').textContent='Enter an amount from zero to under one trillion dollars, with at most two decimal places.';
  return;
 }
 $('total').textContent=money(q.total);
 $('low').style.width=(q.total?100*q.low/q.total:0)+'%';
 $('high').style.width=(q.total?100*q.high/q.total:0)+'%';
 $('first').textContent=money(q.first)+' × 3.5% = '+money(q.low);
 $('upper').textContent=money(q.upper)+' × 5% = '+money(q.high);
 const foundation=type.value==='foundation';
 const other=foundation?'charitable organization':'foundation';
 const alt=quota(cents,foundation?'organization':'foundation');
 const test=cents>q.threshold?'exceeds':'does not exceed';
 $('comparison').textContent=money(cents)+' '+test+' the '+money(q.threshold)+' threshold. With the same average, a '+other+' would have a base quota of '+money(alt.total)+'.';
}
for(const b of buttons)b.onclick=()=>{
 clearSource();
 amount.value=fmt.format(Number(b.dataset.value));
 render();
};
for(const input of [amount,type])input.oninput=()=>{clearSource();render()};
async function json(path){
 const response=await fetch('../'+path);
 if(!response.ok)throw Error('Filing unavailable');
 return response.json();
}
function link(url,text){
 const a=document.createElement('a');
 a.href=url;a.textContent=text;return a;
}
async function load(){
 const id=++ticket;
 mark();
 const params=new URLSearchParams(location.hash.slice(1));
 const bn=params.get('charity'),period=params.get('period');
 if(!bn){
  amount.value='10,000,000';type.value='foundation';
  context.textContent='Illustrative amount. Choose a filing below to use a reported average.';
  render();return;
 }
 $('result').hidden=$('error').hidden=true;
 context.textContent='Opening the filing…';
 try{
  if(!/^\d{9}RR\d{4}$/.test(bn)||!period)throw Error('Invalid reference');
  const manifest=await json('manifest.json');
  const data=await json('data/'+(Number(bn.slice(0,9))%manifest.buckets)+'.json');
  if(id!==ticket)return;
  const rows=data[bn],row=rows[filingIndex(rows,period)];
  const [cents,designation]=row[9];
  if(!quota(cents,'foundation')||!statuses[designation])throw Error('Missing basis');
  amount.value=fmt.format(cents/100);
  type.value=designation==='C'?'organization':'foundation';
  const example=[...document.querySelectorAll('.choices a')].find(a=>a.hash===location.hash);
  const label=example?example.textContent+' · '+bn:bn;
  context.replaceChildren(link('../'+location.hash,label),' · '+statuses[designation]+' · Period ending '+row[0]+
   '. Line 5900 reports '+money(cents)+'. This is an unadjusted example. ',
   link(manifest.sources[row[1]],'CRA '+row[1]+' package'),' · Index built '+manifest.built+'.');
  render();
  if(example&&document.activeElement===example){
   $('heading').focus({preventScroll:true});
   $('calculator').scrollIntoView({block:'start'});
  }
 }catch{
  if(id!==ticket)return;
  amount.value='';
  $('result').hidden=true;
  context.textContent='No usable property average was available for that filing. Choose an example or enter a value.';
 }
}
$('jump').onclick=()=>$('examples').focus();
window.addEventListener('hashchange',load);
$('calculator').hidden=false;
load();
