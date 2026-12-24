const el=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
function shift(period,n,freq){
 const at=new Date(period.slice(0,7)+(freq==='weekly'?period.slice(7):'-01')+'T00:00:00Z');
 if(freq==='weekly')at.setUTCDate(at.getUTCDate()+7*n);
 else at.setUTCMonth(at.getUTCMonth()+n*(freq==='quarterly'?3:1));
 return at.toISOString().slice(0,freq==='weekly'?10:7);
}
const displayPeriod=(p,f)=>f==='quarterly'?p.slice(0,4)+' Q'+Math.ceil(Number(p.slice(5,7))/3):p;
function chart(canvas,points,labels,bars,meta){
 const w=canvas.clientWidth,h=220,d=window.devicePixelRatio||1;canvas.width=w*d;canvas.height=h*d;
 const c=canvas.getContext('2d');c.scale(d,d);c.font='12px Arial';c.fillStyle='#334959';
 const vals=points.filter(Number.isFinite);
 let lo=vals.length?Math.min(...vals):0,hi=vals.length?Math.max(...vals):1;if(bars){lo=Math.min(0,lo);hi=Math.max(0,hi)}if(lo===hi){lo-=1;hi+=1}
 const left=Math.max(55,...[lo,hi].map(v=>c.measureText(fmt.format(v)).width+12)),axis=w-left-8;
 window.ChartInspect?.attach(canvas,{labels,lines:[{name:meta.name,unit:meta.unit,values:points}],left,right:8,vintage:meta.vintage});
 if(!vals.length){c.fillText('No observations for this window',8,55);return}
 const x=i=>left+axis*(i+.5)/points.length,y=v=>176-(v-lo)/(hi-lo)*150;
 for(let i=0;i<=4;i++){const v=lo+i*(hi-lo)/4;c.fillStyle='#d5dfe0';c.fillRect(left,y(v),axis,1);c.fillStyle='#344958';c.fillText(fmt.format(v),1,y(v)+4)}
 c.strokeStyle='#09786c';c.lineWidth=2;c.beginPath();let active=false;
 points.forEach((v,i)=>{if(!Number.isFinite(v)){active=false;return}
 if(bars){const bw=axis/points.length*.74;c.fillStyle=v<0?'#995037':'#09786c';c.fillRect(x(i)-bw/2,Math.min(y(v),y(0)),bw,Math.max(1,Math.abs(y(v)-y(0))))}
 else{if(active)c.lineTo(x(i),y(v));else c.moveTo(x(i),y(v));active=true}});c.stroke();
 c.fillStyle='#344958';c.fillText(labels[0],left,205);c.textAlign='right';c.fillText(labels.at(-1),w-3,205);
}
const groups={
 prices:[['cpi','Prices'],['ppi','Prices'],['import-prices','Prices']],
 labor:[['employment','Labor market'],['jolts','Labor market'],['claims','Labor market'],['eci','Labor market']],
 census:[['retail','Spending and income'],['construction','Housing'],['homes','Housing']],
 output:[['production','Output and trade'],['outlays','Spending and income'],['gdp','Output and trade']],
 durables:[['durables','Output and trade']],trade:[['trade','Output and trade']],productivity:[['productivity','Labor market']]
};
const format=v=>Number.isFinite(v)?fmt.format(v):'—';
function change(values,p,f,n,mode){
 const a=values[p];if(!Number.isFinite(a))return null;
 if(mode==='level')return a;
 const b=values[shift(p,-n,f)];if(!Number.isFinite(b))return null;
 if(mode==='difference')return a-b;
 if(!b)return null;
 const periodsPerYear=f==='quarterly'?4:f==='weekly'?52:12;
 return 100*((a/b)**(mode==='annualized'?periodsPerYear/n:1)-1);
}
function bindOfficialGdpGrowth(r,data){
 const q=data.quarters,row=Array.isArray(data.lines)?data.lines.find(item=>item.line===1):null,v=row?.growth;
 if(data.published!==r.released || !Array.isArray(q)||!Array.isArray(v)||q.length!==v.length||q.at(-1)!==r.period||!Number.isFinite(v.at(-1))||q.some((key,i)=>!/^\d{4}-(01|04|07|10)$/.test(key)||(i>0&&key<=q[i-1])))throw Error('GDP published growth vintage or quarter mismatch');
 r.series[0].officialShortGrowth=new Map(q.flatMap((p,i)=>Number.isFinite(v[i])?[[p,v[i]]]:[]));
}
// BLS CPS annual population-control archive (2011–2026 verified):
// https://www.bls.gov/cps/documentation.htm#pop
// Exact release-vintage bridges are not adjustments to these revised series.
const cpsControlBreaks=Array.from({length:16},(_,i)=>(2011+i)+'-01');
function cpsCross(p,prior){return cpsControlBreaks.some(b=>prior<b&&b<=p);}
const cpsHeadlineLabels=new Set(['Unemployment rate (U-3)','Household employment','Labor force participation rate']);
const cpsComparabilityNote='Household survey: changes that cross BLS population-control breaks in January 2011–2026 are not shown. Long charts for household measures show published levels. Level averages may mix population bases. Net changes over several months use calendar endpoints and do not fill missing observations. Earlier breaks are not flagged.';
const cpsMissingNote='BLS did not collect the household survey in October 2025 during the federal shutdown. October levels and November one-month changes are unavailable; September to November is a two-month comparison.';
function metric(s,p,f,long){
 if(!long&&s.officialShortGrowth)return s.officialShortGrowth.get(p)??null;
 const mode=long?s.long:s.short;
 const n=mode==='yoy'?(f==='quarterly'?4:f==='weekly'?52:12):1;
 if(s.cps&&mode!=='level'&&cpsCross(p,shift(p,-n,f)))return null;
 return change(long&&s.annualValues?s.annualValues:s.values,p,f,n,mode);
}
function unit(s,mode){
 if(mode==='level')return s.unit;
 if(mode==='difference')return /^(%|percent)$/i.test(s.unit)?'percentage points':s.unit;
 return '%';
}
// Source-specific display trees, not inferred from weight denominators or labels.
const reportParents={
 retail:{44000:'44X72',72200:'44X72',...Object.fromEntries(['44100','44200','44300','44400','44500','44600','44700','44800','45100','45200','45300','45400'].map(id=>[id,'44000']))},
 construction:{HOUST1F:'HOUST',HOUSTMF:'HOUST',HOUST5F:'HOUSTMF',PERMIT1:'PERMIT',PERMITMF:'PERMIT',PERMIT5:'PERMITMF',COMPU1USA:'COMPUTSA',COMPUTSAMF:'COMPUTSA'},
 eci:{CIS1020000000000I:'ECIALLCIV',CIS1030000000000I:'ECIALLCIV',CIU1020000000000I:'CIU1010000000000I',CIU1030000000000I:'CIU1010000000000I'},
 ppi:{PPIDGS:'PPIFIS',PPIDSS:'PPIFIS',PPIFDG:'PPIFID',PPIFDS:'PPIFID'},
 production:{B50002:'B50030',B54000:'B50030',B52000:'B50002',B51000:'B50002',B51100:'B51000',B51200:'B51000',B51110:'B51100',B51121:'B51100',B51122:'B51100',B51123:'B51100',B51210:'B51200',B51220:'B51200',B51211:'B51210',B51212:'B51210',B51213:'B51210',B51214:'B51210',B52100:'B52000',B52110:'B52100',B52120:'B52100',B52130:'B52100',B52300:'B52000',B54100:'B54000',B54200:'B54000',Z53010:'B53000',B53100:'Z53010',B53200:'Z53010',B53300:'B53000',B53110:'B53100',B53120:'B53100',B53130:'B53100',B53210:'B53200',B53220:'B53200',B53230:'B53200',GMF:'B00004',GMFD:'GMF',GMFN:'GMF',GMFO:'B00004',G2211:'G2211A2',G2212:'G2211A2',...Object.fromEntries(['G321','G327','G331','G332','G333','G334','G335','G3361T3','G3364T9','G337','G339'].map(id=>[id,'GMFD'])),...Object.fromEntries(['G311A2','G313A4','G315A6','G322','G323','G324','G325','G326'].map(id=>[id,'GMFN']))}
};
const shownBreakdowns=new Map();
function comparisonRows(detail,slug,period,query){
 const parents=reportParents[slug], byCode=new Map(detail.map(x=>[x.code,x]));
 const children=new Map();
 for(const item of detail){
   const candidate=parents?.[item.code];
   const p=candidate!=null&&byCode.has(candidate)&&candidate!==item.code?candidate:null;
   if(!children.has(p))children.set(p,[]);
   children.get(p).push(item);
 }
 const matches=x=>(x.label+' '+(x.code||'')+' '+x.basis).toLowerCase().includes(query);
 const branchMatches=x=>matches(x)||(children.get(x.code)||[]).some(branchMatches);
 const retailAlt=new Set(['44Y72','44Z72','44W72','control']);
 const compare=(a,b)=>(Number.isFinite(b.values[period])?b.values[period]:-Infinity)-(Number.isFinite(a.values[period])?a.values[period]:-Infinity)||a.label.localeCompare(b.label);
 const result=[];
 function walk(parent,ancestors,group=''){
   let items=children.get(parent)||[];
   if(slug==='retail')items=[...items].sort(parent===null?(a,b)=>Number(retailAlt.has(a.code))-Number(retailAlt.has(b.code)):compare);
   for(const item of items){
     if(query&&!branchMatches(item)&&!ancestors.some(id=>matches(byCode.get(id))))continue;
     const hasChildren=item.code!=null&&children.has(item.code);
     const category=slug==='retail'?(ancestors.length?group:retailAlt.has(item.code)?'Overlapping measures · not components':'Retail and food services · industries by sales'):group;
     result.push({item,ancestors,hasChildren,group:category});
     if(hasChildren)walk(item.code,[...ancestors,item.code],category);
   }
 }
 walk(null,[]);
 return result;
}
function shortColumn(series,frequency){
 const interval={weekly:'1w',monthly:'1m',quarterly:'1q'}[frequency];
 const modes=new Set(series.map(item=>item.short));
 if(modes.size===1&&modes.has('level'))return ['Published reading'];
 if(modes.has('level'))return [interval+' reading','Change or level as labeled'];
 if(modes.size===1&&modes.has('annualized'))return [interval+' % change','Annualized'];
 if(modes.size===1&&modes.has('percent'))return [interval+' % change'];
 return [interval+' change',modes.has('annualized')?'Growth rates annualized':'Units by series'];
}
function modeLabel(mode,f){
 if(mode==='level')return 'Published level';
 if(mode==='yoy')return 'Year-over-year change';
 if(mode==='annualized')return 'Quarterly annualized growth';
 return ({weekly:'Weekly',monthly:'Monthly',quarterly:'Quarterly'})[f]+' change';
}
function basis(s,long){
 if(s.basis==='Monthly SA · annual NSA')return long?'NSA':'SA';
 return long?(s.annualBasis||s.basis):s.basis;
}
function windowDates(end,count,f,first){
 return Array.from({length:count},(_,i)=>shift(end,i-count+1,f)).filter(t=>t>=first);
}
function refPeriod(s,r,releasePeriod){
 if(r.frequency!=='weekly'||!s.period)return releasePeriod;
 return shift(releasePeriod,Math.round((Date.parse(s.period)-Date.parse(r.period))/604800000),'weekly');
}
function describe(s,p,f){
 const value=metric(s,p,f,false),mode=s.short;
 if(value===null)return s.label+' had no available '+modeLabel(mode,f).toLowerCase()+' for '+displayPeriod(p,f)+'.';
 if(mode==='level')return s.label+' was '+format(value)+' '+s.unit+' in '+displayPeriod(p,f)+'.';
 const measureUnit=unit(s,mode).replace(/^thousands( of)?/,'thousand').replace(/^millions( of)?/,'million');
 const delta=measureUnit==='%'?Math.abs(value).toFixed(1)+'%':format(Math.abs(value))+' '+measureUnit;
 const movement=value===0?'was unchanged':(value>0?'rose ':'fell ')+delta;
 return s.label+' '+movement+(mode==='annualized'?' at an annualized rate':'')+(f==='weekly'?' in the week ending ':' in ')+displayPeriod(p,f)+'.';
}
// Comparisons use explicitly related measures. A component rate is not a contribution.

