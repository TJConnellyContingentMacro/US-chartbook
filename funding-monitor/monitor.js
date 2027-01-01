'use strict';
const vals = {};
const colors = ['#047271','#693da0','#a1481c'];
const pairs = [['SOFR','IORB','SOFR − IORB'], ['EFFR','IORB','EFFR − IORB'], ['TGCRRATE','IORB','TGCR − IORB'], ['SOFR','EFFR','SOFR − EFFR']];
let data;
let generation;
let repoResults;
const repoSource='https://www.newyorkfed.org/markets/desk-operations/repo';
const repoSlots={'08:15':'am','13:30':'pm'};
const finiteAward=(x)=>Number.isFinite(x)&&x>=0;
function etDate(now=new Date()){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
function usd(v){
  if(!finiteAward(v)) return 'Not published';
  return v===0?'$0':v<1e9?'$'+Number((v/1e6).toFixed(3))+'M':'$'+(v/1e9).toFixed(3)+'B';
}
function parseRepo(raw,today){
  if(!Array.isArray(raw?.repo?.operations))throw new Error('Invalid repo results');
  const byId=new Map();
  for(const o of raw.repo.operations){
    if(!o||o.auctionStatus!=='Results'||o.operationType!=='Repo'||o.term!=='Overnight'||
      o.operationMethod!=='Full Allotment'||o.settlementType!=='Same Day'||
      !/^\d{4}-\d{2}-\d{2}$/.test(o.operationDate)||o.operationDate>today||
      typeof o.operationId!=='string'||!repoSlots[o.releaseTime]||
      /exercise|test|contingenc/i.test(o.note||'')||!finiteAward(o.totalAmtAccepted))continue;
    const old=byId.get(o.operationId);
    if(!old||(o.lastUpdated||'')>=(old.lastUpdated||''))byId.set(o.operationId,o);
  }
  const days=new Map();
  for(const o of byId.values()){
    const slot=repoSlots[o.releaseTime];
    const rec=days.get(o.operationDate)||{};
    // If multiple distinct result IDs claim one regular slot, do not double-count.
    if(rec[slot]!==undefined){rec[slot]=null;days.set(o.operationDate,rec);continue;}
    const mbs=Array.isArray(o.details)?o.details.filter(x=>x?.securityType==='Mortgage-Backed'):[];
    const v=mbs?.length===1&&finiteAward(mbs[0].amtAccepted)&&mbs[0].amtAccepted<=o.totalAmtAccepted?mbs[0].amtAccepted:null;
    rec[slot]={total:o.totalAmtAccepted,mbs:v};
    days.set(o.operationDate,rec);
  }
  return days;
}
function showRepo(days,today,retained=false){
  const weekday=new Date(today+'T00:00:00Z').getUTCDay();
  const dates=[...days.keys()].filter(d=>d<=today&&Object.values(days.get(d)).some(Boolean)).sort();
  const latest=dates.at(-1);
  const day=(weekday===0||weekday===6)?latest:today;
  const r=days.get(day)||{};
  const blocks=[r.am,r.pm].filter(Boolean);
  const complete=blocks.length===2;
  const dateNote=dateFmt(day);
  const slotCard=(label,b)=>card(label,usd(b?.total),dateNote+(b?' · MBS category: '+(b.mbs===null?'not reported':usd(b.mbs)):' · No verified regular-slot result'),repoSource);
  let desc=complete?'Both scheduled results published':blocks.length?'Partial · '+blocks.length+' of 2 scheduled results published':'No same-day regular-slot result published';
  if(latest && latest!==day) {
    const prior=Object.values(days.get(latest)).filter(Boolean);
    desc+=' · Last verified '+dateFmt(latest)+': '+usd(prior.reduce((sum,b)=>sum+b.total,0))+(prior.length===2?'':' (partial)');
  }
  byId('repo-timing').textContent=(retained?'Direct refresh unavailable; last results retained. ':'')+desc+'.';
  set('repo-live',[slotCard('AM award',r.am),slotCard('PM award',r.pm),
    card('Published total',usd(blocks.length?blocks.reduce((sum,b)=>sum+b.total,0):null),
      dateNote+' · '+(complete?'AM + PM':blocks.length?'Partial day':'Awaiting confirmed results'),repoSource)]);
}
async function updateRepo(){
  const today=etDate();
  try{
    const r=await fetch('https://markets.newyorkfed.org/api/rp/repo/all/results/last/4.json',{cache:'no-store',signal:AbortSignal.timeout(5500)});
    if(!r.ok)throw new Error('NY Fed repo unavailable');
    const raw=await r.json();
    const days=parseRepo(raw,today);
    if(!days.size)throw new Error('No qualifying NY Fed results');
    repoResults=days;
    showRepo(repoResults,today);
    window.FundingHistory?.ingestRepo(raw);
  }catch(err){
    if(repoResults)showRepo(repoResults,today,true);
    else byId('repo-timing').textContent='Direct operation feed unavailable. See the daily published series below.';
  }
}
let inFlight=false;
const livePaths={SOFR:'secured/sofr', EFFR:'unsecured/effr', TGCRRATE:'secured/tgcr'};
const marketInfo={SOFR:['SOFR','sofr'],EFFR:['EFFR','effr'],TGCRRATE:['TGCR','tgcr']};
const snapshotUnits={
  SOFR:'%',EFFR:'%',TGCRRATE:'%',IORB:'%',RPONTTLD:'$bn',RPONMBSD:'$bn',RRPONTSYD:'$bn',
  WRESBAL:'$tn',WTREGEN:'$tn',TLAACBW027SBOG:'$tn',GDP:'$tn SAAR'
};
function canonicalDay(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const time=Date.parse(date+'T00:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===date;
}
function validateSnapshot(raw,now=new Date()){
  const ts=raw?.generated_at;
  if(typeof ts!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(ts)||
    !canonicalDay(ts.slice(0,10))||!Number.isFinite(Date.parse(ts))||Date.parse(ts)>now.getTime()+300000)throw new Error('Invalid snapshot timestamp');
  const safe={generated_at:ts,series:{}};
  const today=etDate(now);
  const src=raw.series;
  if(!src||typeof src!=='object'||Array.isArray(src)||Object.keys(src).length!==Object.keys(snapshotUnits).length)throw new Error('Invalid snapshot series');
  for(const [id,unit] of Object.entries(snapshotUnits)){
    const s=Object.hasOwn(src,id)?src[id]:null;
    if(!s||typeof s.name!=='string'||!s.name.trim()||typeof s.cadence!=='string'||!s.cadence.trim()||
      s.unit!==unit||s.source!=='https://fred.stlouisfed.org/series/'+id||
      !['ok','retained','unavailable'].includes(s.status)||!Array.isArray(s.observations)||s.observations.length>401||
      (s.status==='unavailable')!==(s.observations.length===0))throw new Error('Invalid snapshot series '+id);
    let previous='';
    for(const row of s.observations){
      if(!Array.isArray(row)||row.length!==2)throw new Error('Invalid observation row '+id);
      const [date,v]=row;
      if(!canonicalDay(date)||date<=previous||date>today||!Number.isFinite(v)||(unit!=='%'&&v<0))throw new Error('Invalid observation '+id);
      previous=date;
    }
    // Promote only the published schema, not transient UI markers supplied by the payload.
    safe.series[id]={name:s.name,unit:s.unit,cadence:s.cadence,source:s.source,status:s.status,observations:s.observations};
  }
  return safe;
}
const byId = (id) => document.getElementById(id);
const dateFmt = (d) => d ? new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')) : 'Unavailable';
function el(tag, text, className) {
  const node = document.createElement(tag);
  if(text !== undefined) node.textContent=text;
  if(className) node.className=className;
  return node;
}
function set(id, nodes) { byId(id).replaceChildren(...nodes); }
function amount(v, unit) {
  if(v===undefined || v===null || !Number.isFinite(v)) return '—';
  if(unit==='%') return v.toFixed(2)+'%';
  if(unit==='bp') return (v>0?'+':'')+v.toFixed(0)+' bp';
  if(unit==='$bn') return v>0 && v<.01 ? '$'+(v*1000).toFixed(0)+'M' : '$'+v.toFixed(3)+'B';
  return '$'+v.toFixed(3)+'T';
}
function card(name, value, meta, source, status) {
  const a = el('article',undefined,'card');
  const h=el('h3',name);
  if(source){const link=el('a',name);link.href=source;h.replaceChildren(link);}
  a.append(h,el('p',value,'value'),el('p',meta,'meta'));
  if(status) a.append(el('p',status,'meta status'));
  return a;
}
function obs(id){return data.series[id]?.observations || [];}
function last(id){return obs(id).at(-1)||[];}
function series(id){
  const s=data.series[id];
  const [d,v]=last(id);
  if(!s) return card(id,'—','No observations available');
  return card(s.name,amount(v,s.unit),dateFmt(d)+' · '+s.cadence+(s.liveDate===d?(s.liveStale?' · recent NY Fed print':' · NY Fed direct'):''),s.source,s.status==='retained'?'Source refresh failed; last available shown':s.status==='unavailable'?'Source unavailable':null);
}
function spreadRows([left,right]) {
  const rhs=vals[right];
  return obs(left).filter(([d])=>rhs?.has(d)).map(([d,v])=>[d,Math.round((v-rhs.get(d))*100)]);
}
function draw() {
  const latest = pairs.slice(0,3).map(p=>spreadRows(p)).flat().map(([d])=>d).sort().at(-1);
  if(!latest){set('chart',[el('p','No matched observations available.')]);set('history',[]);return;}
  const range=Number(byId('window').value);
  const end=Date.parse(latest);
  const start=end-(range-1)*86400000;
  const lines=pairs.slice(0,3).map(p=>spreadRows(p).filter(([d])=>Date.parse(d)>=start));
  const numbers=lines.flatMap(l=>l.map(([,v])=>v));
  let low=Math.min(0,...numbers), high=Math.max(0,...numbers);
  if(low===high){low--;high++;}
  const [w,h]=[720,210], [l,r,t,b]=[45,12,10,32];
  const x=d=>l+(Date.parse(d)-start)/(end-start)*(w-l-r);
  const y=v=>t+(high-v)/(high-low)*(h-t-b);
  const svgNS='http://www.w3.org/2000/svg';
  function svg(tag, attrs, txt) {
    const e=document.createElementNS(svgNS,tag);
    Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));
    if(txt!==undefined)e.textContent=txt;
    return e;
  }
  const s=svg('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':'Spread history in basis points. Values and dates are also in the data table.'});
  [...new Set([low,0,high])].forEach(v=>{
    s.append(svg('line',{x1:l,x2:w-r,y1:y(v),y2:y(v),stroke:'#cfdce0'}),svg('text',{x:l-5,y:y(v)+4,'text-anchor':'end',fill:'#516672','font-size':12},v+' bp'));
  });
  lines.forEach((line,i)=>{
    if(!line.length)return;
    const d=line.map(([date,num])=>[x(date),y(num)].join(',')).join(' ');
    s.append(svg('polyline',{points:d,fill:'none',stroke:colors[i],'stroke-width':2.5,'stroke-linecap':'round','stroke-linejoin':'round'}));
    // Mark the most recent observation, so single observations render visibly.
    const [date,num]=line.at(-1);
    s.append(svg('circle',{cx:x(date),cy:y(num),r:4,fill:colors[i]}));
  });
  [start,end].forEach((d,i)=>s.append(svg('text',{x:i?w-r:l,y:h-6,'text-anchor':i?'end':'start',fill:'#516672','font-size':13},dateFmt(new Date(d).toISOString().slice(0,10)))));
  set('chart',[s]);
  const table=el('table');
  const head=el('thead');const hrow=el('tr');
  ['Date',...pairs.slice(0,3).map(p=>p[2])].forEach(label=>hrow.append(el('th',label)));head.append(hrow);table.append(head);
  const tbody=el('tbody');
  const maps=lines.map(l=>new Map(l));
  [...new Set(lines.flat().map(([d])=>d))].sort().reverse().forEach(d=>{
    const row=el('tr');row.append(el('td',dateFmt(d)));maps.forEach(m=>row.append(el('td',amount(m.get(d),'bp'))));tbody.append(row);
  });
  table.append(tbody);set('history',[table]);
}
function financingPanel(){
 const eff=new Map(spreadRows(pairs[1]));
 const rows=spreadRows(pairs[0]).filter(([d])=>eff.has(d)).map(([d,s])=>[d,s,eff.get(d)]);
 const date=rows.at(-1)?.[0], week=last('WRESBAL')[0];
 const age=d=>(Date.parse(etDate())-Date.parse(d))/86400000;
 const fresh=date && age(date)<=4 && ['SOFR','EFFR','IORB'].every(k=>data.series[k]?.status==='ok' && (k==='IORB'||last(k)[0]===date));
 const base=rows.slice(-23,-3), recent=rows.slice(-3);
 const median=i=>{const a=base.map(r=>r[i]).sort((a,b)=>a-b);return (a[9]+a[10])/2};
 const shift=(i,n)=>[1,-1].find(sign=>recent.every(r=>sign*(r[i]-median(i))>=n))||0;
 const valid=fresh && base.length===20 && age(base[0][0])<=42 && age(recent[0][0])-age(date)<=6;
 const s=valid&&shift(1,5), e=valid&&shift(2,2);
 let title=!valid?'Insufficient or delayed rate data':s*e<0?'Secured and unsecured rates diverging':s||e?(s&&e?'Both spreads':s?'SOFR spread':'EFFR spread')+((s||e)>0?' widening':' narrowing'):'No persistent spread shift';
 let box=byId('financing');
 if(!box){box=el('div',undefined,'chart-card');box.id='financing';byId('spreads').after(box)}
 box.replaceChildren(el('p','MORTGAGE REIT FINANCING','eyebrow'),el('h3',title));
 const bp=v=>(v>0?'+':'')+v;
 if(rows.length){
 const t=el('table');t.style.width='100%';
 const row=(cells,tag='td')=>{const tr=el('tr');cells.forEach(c=>tr.append(el(tag,c)));t.append(tr)};
 row(['Date','SOFR − IORB','EFFR − IORB'],'th');
 rows.slice(-5).reverse().forEach(([d,a,b])=>row([d,bp(a),bp(b)]));
 if(base.length===20)row(['Prior 20 median',bp(median(1)),bp(median(2))]);
 box.append(t)}
 box.append(el('p','Basis points. Review when all three latest matched sessions move at least 5 bp in SOFR or 2 bp in EFFR in one direction versus the preceding 20-session median. Check calendar effects before acting.','note'));
 if(week){
 const change=n=>{const prior=vals.WRESBAL.get(new Date(Date.parse(week)-n*86400000).toISOString().slice(0,10));return prior==null?'unavailable':bp(+((last('WRESBAL')[1]-prior)*1000).toFixed(1))+' bn'};
 box.append(el('p','Weekly average reserves · '+week+' · $'+last('WRESBAL')[1].toFixed(3)+' tn · 1 week '+change(7)+' · 4 weeks '+change(28)+(age(week)>10||data.series.WRESBAL.status!=='ok'?' · Delayed input':'')))}
 else box.append(el('p','Reserve data unavailable.'));
 box.append(el('p',!valid?'Check dates before assessing financing.':s*e<0?'Check dealer quotes before attributing divergence to scarcity.':s>0?'Compare Agency repo rollover quotes and term premiums. SOFR hedges leave dealer basis risk. '+(e>0?'Review liquidity buffers as unsecured pressure confirms the move.':'Check settlement effects first.'):e>0?'Watch for spillover to repo and review dealer capacity.':s<0||e<0?'Confirm easing in Agency repo quotes before assuming lower funding costs.':'Compare Agency repo quotes with SOFR. Stable spreads alone do not establish reserve adequacy.'));
 const links=el('p','Assess ample reserves against Fed guidance and pricing. ');
 for(const [label,url] of Object.entries({'FOMC statements and minutes':'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm','H.4.1':'https://www.federalreserve.gov/releases/h41/current/','SOFR':'https://www.newyorkfed.org/markets/reference-rates/sofr','EFFR':'https://www.newyorkfed.org/markets/reference-rates/effr','IORB':'https://www.federalreserve.gov/monetarypolicy/reserve-balances.htm','Commentary':'#research-log'})){const a=el('a',label);a.href=url;links.append(' · ',a)}
 box.append(links);
}
function render() {
  Object.entries(data.series).forEach(([k,s])=>{vals[k]=new Map(s.observations);});
  set('rates',['SOFR','EFFR','IORB','TGCRRATE'].map(series));
  set('spreads',pairs.map(p=>{
    const [d,v]=spreadRows(p).at(-1)||[];
    const partial=p.slice(0,2).some(id=>data.series[id]?.status!=='ok'|| (id!=='IORB' && last(id)[0]!==d));
    return card(p[2],amount(v,'bp'),dateFmt(d),null,partial?'Latest common date; inputs differ or are delayed':null);
  }));
  financingPanel();
  set('operations',['RPONTTLD','RPONMBSD','RRPONTSYD'].map(series));
  const [matched,res]=obs('WRESBAL').filter(([d])=>vals.TLAACBW027SBOG?.get(d)>0).at(-1)||[];
  const liq=['WRESBAL','WTREGEN','TLAACBW027SBOG'].map(series);
  const assets=vals.TLAACBW027SBOG?.get(matched);
  liq.push(card('Reserves / bank assets',amount(assets?100*res/assets:null,'%'),dateFmt(matched)+' · latest common week',null,matched&&last('WRESBAL')[0]!==matched?'A newer reserve print has no matched bank-assets print yet':null));
  const [rDate,r]=last('WRESBAL'),[gDate,g]=last('GDP');
  liq.push(card('Reserves / nominal GDP',amount(g>0&&Number.isFinite(r)?100*r/g:null,'%'),rDate&&gDate?dateFmt(rDate)+' reserves · '+dateFmt(gDate)+' quarter start':'Inputs unavailable'));
  set('liquidity',liq);
  draw();
  window.FundingHistory?.renderSnapshot(data);
}
async function updateDirect() {
  if(!data)data={series:{}};
  const date=etDate();
  const replies=await Promise.allSettled(Object.entries(livePaths).map(async ([id,path])=>{
    const link='https://markets.newyorkfed.org/api/rates/'+path+'/last/5.json';
    const res=await fetch(link,{cache:'no-store',signal:AbortSignal.timeout(5500)});
    if(!res.ok) throw new Error('NY Fed unavailable');
    const raw=await res.json();
    if(!Array.isArray(raw.refRates)) throw new Error('unexpected NY Fed response');
    return [id,raw.refRates.filter(o=>canonicalDay(o?.effectiveDate) && o.effectiveDate<=date && Number.isFinite(o.percentRate))];
  }));
  let renderNeeded=false;
  for(const reply of replies){
    if(reply.status!=='fulfilled') continue;
    const [id,rates]=reply.value;
    if(!rates.length)continue;
    const [name,slug]=marketInfo[id];
    const s=data.series[id]??=( {name,unit:'%',cadence:'Business daily, next morning',status:'unavailable',source:'https://www.newyorkfed.org/markets/reference-rates/'+slug,observations:[]} );
    const current=new Map(s.observations);
    const newest=rates.map(o=>o.effectiveDate).sort().at(-1);
    if(newest<(s.observations.at(-1)?.[0]||''))continue;
    for(const o of rates)current.set(o.effectiveDate,o.percentRate);
    s.observations=[...current].sort((a,b)=>a[0].localeCompare(b[0]));
    // Direct source covers recent rates only; not the other dashboard series.
    s.liveDate=newest;
    s.liveStale=false;
    s.status='ok';
    renderNeeded=true;
  }
  if(renderNeeded)render();
}
async function refresh() {
  if(inFlight)return;
  inFlight=true;
  const directRepo=updateRepo();
  const node=byId('refresh');
  try {
    const result=await fetch(new URL('funding-data.json',location.href),{cache:'no-store',signal:AbortSignal.timeout(5500)});
    if(!result.ok) throw new Error('snapshot unavailable');
    const next=validateSnapshot(await result.json());
    if(!generation || Date.parse(next.generated_at)>Date.parse(generation)){
      if(data)for(const id of Object.keys(livePaths)){
        const previous=data.series[id];
        const incoming=next.series[id];
        if(!previous?.liveDate||!incoming)continue;
        const incomingLatest=incoming.observations.at(-1)?.[0]||'';
        if(previous.liveDate<=incomingLatest)continue;
        incoming.observations.push(...previous.observations.filter(([d])=>d>incomingLatest));
        incoming.liveDate=previous.liveDate;
        incoming.liveStale=true;
      }
      data=next;generation=next.generated_at;render();
    }
    await updateDirect();
    const stamp=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}).format(new Date(data.generated_at));
    const partial=Object.values(data.series).some(s=>s.status!=='ok');
    const old=(Date.now()-Date.parse(data.generated_at))>96*3600000;
    node.textContent='Snapshot published '+stamp+' ET. '+(partial?'Partial refresh; see each series status. ':old?'Snapshot more than four days old; check source releases. ':'')+'Observation dates are shown below.';
    node.classList.toggle('error',old||partial);
  } catch (err) {
    await updateDirect();
    const directCount=Object.keys(livePaths).filter(id=>data?.series[id]?.liveDate).length;
    node.textContent=generation?'Could not refresh the hosted snapshot. Last loaded data and any direct NY Fed rates remain below.':directCount?'Hosted snapshot unavailable. Showing recent published NY Fed rates only; IORB and other snapshot-dependent series are unavailable.':'The hosted snapshot and direct rate feed could not be loaded. Source links and the reference guide remain available.';
    node.classList.add('error');
  } finally {await directRepo;inFlight=false;}
}
byId('window').addEventListener('change',()=>{if(data)draw();});
refresh();
setInterval(refresh,5*60*1000);

