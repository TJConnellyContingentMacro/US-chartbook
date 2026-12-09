// BLS CPI-U relative importance, September 2026, percent of the all-items basket.
(() => {
  const weights = {SAH1:35.238,SAF11:8.162,SEFV:5.285,SETB01:4.080,SEHF01:2.513,SEHF02:0.732,SAA:2.489,SETA01:3.729,SETA02:2.670,SETE:2.510,SETG01:1.055,SAM1:1.378,SAM2:6.813};
  const state = {bars:12, code:null, source:null};
  const colors = ['#087b76','#bc6717','#333e6d'];
  function month(p,delta){
    const [y,m]=p.split('-').map(Number), date=new Date(Date.UTC(y,m-1+delta,1));
    return date.toISOString().slice(0,7);
  }
  function growth(values,p,n){
    const a=values[p], b=values[month(p,-n)];
    return Number.isFinite(a)&&Number.isFinite(b)&&a>0&&b>0?100*Math.expm1(Math.log(a/b)*(n===1?1:12/n)):null;
  }
  function latestYear(values,p){
    for(const t of Object.keys(values).filter(t=>t<=p).sort().reverse()){
      const v=growth(values,t,12);if(v!==null)return [t,v];
    }
    return null;
  }
  function add(parent,tag,text,cls){
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;parent.append(node);return node;
  }
  const format=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):'—';
  function plot(box,name,unit,dates,lines,bars,vintage){
    const canvas=add(box,'canvas');canvas.setAttribute('aria-label',name+' · '+unit);
    const w=Math.max(1,canvas.clientWidth),h=220,d=window.devicePixelRatio||1;
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    const ctx=canvas.getContext('2d');ctx.scale(d,d);ctx.font='11px Arial';
    const vals=lines.flatMap(l=>l.values).filter(Number.isFinite);
    const lo=Math.min(0,...vals),hi=Math.max(0,...vals),range=hi-lo||1;
    const left=Math.max(42,...[lo,hi].map(v=>ctx.measureText(v.toFixed(1)+'%').width+8)),right=12,width=w-left-right;
    const x=i=>left+(i+.5)*width/dates.length,y=v=>180-(v-lo)*155/range;
    for(let j=0;j<5;j++){
      const v=lo+range*j/4;ctx.fillStyle='#e0e6e7';ctx.fillRect(left,y(v),width,1);
      ctx.fillStyle='#455466';ctx.fillText(v.toFixed(1)+'%',1,y(v)+4);
    }
    lines.forEach((l,k)=>{
      ctx.beginPath();ctx.strokeStyle=colors[k];ctx.lineWidth=2;let pen=false;
      l.values.forEach((v,i)=>{
        if(!Number.isFinite(v)){pen=false;return}
        if(bars){const bw=width/dates.length*.67;ctx.fillStyle=v<0?'#aa5648':colors[k];ctx.fillRect(x(i)-bw/2,Math.min(y(v),y(0)),bw,Math.max(1,Math.abs(y(v)-y(0))))}
        else if(pen)ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));
        pen=true;
      });ctx.stroke();
    });
    ctx.fillStyle='#455466';ctx.fillText(dates[0],left,208);ctx.textAlign='right';ctx.fillText(dates.at(-1),w-right,208);
    window.ChartInspect.attach(canvas,{labels:dates,lines,left,right,vintage});
  }
  function mount(container,{report,period,series,years}){
    const all=report.detail||[], byCode=new Map(all.map(s=>[s.code,s]));
    if(state.source!==series){state.source=series;state.code=null}
    const selected=byCode.get(state.code)||byCode.get(series.code)||all.find(s=>s.basis==='SA'&&s.label===series.label)||series;
    const values=selected.values, basis=selected.basis.startsWith('Monthly SA')?'SA':selected.basis;
    container.replaceChildren();container.classList.add('cpi-trends');
    const pair=add(container,'div',undefined,'cpi-pair');
    for(const bars of [false,true]){
      const box=add(pair,'section');add(box,'h2',bars?'Monthly price changes':'Inflation trend');
      if(bars){
        const label=add(box,'label','Months '),sel=add(label,'select');
        [6,12,24].forEach(n=>sel.add(new Option(n,n)));sel.value=state.bars;
        sel.onchange=()=>{state.bars=Number(sel.value);mount(container,{report,period,series,years});container.querySelector('select').focus()};
      }
      const count=bars?state.bars:Math.min(1200,Math.max(1,Number(years)||10)*12);
      const dates=Array.from({length:count},(_,i)=>month(period,i-count+1));
      const nList=bars?[1]:[3,6,12];
      const lines=nList.map(n=>({name:selected.label,unit:(n===1?'Monthly change':n===12?'Year-over-year change':n+'-month annualized change')+' (%) · '+basis,values:dates.map(p=>growth(values,p,n))}));
      const legend=add(box,'p',undefined,'cpi-legend');add(legend,'span',selected.label+' · '+basis);
      nList.forEach((n,k)=>{const tag=add(legend,'b',n===1?'Monthly':n===12?'12m YoY':n+'m annualized');tag.style.color=colors[k]});
      plot(box,selected.label,'Percent · '+basis,dates,lines,bars,report.released);
    }
    const panel=add(container,'section');add(panel,'h2','Component drivers');
    add(panel,'p','All price changes in this table are seasonally adjusted (SA). Headline and core 12-month inflation in the main report use unadjusted indexes, as in BLS Table A. Fixed-weight impacts use September 2026 basket weights and monthly price changes. Estimates are in percentage points and differ from official BLS effects.');
    if(!all.length){add(panel,'p','Component history unavailable.');return}
    const wrap=add(panel,'div',undefined,'cpi-scroll'),table=add(wrap,'table'),head=table.createTHead().insertRow();
    const headers=['Component','Weight (%)','Monthly (%)','3m annualized (%)','6m annualized (%)','1y (SA, %)','Latest observed 1y (SA)','Fixed-weight impact (pp)'];
    headers.forEach(h=>add(head,'th',h).scope='col');
    const body=table.createTBody();
    const rows=Object.entries(weights).map(([k,w])=>{
      const s=byCode.get('CUSR0000'+k);const vals=s?.values||{},v=growth(vals,period,1);
      return {k,w,s,vals,v,impact:v===null?null:w*v/100};
    }).sort((a,b)=>(Math.abs(b.impact??0)-Math.abs(a.impact??0))||a.k.localeCompare(b.k));
    rows.forEach(({k,w,s,vals,v,impact})=>{
      const row=body.insertRow(),cell=row.insertCell(),last=latestYear(vals,period);
      const btn=add(cell,'button',s?.label||k);btn.type='button';btn.disabled=!s;
      btn.dataset.code=k;btn.setAttribute('aria-pressed',String(s?.code===selected.code));
      btn.onclick=()=>{state.code=s.code;mount(container,{report,period,series,years});container.querySelector('[data-code="'+k+'"]').focus({preventScroll:true})};
      [format(w,3),format(v),format(growth(vals,period,3)),format(growth(vals,period,6)),format(growth(vals,period,12)),last?format(last[1])+'% · '+last[0]:'—',format(impact,3)].forEach(t=>row.insertCell().textContent=t);
    });
    const coverage=rows.filter(r=>r.v!==null);
    add(panel,'p',period+' · '+coverage.length+' of '+rows.length+' components available · '+format(coverage.reduce((a,r)=>a+r.w,0),3)+'% of the basket. Source: U.S. Bureau of Labor Statistics.');
  }
  window.CpiTrends={mount};
})();
