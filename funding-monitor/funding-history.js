/* Historical views for sections 03–04; independent of the research log. */
(() => {
  'use strict';
  const START = '2025-06-26', FULL = '2025-12-11';
  const API = 'https://markets.newyorkfed.org/api/rp/repo/all/results/last/800.json';
  const colors = ['#047271','#693da0','#a1481c'];
  const types = ['Treasury','Agency','Mortgage-Backed'];
  const slots = {'08:15':0,'13:30':1};
  const byId = id => document.getElementById(id);
  const dayMs = 86400000;
  const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d+'T00:00:00Z')) && new Date(d+'T00:00:00Z').toISOString().slice(0,10) === d;
  const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const award = x => Number.isSafeInteger(x) && x >= 0;
  const finite = x => Number.isFinite(x);
  const dateFmt = d => new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}).format(new Date(d+'T00:00:00Z'));
  const num = (v,unit) => {
    if (!finite(v)) return '—';
    if(unit==='%') return v.toFixed(2)+'%';
    if(unit==='$T') return '$'+v.toFixed(3)+'T';
    if(v===0) return '$0';
    return v<.01?'$'+Number((v*1000).toFixed(3))+'M':'$'+v.toFixed(3)+'B';
  };
  const tick = (v,unit) => {
    if(unit==='%')return Number(v.toFixed(2))+'%';
    if(unit==='$T')return '$'+Number(v.toFixed(2))+'T';
    if(v===0)return '$0';
    return v<1?'$'+Number((v*1000).toPrecision(3))+'M':'$'+Number(v.toPrecision(3))+'B';
  };
  function elt(tag,txt,cls){
    const n=document.createElement(tag); if(txt!==undefined)n.textContent=txt; if(cls)n.className=cls;return n;
  }
  function svg(tag,attrs,txt){
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));
    if(txt!==undefined)n.textContent=txt;
    return n;
  }
  function typeAmounts(o){
    const t=o.totalAmtAccepted;
    if(!award(t))return null;
    const details=Array.isArray(o.details)?o.details:[];
    let a=types.map(k=>{const ds=details.filter(x=>x?.securityType===k);const v=ds[0]?.amtAccepted;return ds.length===1&&award(v)?v:null;});
    if(a.some(v=>v!==null&&v>t)||(a.every(v=>v!==null)&&a.reduce((s,v)=>s+v,0)!==t))a=[null,null,null];
    return [t,...a];
  }
  function parseRepo(raw,asof=today()){
    if(!Array.isArray(raw?.repo?.operations))throw Error('Invalid NY Fed history');
    const ids=new Map();
    for(const o of raw.repo.operations){
      const d=o?.operationDate;
      if(!validDay(d)||d<START||d>asof||o.auctionStatus!=='Results'||o.operationType!=='Repo'||
        o.term!=='Overnight'||o.settlementType!=='Same Day'||
        o.operationMethod!==(d>=FULL?'Full Allotment':'Multiple Price')||!Object.hasOwn(slots,o.releaseTime)||
        typeof o.operationId!=='string'||/exercise|test|contingenc/i.test(o.note||'')||!award(o.totalAmtAccepted))continue;
      const old=ids.get(o.operationId);
      if(!old||(o.lastUpdated||'')>=(old.lastUpdated||''))ids.set(o.operationId,o);
    }
    const days=new Map();
    for(const o of ids.values()){
      const d=o.operationDate, i=slots[o.releaseTime], pair=days.get(d)||[undefined,undefined];
      pair[i]=pair[i]===undefined?typeAmounts(o):null; // distinct IDs in one slot are ambiguous
      days.set(d,pair);
    }
    return days;
  }
  function parseBackup(raw){
    if(raw?.schema_version!==1 || raw.source!==API || !Number.isFinite(Date.parse(raw.verified_at)) || !Array.isArray(raw.rows))throw Error('Invalid hosted history');
    const days=new Map();let last='';
    for(const row of raw.rows){
      if(!Array.isArray(row)||row.length!==3||!validDay(row[0])||row[0]<START||row[0]<=last||row[0]>today())throw Error('Invalid history date');
      for(const a of row.slice(1)){
        if(a===null)continue;
        if(!Array.isArray(a)||a.length!==4||!award(a[0])||a.slice(1).some(v=>v!==null&&(!award(v)||v>a[0]))||
          (a.slice(1).every(v=>v!==null)&&a.slice(1).reduce((s,v)=>s+v,0)!==a[0]))throw Error('Invalid historical award');
      }
      last=row[0];days.set(row[0],row.slice(1));
    }
    if(!days.size)throw Error('Empty hosted history');
    return days;
  }
  let repoDays=new Map(),snapshot=null, backupStamp=null,liveStamp=null, directError=false;
  let charts=[];
  function mergeRepo(days,backup=false){
    for(const [d,p] of days){
      const old=repoDays.get(d)||[undefined,undefined];
      repoDays.set(d,p.map((v,i)=>backup?(old[i]===undefined?v??undefined:old[i]):v===undefined?old[i]:v));
    }
  }
  function repoRows(category=false){
    return [...repoDays].sort((a,b)=>a[0].localeCompare(b[0])).map(([d,pair])=>{
      const published=pair.filter(Array.isArray);
      const count=published.length;
      const total=i=>count&&published.every(p=>finite(p[i]))?published.reduce((s,p)=>s+p[i],0)/1e9:null;
      const note=(count===2?'AM + PM':count===1?'Partial · only one verified regular slot':'No verified regular slot')+
        (d<FULL?' · capped multiple-price format':' · full allotment');
      return {d,v:category?[total(1),total(2),total(3)]:[finite(pair[0]?.[0])?pair[0][0]/1e9:null,finite(pair[1]?.[0])?pair[1][0]/1e9:null,total(0)],note};
    });
  }
  function updateRepoStatus(){
    const s=byId('repo-history-status'), dates=[...repoDays.keys()].sort();
    if(!s)return;
    if(!dates.length){s.textContent='Standing repo slot history unavailable. The daily published history remains below if the snapshot loaded.';return;}
    s.textContent='Regular-slot history '+dateFmt(dates[0])+' – '+dateFmt(dates.at(-1))+
      (liveStamp?' · NY Fed direct data verified during this session.':' · Hosted backup'+(backupStamp?' verified '+new Date(backupStamp).toISOString().slice(0,10)+' UTC.':'.'))+
      (directError?' Direct long-history refresh unavailable; available observations retained.':'');
  }
  function obs(id){return snapshot?.series?.[id]?.observations||[];}
  function fromSeries(ids) {
    const maps=ids.map(id=>new Map(obs(id)));
    return [...new Set(maps.flatMap(m=>[...m.keys()]))].sort().map(d=>({d,v:maps.map(m=>m.get(d)??null)}));
  }
  function ratioRows(){
    const a=new Map(obs('TLAACBW027SBOG')),g=obs('GDP');
    return obs('WRESBAL').map(([d,r])=>{
      const p=g.filter(([q,v])=>q<=d&&v>0).at(-1);
      return {d,v:[a.get(d)>0?100*r/a.get(d):null,p?100*r/p[1]:null],
        note:(p?'GDP denominator: quarter starting '+dateFmt(p[0])+' ('+num(p[1],'$T')+' annualized)':'GDP denominator unavailable')};
    });
  }
  const specs=[
    {id:'repo-slot-history',group:'operations',title:'Standing repo: AM, PM and published total',unit:'$B',series:['AM award','PM award','Regular-slot total'],rows:()=>repoRows(false),zero:true,weekly:false,note:'Regular scheduled slots only; the total adds verified awards, including a clearly labeled partial day if one slot is missing. Missing slots are never treated as zero. The morning operation became regular June 26, 2025; full allotment began December 11, 2025.'},
    {id:'repo-type-history',group:'operations',title:'Standing repo by reported proposition type',unit:'$B',series:['Treasury','Agency debt','MBS category'],rows:()=>repoRows(true),zero:true,weekly:false,note:'Adds the reported accepted amounts across verified regular slots. Partial days are labeled; an absent category is not zero. Proposition type may differ from collateral ultimately delivered.'},
    {id:'srp-history',group:'operations',title:'Daily published standing repo',unit:'$B',series:['Total awards','MBS category'],rows:()=>fromSeries(['RPONTTLD','RPONMBSD']),zero:true,weekly:false,note:'FRED daily operation-date series. Unlike the regular-slot totals above, these are the official daily published aggregates; nonregular operations can make them differ.'},
    {id:'rrp-history',group:'operations',title:'Overnight reverse repo awards',unit:'$B',series:['ON RRP'],rows:()=>fromSeries(['RRPONTSYD']),zero:true,weekly:false,note:'FRED daily operation date; published zero denotes no award, not a missing observation.'},
    {id:'reserve-history',group:'liquidity',title:'Reserve balances and Treasury cash',unit:'$T',series:['Reserve balances','Treasury General Account'],rows:()=>fromSeries(['WRESBAL','WTREGEN']),zero:false,weekly:true,note:'H.4.1 weekly averages (Wednesday). Scale follows the observations and may not start at zero.'},
    {id:'assets-history',group:'liquidity',title:'Commercial bank assets',unit:'$T',series:['Commercial bank assets'],rows:()=>fromSeries(['TLAACBW027SBOG']),zero:false,weekly:true,note:'H.8 weekly seasonally adjusted assets. Scale follows the observations and may not start at zero.'},
    {id:'ratio-history',group:'liquidity',title:'Reserve balances relative to bank assets and GDP',unit:'%',series:['Reserves / bank assets','Reserves / nominal GDP'],rows:ratioRows,zero:false,weekly:true,note:'Assets ratio requires the identical Wednesday observation label in H.4.1 and H.8. GDP ratio uses the latest snapshot-vintage quarterly annualized nominal GDP, stepped from its quarter-start label and carried forward through an unpublished quarter; this is revised, retrospective history, not what was known at the time. Missing denominators are not filled with future quarters. Neither ratio is a policy trigger.'}
  ];
  function makeChart(spec){
    const root=byId(spec.id);
    if(!root)return null;
    root.classList.add('chart-card','hist-card');
    const title=elt('h3',spec.title), note=elt('p',spec.note,'note');
    const status=elt('p','Waiting for data…','meta hist-status');
    const plot=elt('div',undefined,'hist-plot');
    const legend=elt('div',undefined,'hist-legend');
    spec.series.forEach((name,i)=>{const item=elt('span');const key=elt('span',undefined,'hist-key');key.style.background=colors[i];item.append(key,document.createTextNode(name));legend.append(item);});
    const readout=elt('div',undefined,'hist-readout');
    const scrub=elt('div',undefined,'hist-scrub');
    const label=elt('label','Explore observation date');label.htmlFor=spec.id+'-scrub';
    const range=elt('input');range.type='range';range.id=label.htmlFor;range.min='0';range.max='0';range.step='1';
    scrub.append(label,range);
    const details=elt('details');const summary=elt('summary','View data table');const tableBox=elt('div',undefined,'scroller');details.append(summary,tableBox);
    root.replaceChildren(title,note,status,legend,plot,readout,scrub,details);
    const chart={spec,root,status,plot,readout,range,scrub,summary,tableBox,rows:[],selected:null};
    range.addEventListener('input',()=>select(chart,Number(range.value)));
    return chart;
  }
  function select(chart,i){
    if(!chart.rows.length)return;
    i=Math.min(chart.rows.length-1,Math.max(0,i));const row=chart.rows[i];
    chart.selected=row.d;chart.range.value=String(i);
    chart.range.setAttribute('aria-valuetext',dateFmt(row.d)+': '+chart.spec.series.map((n,j)=>n+' '+num(row.v[j],chart.spec.unit)).join(', '));
    const date=elt('strong',dateFmt(row.d));
    const values=elt('div',undefined,'hist-readout-values');
    chart.spec.series.forEach((n,j)=>{const v=elt('span',n+': '+num(row.v[j],chart.spec.unit));v.style.borderLeftColor=colors[j];values.append(v);});
    chart.readout.replaceChildren(date,values);
    if(row.note)chart.readout.append(elt('p',row.note,'meta'));
    chart.marker?.(row);
  }
  function draw(chart){
    const {rows,spec,plot}=chart;
    chart.marker=null;
    if(!rows.length){plot.replaceChildren(elt('p','No published observations in this window.','meta'));return;}
    const series=rows.flatMap(row=>row.v).filter(finite);
    if(!series.length){plot.replaceChildren(elt('p','No published observations in this window.','meta'));return;}
    let min=Math.min(...series),max=Math.max(...series);
    if(spec.zero)min=0;
    if(min===max){if(spec.zero)max=min===0?.01:min*1.1;else{const v=Math.max(.01,Math.abs(min)*.01);min-=v;max+=v;}}
    else if(!spec.zero){const v=(max-min)*.08;min=Math.max(0,min-v);max+=v;}
    else max*=1.07;
    const width=Math.max(280,Math.round(plot.clientWidth||680)),height=220;
    const [left,right,top,bottom]=[58,14,11,30];
    const start=Date.parse(rows[0].d),end=Date.parse(rows.at(-1).d);
    const x=d=>left+(start===end?.5:(Date.parse(d)-start)/(end-start))*(width-left-right);
    const y=v=>top+(max-v)/(max-min)*(height-top-bottom);
    const s=svg('svg',{viewBox:'0 0 '+width+' '+height,role:'img','aria-label':spec.title+'; hover, tap, or use observation-date slider. Exact values are in the table.'});
    for(const v of [min,(min+max)/2,max]){
      s.append(svg('line',{x1:left,x2:width-right,y1:y(v),y2:y(v),stroke:'#dbe5e7'}),svg('text',{x:left-6,y:y(v)+4,'text-anchor':'end',fill:'#516672','font-size':11},tick(v,spec.unit)));
    }
    const indices=rows.length===1?[0]:width<460?[0,rows.length-1]:[0,Math.floor((rows.length-1)/2),rows.length-1];
    for(const i of [...new Set(indices)]){const d=rows[i].d;const xx=x(d);
      s.append(svg('text',{x:xx,y:height-6,'text-anchor':i===0?'start':i===rows.length-1?'end':'middle',fill:'#516672','font-size':11},dateFmt(d)));
    }
    for(let j=0;j<spec.series.length;j++){
      let parts=[],prior=null,segment=[];
      const finish=()=>{if(segment.length)parts.push(segment);segment=[];};
      for(const r of rows){
        const v=r.v[j],time=Date.parse(r.d);
        if(!finite(v)){finish();prior=null;continue;}
        if(prior!==null && time-prior>(spec.weekly?10:4)*dayMs)finish();
        segment.push([x(r.d),y(v)]);prior=time;
      }
      finish();
      for(const seg of parts){
        if(seg.length===1){s.append(svg('circle',{cx:seg[0][0],cy:seg[0][1],r:3,fill:colors[j]}));}
        else s.append(svg('polyline',{points:seg.map(p=>p.join(',')).join(' '),fill:'none',stroke:colors[j],'stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'}));
      }
    }
    const markerLine=svg('line',{y1:top,y2:height-bottom,stroke:'#516672','stroke-width':1,'stroke-dasharray':'3 3','pointer-events':'none'});
    const markers=spec.series.map((_,j)=>svg('circle',{r:4,fill:colors[j],stroke:'#fff','stroke-width':1.3,'pointer-events':'none'}));
    s.append(markerLine,...markers);
    chart.marker=r=>{
      markerLine.setAttribute('x1',x(r.d));markerLine.setAttribute('x2',x(r.d));
      markers.forEach((m,j)=>{m.setAttribute('visibility',finite(r.v[j])?'visible':'hidden');if(finite(r.v[j])){m.setAttribute('cx',x(r.d));m.setAttribute('cy',y(r.v[j]));}});
    };
    const overlay=svg('rect',{x:left,y:top,width:width-left-right,height:height-top-bottom,fill:'transparent',class:'hist-overlay'});
    function point(e){
      const rect=s.getBoundingClientRect(), px=(e.clientX-rect.left)*width/rect.width;
      let best=0,dist=Infinity;rows.forEach((r,i)=>{const d=Math.abs(x(r.d)-px);if(d<dist){best=i;dist=d;}});
      select(chart,best);
    }
    overlay.addEventListener('pointermove',e=>{if(e.pointerType!=='touch'||e.buttons===0)point(e);});
    overlay.addEventListener('pointerdown',point);
    s.append(overlay);plot.replaceChildren(s);
    const chosen=rows.findIndex(r=>r.d===chart.selected);
    select(chart,chosen>=0?chosen:rows.length-1);
  }
  function fillTable(chart){
    const {rows,spec,tableBox}=chart;
    const table=elt('table'),head=elt('thead'),tr=elt('tr');
    const hasNote=rows.some(r=>r.note);
    ['Date',...spec.series,...(hasNote?['Basis / completeness']:[])].forEach(n=>{const h=elt('th',n);h.scope='col';tr.append(h);});head.append(tr);table.append(head);
    const tbody=elt('tbody');
    [...rows].reverse().forEach(r=>{const row=elt('tr'),date=elt('th',dateFmt(r.d));date.scope='row';row.append(date);r.v.forEach(v=>row.append(elt('td',num(v,spec.unit))));if(hasNote)row.append(elt('td',r.note||'','hist-table-note'));tbody.append(row);});
    table.append(tbody);tableBox.replaceChildren(table);
  }
  function renderChart(chart){
    const all=chart.spec.rows().filter(r=>r.v.some(finite));
    const oldLatest=chart.rows.at(-1)?.d,follow=!chart.selected||chart.selected===oldLatest;
    const win=byId(chart.spec.group+'-history-window')?.value||'365';
    const last=all.at(-1)?.d, cutoff=last&&win!=='all'?Date.parse(last)-(Number(win)-1)*dayMs:-Infinity;
    chart.rows=all.filter(r=>Date.parse(r.d)>=cutoff);
    const rows=chart.rows;
    chart.selected=follow?rows.at(-1)?.d:chart.selected;
    chart.status.textContent=rows.length?rows.length+' '+(chart.spec.weekly?'weekly':'daily')+' observations · '+dateFmt(rows[0].d)+' – '+dateFmt(rows.at(-1).d)+' · '+chart.spec.unit+(all.length?' · available history starts '+dateFmt(all[0].d):''):'No published observations available.';
    chart.range.max=String(Math.max(0,rows.length-1));chart.range.disabled=rows.length<2;
    chart.scrub.hidden=!rows.length;
    chart.summary.textContent='View data table'+(rows.length?' ('+rows.length+' rows)':'');
    if(!rows.length)chart.readout.replaceChildren();
    fillTable(chart);draw(chart);
  }
  function renderGroup(group){charts.filter(c=>c.spec.group===group).forEach(renderChart);}
  function renderRepo(){charts.filter(c=>c.spec.id.startsWith('repo-')).forEach(renderChart);updateRepoStatus();}
  function ingestRepo(raw){
    try{
      const parsed=parseRepo(raw);if(!parsed.size)return;
      mergeRepo(parsed);liveStamp=new Date().toISOString();renderRepo();
    }catch(e){console.warn('Repo history update skipped:',e);}
  }
  async function loadRepo(){
    const backup=fetch(new URL('repo-history.json',location.href),{cache:'no-store',signal:AbortSignal.timeout(8000)})
      .then(r=>{if(!r.ok)throw Error('backup unavailable');return r.json();}).then(raw=>{
        mergeRepo(parseBackup(raw),true);backupStamp=raw.verified_at;renderRepo();
      }).catch(()=>{updateRepoStatus();});
    const direct=fetch(API,{cache:'no-store',signal:AbortSignal.timeout(15000)})
      .then(r=>{if(!r.ok)throw Error('direct history unavailable');return r.json();}).then(raw=>{
        const parsed=parseRepo(raw);if(parsed.size<100)throw Error('incomplete direct history');
        mergeRepo(parsed);liveStamp=new Date().toISOString();directError=false;renderRepo();
      }).catch(()=>{directError=true;updateRepoStatus();});
    await Promise.allSettled([backup,direct]);
  }
  function renderSnapshot(next){try{snapshot=next;charts.filter(c=>!c.spec.id.startsWith('repo-')).forEach(renderChart);}catch(e){console.warn('Snapshot history update skipped:',e);}}
  function init(){
    charts=specs.map(makeChart).filter(Boolean);
    for(const group of ['operations','liquidity'])byId(group+'-history-window')?.addEventListener('change',()=>renderGroup(group));
    let timer;window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>charts.forEach(draw),100);});
    loadRepo(); // recent direct results are merged every five minutes by the existing monitor
  }
  window.FundingHistory={renderSnapshot,ingestRepo};
  init();
})();