function summary(r,anchor){
 const f=r.frequency,ss=r.series,get=(i,long=false)=>ss[i]?metric(ss[i],refPeriod(ss[i],r,anchor),f,long):null;
 const dv=i=>ss[i]?change(ss[i].values,refPeriod(ss[i],r,anchor),f,1,'difference'):null;
 let headline=describe(ss[0],refPeriod(ss[0],r,anchor),f);
 function magnitude(x){return (x>0?'+':'')+format(x)}
 function compare(i,j){
   if(!Number.isFinite(get(i))||!Number.isFinite(get(j)))return '';
   return ss[i].label+' changed '+magnitude(get(i))+'% versus '+magnitude(get(j))+'% for '+ss[j].label.toLowerCase()+'.';
 }
 let detail='';
 if(r.slug==='gdp'){
   const valid=ss.slice(1).filter(x=>x.short==='level'&&Number.isFinite(x.values[anchor]));
   const ranked=valid.sort((a,b)=>b.values[anchor]-a.values[anchor]);
   if(ranked.length>1){
    const top=ranked[0],low=ranked.at(-1);
    detail='Among the reported contributions, '+top.label.toLowerCase()+' was largest ('+magnitude(top.values[anchor])+' pp) and '+low.label.toLowerCase()+' was smallest ('+magnitude(low.values[anchor])+' pp).';
   }
 }else if(['retail','construction','durables'].includes(r.slug)){
   const idx=r.slug==='construction'?2:1,total=dv(0),component=dv(idx);
   if(Number.isFinite(total)&&Number.isFinite(component)){
     const residual=total-component;
     if(r.slug==='construction')detail='Compared with the prior month, the seasonally adjusted annualized pace changed by '+magnitude(component)+' thousand units for single-family starts and '+magnitude(residual)+' thousand for all other starts. These are changes in annualized rates, not counts of units started during the month.';
     else {
       const scale=/million/i.test(ss[0].unit)?1000:1;
       const units=scale===1000?'billion dollars':ss[0].unit;
       const sector=r.slug==='retail'?'vehicle and parts dealers':'transportation equipment';
       detail='Excluding '+sector+', the change was '+magnitude(component/scale)+' '+units+'. The implied change for '+sector+' was '+magnitude(residual/scale)+' '+units+'.';
     }
   }
 }else if(r.slug==='employment'){
   const v=dv(1),all=dv(0);
   if(Number.isFinite(v)&&Number.isFinite(all))detail='Private payrolls changed by '+magnitude(v)+' thousand jobs and government payrolls by '+magnitude(all-v)+' thousand.';
   if(ss[5])detail+=' '+describe(ss[5],anchor,f);
 }else if(r.slug==='claims'){
   detail=describe(ss[1],refPeriod(ss[1],r,anchor),f);
   if(ss[2]&&Number.isFinite(ss[2].values[anchor]))detail+=' The four-week initial claims average was '+format(ss[2].values[anchor])+'.';
 }else if(r.slug==='homes'){
   if(Number.isFinite(ss[1]?.values[anchor])&&Number.isFinite(ss[2]?.values[anchor]))detail='Month-end inventory of '+format(ss[1].values[anchor])+' thousand houses represented '+format(ss[2].values[anchor])+' months of sales.';
 }else if(r.slug==='trade'){
   const balance=ss[0].values[anchor],prior=ss[0].values[shift(anchor,-1,f)];
   if(Number.isFinite(balance)&&Number.isFinite(prior)&&balance<0&&prior<0){
     const diff=balance-prior;
     headline='The goods and services deficit '+(diff===0?'was unchanged':(diff>0?'narrowed':'widened')+' by $'+Math.abs(diff).toFixed(1)+' billion')+' to $'+Math.abs(balance).toFixed(1)+' billion in '+anchor+'.';
   }
   const exports=ss.findIndex(x=>x.label==='Goods and services exports'),imports=ss.findIndex(x=>x.label==='Goods and services imports');
   if(exports>=0&&imports>=0&&Number.isFinite(dv(exports))&&Number.isFinite(dv(imports))){
     detail='Exports changed by '+magnitude(dv(exports))+' billion dollars and imports by '+magnitude(dv(imports))+' billion dollars.';
   }
 }else if(r.slug==='productivity'){
   const output=ss.findIndex(x=>x.label==='Real output'),hours=ss.findIndex(x=>x.label==='Hours worked');
   detail=compare(output,hours);
   if(ss[1])detail+=' '+describe(ss[1],anchor,f);
 }else if(r.slug==='jolts'){
   detail=[1,3].filter(i=>ss[i]).map(i=>describe(ss[i],anchor,f)).join(' ');
 }else{
   const pair=({'cpi':[2,3],ppi:[1,2],'import-prices':[1,2],eci:[1,2],production:[1,3],outlays:[1,2]})[r.slug];
   if(pair)detail=compare(...pair);
 }
 return [headline,detail.trim()].filter(Boolean).join(' ');
}
function trend(s,p,f,n){
 if(n===1&&s.officialShortGrowth)return metric(s,p,f,false);
 if(s.short==='difference'&&!isAverageLevel(s,f)){
   if(s.cps&&cpsCross(p,shift(p,-n,f)))return null;
   const delta=change(s.values,p,f,n,'difference');
   return delta===null?null:delta/n;
 }
 if(s.short==='level'||isAverageLevel(s,f)){
   const vs=windowDates(p,n,f,'').map(t=>s.values[t]);
   return vs.every(Number.isFinite)?vs.reduce((a,b)=>a+b,0)/n:null;
 }
 if(s.cps&&cpsCross(p,shift(p,-n,f)))return null;
 return change(s.values,p,f,n,'annualized');
}
function isAverageLevel(s,f){return f==='weekly'||(s.short==='difference'&&/^(%|percent|hours)$/i.test(s.unit))}
function trendUnit(s,f){if(isAverageLevel(s,f)||s.short==='level')return s.unit+' avg.';return s.short==='difference'?unit(s,'difference')+' / period':s.short==='level'?s.unit:'% annualized'}
function noteText(note){return Array.isArray(note)?note.join(' '):typeof note==='string'?note:''}
async function start(){
 const config=document.body.dataset,indexUrl=config.indexUrl||'#index';
 el('indexLink').href=indexUrl;
 const files=config.files?config.files.split(','):Object.keys(groups);
 const loaded=await Promise.allSettled(files.map(async file=>{
   if(!Object.hasOwn(groups,file))throw Error('Unknown data group');
   const response=await fetch(file+'.json',(file==='labor'||file==='prices')?{cache:'no-cache'}:{});if(!response.ok)throw Error(file);
   const data=await response.json();
   if(data.length!==groups[file].length)throw Error('Unexpected report count in '+file);
   return data.map((r,i)=>({...r,slug:groups[file][i][0],category:groups[file][i][1]}));
 }));
 const items=loaded.flatMap(x=>x.status==='fulfilled'?x.value:[]);
 const missing=files.filter((f,i)=>loaded[i].status==='rejected');
 el('loadStatus').hidden=!missing.length;
 if(missing.length)el('loadStatus').textContent='Report data unavailable for '+missing.join(', ')+'.';
 // Keep the legacy shared payload readable by older clients. New clients use
 // the independently reviewed claims snapshot, or show an explicit failure.
 const claimsIndex=items.findIndex(item=>item.slug==='claims');
 if(claimsIndex>=0){
   try{
     const response=await fetch('claims.json',{cache:'no-cache'});
     if(!response.ok)throw Error('Claims fetch failed');
     const claims=await response.json();
     const old=items[claimsIndex];
     if(claims.title!==old.title || claims.released<old.released ||
        !/^[0-9a-f]{64}$/.test(claims.snapshotId) ||
        claims.series.length!==old.series.length ||
        !claims.series.every((row,i)=>row.label===old.series[i].label &&
          Number.isFinite(row.values[row.period])))throw Error('Invalid claims snapshot');
     items[claimsIndex]={...claims,slug:'claims',category:old.category};
   }catch{
     items.splice(claimsIndex,1);
     el('loadStatus').hidden=false;
     el('loadStatus').textContent=(missing.length?el('loadStatus').textContent+' ':'')+'Weekly claims unavailable.';
   }
 }
 const reports=new Map(items.map(r=>[r.slug,r]));
 for(const r of items)el('report').add(new Option(r.title,r.slug));
 for(const category of ['Prices','Labor market','Spending and income','Housing','Output and trade']){
   const matches=items.filter(r=>r.category===category);if(!matches.length)continue;
   const section=document.createElement('section'),heading=document.createElement('h2'),list=document.createElement('ul');
   heading.textContent=category;list.className='reportList';
   for(const r of matches){
     const li=document.createElement('li'),a=document.createElement('a'),date=document.createElement('span');
     a.href='#report='+r.slug;a.textContent=r.title;date.className='dates';date.textContent=r.agency+' · released '+r.released;
     li.append(a,date);list.append(li);
   }
   section.append(heading,list);el('directory').append(section);
 }
 let r;
 const additions=new Map();
 const componentNotes={
   cpi:'BLS CPI-U relative importance, December 2025 (% of all items). SA and NSA versions share a weight. Some historical series have no published match.',
   production:'Federal Reserve G.17 relative importance (% of industrial production) for the selected month. Market and industry breakdowns are separate views and overlap. Expand verified subtotals for selected detail.',
   retail:'Seasonally adjusted sales as a share of total retail and food services sales in the selected month. Expand totals for true components. Exclusion and control groups are separate overlapping measures.',
   construction:'Share of the corresponding starts, permits or completions total. Five-plus units are a subset of multifamily.',
   employment:'Payroll industry shares use total nonfarm payrolls for the selected month. Household and earnings measures have a different universe.',
   outlays:'BEA income, spending, price and saving measures use the units shown for each series.',
   eci:'Expand compensation to see wages and benefits on the same seasonal basis.',
   ppi:'Expand final demand for available goods and services detail. Exclusion measures remain separate.'
 };
 const weightSources={cpi:'https://www.bls.gov/cpi/tables/relative-importance/2025.htm',production:'https://www.federalreserve.gov/releases/g17/20261216/ipdisk/rel_imp.htm'};
 const loading=new Map();
 async function componentData(slug){
   const response=await fetch('components/'+slug+'.bin'+((slug==='cpi'||slug==='production')?'?v='+encodeURIComponent(reports.get(slug).released):''));
   if(!response.ok)throw Error(slug);
   return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
 }
 async function route(){
   const params=new URLSearchParams(location.hash.slice(1));
   const id=params.get('report')||((!location.hash||location.hash==='#')?config.defaultReport:'');
   r=reports.get(id);
   el('indexView').hidden=!!r;el('reportView').hidden=!r;
   el('crumb').textContent=r?' / '+r.title:'';
   document.title=(r?r.title:'Release index')+' · U.S. Economic Chartbook';
   el('basket').hidden=id!=='cpi';
   el('cpiTrends').hidden=true;
   if(!r)return;
   const current=r;
   const hasTables=['employment','gdp'].includes(r.slug);
   let supplementStatus='';
   if(id==='employment')r.series.forEach(s=>{if(cpsHeadlineLabels.has(s.label))s.cps=true;});
   if(id==='gdp')r.series[0].officialShortGrowth=new Map();
   if(hasTables){
     if(!additions.has(id))additions.set(id,Promise.all([import('./release-tables.js?v=chart-hierarchy-20261206'),fetch(id+'-detail.json?v='+encodeURIComponent(r.snapshotId||r.released),{cache:'no-cache'}).then(res=>{if(!res.ok)throw Error('Missing snapshot');return res.json()})]));
     try{
       const [module,data]=await additions.get(id);
       if(current!==r)return;
       if((data.releaseDate||data.published)!==r.released)throw Error('Release mismatch');
       if(id==='employment'&&(data.period!==r.period||data.source!==r.source||(r.snapshotId&&data.snapshotId!==r.snapshotId)))throw Error('Employment snapshot mismatch');
       if(id==='gdp')bindOfficialGdpGrowth(r,data);
       r.tables={module,data};
     }catch{
       if(current!==r)return;
       additions.delete(id);r.tables=null;supplementStatus='Detailed tables are unavailable for this release.';
     }
   }
   r.supplementStatus=supplementStatus;
   el('componentInfo').hidden=!componentNotes[id];
   el('filterBox').hidden=!componentNotes[id];el('componentFilter').value='';
   if(componentNotes[id]){
     el('componentInfo').textContent='Loading component detail…';
     if(!loading.has(id))loading.set(id,componentData(id));
     try{
       const detail=await loading.get(id);
       if(current!==r)return;
       if(id==='employment'){
         const d=r.tables?.data;
         if(!d)throw Error('Matching employment detail unavailable');
         const definitions=new Map(detail.map(row=>[row.code,row]));
         const components=[];
         function add(code,label,unit,basis,short,long,denom=null,cps=false){
           if(components.some(row=>row.code===code))return;
           const values=d.data[code];
           if(!values||!Object.keys(values).length)throw Error('Missing employment history');
           components.push({code,label,unit,basis,short,long,denom,...definitions.get(code),...(cps?{long:'level'}:{}),values,cps});
         }
         for(const row of d.pay)add(row.id,row.label,row.unit,row.basis,'difference','yoy','CES0000000001');
         for(const row of d.house)add(row.id,row.label,row.unit,row.basis,row.unit==='%'?'difference':'percent','level',null,true);
         for(const row of d.industries){
           add(row.hourly,row.label+' hourly earnings','dollars per hour','SA','percent','yoy');
           add(row.weeklyHours,row.label+' workweek','hours','SA','difference','level');
         }
         r.detail=components;
       }else r.detail=detail;
       const source=document.createElement('a');source.href=weightSources[id]||r.source;source.textContent='Source';
       el('componentInfo').replaceChildren(componentNotes[id]+' ',source);
     }catch{
       if(current!==r)return;
       loading.delete(id);r.detail=null;el('componentInfo').textContent='Component data could not load. Showing summary series.';
     }
   }
   el('report').value=r.slug;el('title').textContent=r.title;
   const link=document.createElement('a');link.href=r.source;link.textContent=r.agency;
   el('source').replaceChildren(link,' · released '+r.released+' · through '+displayPeriod(r.period,r.frequency)+(r.stage?' · '+r.stage:''));
   const series=el('measure');series.replaceChildren();[...r.series,...(r.detail||[])].forEach((s,i)=>{if(!s.code&&i>=r.series.length)return;series.add(new Option(s.label+(i>=r.series.length?' · '+s.basis+' · '+s.code:''),i))});
   const p=el('period');p.replaceChildren();const f=r.frequency;
   el('periodLabel').textContent=r.slug==='claims'?'Initial claims reference week':'Observation period';
   const first=[...r.series,...(r.detail||[])].map(s=>Object.keys(s.values).sort()[0]).sort()[0];
   for(let t=r.period;t>=first;t=shift(t,-1,f))p.add(new Option(displayPeriod(t,f),t));
   if(params.has('period')&&Array.from(p.options).some(x=>x.value===params.get('period')))p.value=params.get('period');
   if(params.has('measure')&&Array.from(series.options).some(o=>o.value===params.get('measure')))series.value=params.get('measure');
   el('years').value=['homes','construction'].includes(r.slug)?'30':['employment','jolts','claims','eci'].includes(r.slug)?'10':'20';
   if(['2','5','10','20','30'].includes(params.get('years')))el('years').value=params.get('years');
   render();
 }
 function render(){
   if(!r)return;
   const selected=Number(el('measure').value),s=([...r.series,...(r.detail||[])])[selected],f=r.frequency;
   const anchor=el('period').value,end=refPeriod(s,r,anchor),years=Number(el('years').value);
   if(r.slug==='cpi'&&r.detail&&window.CpiTrends){
     const root=el('cpiTrends');root.hidden=false;
     window.CpiTrends.mount(root,{report:r,period:anchor,series:s,years});
   }
   const notes=[r.supplementStatus,noteText(r.note||r.notes),noteText(s.note||s.notes),r.slug==='employment'?cpsComparabilityNote:'',r.slug==='employment'&&cpsControlBreaks.includes(anchor)?'This month starts a new population-control basis. Do not infer a December-to-January household change from the levels.':'',r.slug==='employment'&&['2025-10','2025-11'].includes(anchor)?cpsMissingNote:''].filter(Boolean).join(' ');
   el('notes').textContent=notes;el('reportNotes').hidden=!notes;
   el('bottom').textContent=summary(r,anchor);
   const periodLabel=displayPeriod(end,f),readouts=[];
   for(const [mode,isLong] of [['level',false],[s.short,false],[s.long,true]]){
     const definition=modeLabel(mode,f)+' · '+unit(s,mode)+' · '+basis(s,isLong);
     if(readouts.some(node=>node.dataset.definition===definition))continue;
     const value=mode==='level'?s.values[end]:metric(s,end,f,isLong);
     const suffix=unit(s,mode),display=Number.isFinite(value)?(suffix==='%'?value.toFixed(1)+'%':format(value)+' '+suffix):'Unavailable';
     const node=ChartInspect.headline(s.label+' · '+modeLabel(mode,f),display,periodLabel,definition,r.released,end===r.period?r.stage||'':'');
     node.dataset.definition=definition;readouts.push(node);
   }
   el('status').replaceChildren(...readouts);
   for(const [isLong,canvas,title] of [[false,'bars','btitle'],[true,'long','ltitle']]){
     const mode=isLong?s.long:s.short,perYear=f==='weekly'?52:f==='quarterly'?4:12;
     const first=Object.keys(isLong&&s.annualValues?s.annualValues:s.values).sort()[0];
     const dates=windowDates(end,perYear*(isLong?years:2),f,first);
     const definition=modeLabel(mode,f)+' · '+unit(s,mode)+' · '+basis(s,isLong);
     el(title).textContent=s.label+' · '+definition;
     chart(el(canvas),dates.map(t=>metric(s,t,f,isLong)),dates.map(t=>displayPeriod(t,f)),!isLong,{name:s.label,unit:definition,vintage:r.released});
   }
   const ordinaryTable=el('rows').closest('section');
   let reportTables=el('supplementTables');
   if(!reportTables){reportTables=document.createElement('div');reportTables.id='supplementTables';ordinaryTable.after(reportTables)}
   ordinaryTable.hidden=Boolean(r.tables);reportTables.replaceChildren();
   if(r.tables){
     r.tables.module.render(reportTables,r.slug,r.tables.data,anchor,cpsCross);
     return;
   }
   const windows=f==='weekly'?[13,26,52]:f==='quarterly'?[1,2,4]:[3,6,12];
   const horizons=['3m','6m','1y'];
   const detail=r.detail||r.series;
   const weighted=['cpi','production','retail','construction','employment'].includes(r.slug)&&!!r.detail;
   const denominators=new Map(detail.map(item=>[item.code,item.values]));
   const sharedUnit=values=>new Set(values).size===1?values[0]:'';
   const levelUnit=sharedUnit(detail.map(item=>item.unit));
   const trendLabel=sharedUnit(detail.map(item=>trendUnit(item,f)));
   el('tableTitle').textContent='Observations and comparisons · '+displayPeriod(anchor,f);
   const cols=[['Series'],['Reference period'],['Published level',levelUnit||'Units by series'],shortColumn(detail,f),
     ...horizons.map(h=>[h+' trend',trendLabel||'Units by series']),['Long change or level']];
   if(weighted)cols.push([r.slug==='cpi'?'Basket weight':r.slug==='production'?'Relative importance':'Share of total',r.slug==='cpi'?'% · Dec 2025':'% · '+anchor]);
   el('columns').replaceChildren();
   const head=el('columns').insertRow();
   function sublabel(node,label){
     if(!label)return;
     const small=document.createElement('small');
     small.className='table-unit';small.textContent=label;node.append(small);
   }
   for(const [label,detail] of cols){
     const th=document.createElement('th');th.scope='col';th.textContent=label;
     sublabel(th,detail);head.append(th);
   }
   el('rows').replaceChildren();
   const query=el('componentFilter').value.trim().toLowerCase();
   const expanded=shownBreakdowns.get(r.slug)||new Set(r.slug==='retail'?['44X72','44000']:[]);
   shownBreakdowns.set(r.slug,expanded);
   let lastGroup='',nested=[],controls=[];
   const updateBreakdowns=()=>{
     for(const entry of nested)entry.tr.hidden=!query&&entry.ancestors.some(id=>!expanded.has(id));
     for(const [btn,item] of controls){
       const open=expanded.has(item.code);
       btn.textContent=open?'−':'+';
       btn.setAttribute('aria-expanded',String(open));
       btn.setAttribute('aria-label',(open?'Hide':'Show')+' '+item.label+' breakdown');
     }
   };
   if(r.slug==='cpi'&&weighted)head.cells[0].after(head.lastElementChild);
   for(const {item,ancestors,hasChildren,group} of comparisonRows(detail,r.slug,anchor,query)){
     if(group&&lastGroup!==group){
       const heading=el('rows').insertRow();heading.className='retailGroup';
       const th=document.createElement('th');th.colSpan=cols.length;th.textContent=group;heading.append(th);lastGroup=group;
     }
     const t=refPeriod(item,r,anchor),tr=el('rows').insertRow();
     nested.push({tr,ancestors});
     const trends=windows.map(n=>trend(item,t,f,n));
     const [short,medium,long]=trends;
     let direction='';
     if(trends.every(Number.isFinite)){
       if(short>medium&&medium>long)direction='Accelerating';
       if(short<medium&&medium<long)direction='Decelerating';
     }
     const cell=(v,u='')=>Number.isFinite(v)?(format(v)+' '+u).trim():'—';
     const cells=[item.label+' · '+item.basis,displayPeriod(t,f),cell(item.values[t]),cell(metric(item,t,f,false),unit(item,item.short)),
       ...trends.map(v=>cell(v)),cell(metric(item,t,f,true),unit(item,item.long)+' · '+basis(item,true))];
     if(weighted){
       const denominator=denominators.get(item.denom)?.[t];
       const share=Number.isFinite(item.values[t])&&denominator?100*item.values[t]/denominator:null;
       const weight=item.weights?.[t]??item.fixed??share;
       cells.push(Number.isFinite(weight)?weight.toFixed(3)+'%':'—');
     }
     cells.forEach((value,i)=>{
       const td=tr.insertCell();td.textContent=value;
       if(i===0){
         if(item.code){
           const button=document.createElement('button');button.className='seriesLink';
           button.textContent=item.label+' · '+item.basis;button.title=item.code;
           button.onclick=()=>{el('measure').value=r.series.length+detail.indexOf(item);update()};
           td.replaceChildren(button);
         }
         if(ancestors.length)td.style.paddingInlineStart=(0.6+ancestors.length*1.15)+'rem';
         if(hasChildren&&!query){
           const toggle=document.createElement('button');toggle.type='button';toggle.className='seriesLink';
           toggle.style.marginInlineEnd='0.35rem';
           toggle.onclick=()=>{if(expanded.has(item.code))expanded.delete(item.code);else expanded.add(item.code);updateBreakdowns()};
           controls.push([toggle,item]);td.prepend(toggle);
         }
         if(!levelUnit)sublabel(td,'Level · '+item.unit);
         if(!trendLabel)sublabel(td,'Trend · '+trendUnit(item,f));
       }
       if(i>=4&&i<=6&&direction){td.dataset.trend=direction;td.title=direction;td.setAttribute('aria-label',value+' · '+direction)}
     });
     if(r.slug==='cpi'&&weighted)tr.cells[0].after(tr.lastElementChild);
   }
   updateBreakdowns();
 }
 function update(){const q=new URLSearchParams({report:r.slug,measure:el('measure').value,period:el('period').value,years:el('years').value});history.replaceState(null,'','#'+q);render()}
 el('basket').addEventListener('click',async event=>{
   const button=event.target.closest('button[data-series]');
   if(!button||r?.slug!=='cpi')return;
   await loading.get('cpi')?.catch(()=>{});
   if(r?.slug!=='cpi')return;
   const index=r.detail?.findIndex(item=>item.code===button.dataset.series)??-1;
   if(index<0)return;
   el('measure').value=r.series.length+index;
   update();el('btitle').scrollIntoView({block:'center'});
 });
 el('componentFilter').oninput=render;
 el('report').onchange=()=>{location.hash='report='+el('report').value};
 for(const id of ['measure','period','years'])el(id).onchange=update;
 window.addEventListener('hashchange',route);window.addEventListener('resize',render);route();
}
start().catch(()=>{el('loadStatus').hidden=false;el('loadStatus').textContent='The report could not load. Please reload the page.'});
