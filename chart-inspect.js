// The chart renderer supplies the exact series, calendar slots, and plot margins used to draw.
(() => {
  const attached = new WeakMap();
  const format = new Intl.NumberFormat('en-US', {maximumFractionDigits: 4});
  const tip = document.createElement('div');
  tip.id = 'chart-observation-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  const guide = document.createElement('div');
  guide.id = 'chart-observation-guide';
  guide.hidden = true;
  const instructions = document.createElement('span');
  instructions.id = 'chart-observation-help';
  instructions.textContent = 'Hover or tap to inspect. Use left and right arrows to move through time, Home or End for the endpoints, and Escape to dismiss.';
  const announcement = document.createElement('span');
  announcement.setAttribute('role','status');
  announcement.setAttribute('aria-live','polite');
  const style = document.createElement('style');
  style.textContent = '#chart-observation-tip{position:fixed;z-index:10000;max-width:min(27rem,calc(100vw - 16px));padding:8px 12px;border-radius:5px;background:#142d41;color:white;font:14px/1.45 Arial,sans-serif;white-space:pre-line;pointer-events:none;box-shadow:0 2px 9px #0003}#chart-observation-guide{position:fixed;z-index:9999;width:1px;background:#435e71;opacity:.7;pointer-events:none}.inspect-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}canvas:focus-visible,td[data-inspect]:focus-visible,[data-inspect-head]:focus-visible{outline:2px solid #ac5812;outline-offset:1px}';
  instructions.className = announcement.className = 'inspect-sr';
  document.head.append(style);
  document.body.append(tip,guide,instructions,announcement);
  let active=null, lastVintage='';
  function hide(){
    if(active)active.removeAttribute('aria-details');
    tip.hidden=guide.hidden=true;
    announcement.textContent='';
    active=null;
  }
  function show(target,lines,x,y,keyboard){
    if(active && active!==target)active.removeAttribute('aria-details');
    active=target;
    target.setAttribute('aria-details',tip.id);
    const text=lines.filter(Boolean).join('\n');
    tip.textContent=text;
    if(keyboard)announcement.textContent=text;
    tip.hidden=false;
    tip.style.left=Math.max(8,Math.min(x+10,innerWidth-tip.offsetWidth-8))+'px';
    tip.style.top=Math.max(8,Math.min(y+12+tip.offsetHeight>innerHeight?y-tip.offsetHeight-12:y+12,innerHeight-tip.offsetHeight-8))+'px';
  }
  function showChart(canvas,index,event){
    const state=attached.get(canvas), {labels,lines,vintage,left,right}=state.model;
    if(!labels.length){hide();return}
    state.index=Math.max(0,Math.min(labels.length-1,index));
    const rect=canvas.getBoundingClientRect(),width=rect.width-left-right;
    const x=rect.left+left+width*(state.index+.5)/labels.length;
    const text=[labels[state.index],...lines.map(line=>{
      const value=line.values[state.index];
      const plotted=Number.isFinite(value)?format.format(value):'Unavailable';
      return line.name+' · '+plotted+(line.unit?' · '+line.unit:'')+(line.estimated?.[state.index]?' · estimated':'');
    }),vintage?'Release vintage '+vintage:''];
    show(canvas,text,x,event?.clientY??rect.top+12,!event);
    guide.hidden=false;
    guide.style.left=Math.round(x)+'px';
    guide.style.top=Math.max(0,rect.top+12)+'px';
    guide.style.height=Math.max(0,Math.min(innerHeight,rect.bottom-28)-Math.max(0,rect.top+12))+'px';
  }
  function headline(label,value,period,definition,vintage,qualifier=''){
    const node=document.createElement('button');
    node.type='button';
    node.dataset.inspectHead=[label+' · '+value,'Observation period '+period,definition,vintage?'Source vintage '+vintage:'',qualifier].filter(Boolean).join('\n');
    node.textContent=label+' · '+value;
    node.setAttribute('aria-label',node.dataset.inspectHead.replaceAll('\n',', '));
    node.style.cssText='font:inherit;color:inherit;background:transparent;border:0;border-bottom:1px dotted currentColor;cursor:help;padding:3px 2px;margin:2px 12px 2px 0;text-align:left';
    return node;
  }
  function attach(canvas,model){
    if(!canvas)return;
    lastVintage=model.vintage||'';
    if(!document.querySelector('#status,#cards') && model.labels.length){
      const line=model.lines[0],v=line.values.at(-1);
      let readout=canvas.nextElementSibling;
      if(!readout?.hasAttribute('data-readout')){
        readout=document.createElement('div');readout.dataset.readout='';canvas.after(readout);
      }
      readout.replaceChildren(headline(line.name,Number.isFinite(v)?format.format(v):'Unavailable',model.labels.at(-1),line.unit,model.vintage,line.estimated?.at(-1)?'Estimated':''));
    }
    const existing=attached.get(canvas);
    if(existing){existing.model=model;existing.index=model.labels.length-1;if(active===canvas)hide();return}
    const state={model,index:model.labels.length-1};
    attached.set(canvas,state);
    canvas.tabIndex=0;
    canvas.setAttribute('aria-describedby',instructions.id);
    canvas.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight Home End Escape');
    canvas.style.cursor='crosshair';
    const locate=event=>{
      const {labels,left,right}=state.model,rect=canvas.getBoundingClientRect();
      const index=Math.floor((event.clientX-rect.left-left)*labels.length/Math.max(1,rect.width-left-right));
      showChart(canvas,index,event);
    };
    canvas.addEventListener('pointermove',locate);
    canvas.addEventListener('pointerdown',locate);
    canvas.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse' && active===canvas)hide()});
    canvas.addEventListener('focus',()=>showChart(canvas,state.index));
    canvas.addEventListener('blur',()=>{if(active===canvas)hide()});
    canvas.addEventListener('keydown',event=>{
      const end=state.model.labels.length-1;
      const index={ArrowLeft:state.index-1,ArrowRight:state.index+1,Home:0,End:end}[event.key];
      if(index!==undefined){event.preventDefault();showChart(canvas,index)}
      if(event.key==='Escape')hide();
    });
  }
  const metricSelector='td[data-inspect],[data-inspect-head]';
  function metricText(target){
    const period=document.querySelector('#month,#period')?.selectedOptions?.[0]?.textContent;
    if(target.dataset.inspectHead)return target.dataset.inspectHead.split('\n');
    if(target.hasAttribute('data-inspect-head'))return [[...target.childNodes].map(n=>n.textContent.trim()).filter(Boolean).join(' · '),period,lastVintage?'Release vintage '+lastVintage:''];
    const row=target.parentElement,table=row.closest('table');
    const cells=[...row.cells].map(c=>c.textContent.trim());
    const header=[...(table.tHead?.rows[0]?.cells||[])].map(c=>c.textContent.trim());
    const col=header[target.cellIndex]||'Observation';
    const lookup=(pattern)=>cells[header.findIndex(h=>pattern.test(h))];
    const rowDate=lookup(/^(reference month|reference period|period|month|observation)$/i);
    const unit=lookup(/^(unit|index unit)$/i);
    let definition='';
    if(/(yoy|year over year|year-over-year|1 year|1y\b|12.month change)/i.test(col))definition='Change from the same period one year earlier.';
    else if(/annualized|\bann\./i.test(col))definition='Growth over the indicated interval, compounded to an annual rate.';
    else if(/revision/i.test(col))definition='Difference between the earlier publication and the revised figure.';
    const context=lookup(/^basis$/i)||'';
    const date=/^\d{4}(-\d{2})?$/.test(col)?col:rowDate||period;
    return [cells[0]+' · '+col+' · '+cells[target.cellIndex],date,definition,context,
      unit&&/level|index|unit/i.test(col)?unit:'',lastVintage?'Release vintage '+lastVintage:''];
  }
  function decorate(table){
    for(const td of table.querySelectorAll('tbody td:not(:first-child)')){
      td.dataset.inspect='';
      if(!td.hasAttribute('tabindex'))td.tabIndex=-1;
    }
    const first=table.querySelector('td[data-inspect]');
    if(first&&!table.querySelector('td[data-inspect][tabindex="0"]'))first.tabIndex=0;
  }
  const pending=new Set();let frame=0;
  function update(){
    if(active && !active.isConnected)hide();
    for(const t of pending)decorate(t);pending.clear();frame=0;
    document.querySelectorAll('#cards > div:not([data-inspect-head])').forEach(node=>{node.dataset.inspectHead='';node.tabIndex=0});
  }
  const observer=new MutationObserver(records=>{
    for(const rec of records){
      if(rec.target===tip||rec.target===announcement||rec.target===guide)continue;
      const table=rec.target.closest?.('table');
      if(table)pending.add(table);
      else for(const node of rec.addedNodes){if(node.nodeType===1){if(node.matches('table'))pending.add(node);node.querySelectorAll('table').forEach(t=>pending.add(t))}}
    }
    if(!frame)frame=requestAnimationFrame(update);
  });
  document.querySelectorAll('table').forEach(t=>pending.add(t));update();
  observer.observe(document.body,{childList:true,subtree:true});
  function metric(event){
    const target=event.target.closest?.(metricSelector);if(!target)return;
    if(event.type==='focusin' && target.matches('td[data-inspect]')){
      const previous=target.closest('table').querySelector('td[data-inspect][tabindex="0"]');
      if(previous && previous!==target)previous.tabIndex=-1;
      target.tabIndex=0;
    }
    const rect=target.getBoundingClientRect();
    guide.hidden=true;
    show(target,metricText(target),event.clientX??rect.left,event.clientY??rect.bottom,event.type==='focusin');
  }
  for(const type of ['pointerover','pointerdown','focusin'])document.addEventListener(type,metric);
  document.addEventListener('pointerout',e=>{if(active?.matches(metricSelector)&&e.pointerType==='mouse'&&!active.contains(e.relatedTarget))hide()});
  document.addEventListener('focusout',e=>{if(e.target===active)hide()});
  document.addEventListener('pointerdown',e=>{if(active&&e.target!==active&&!active.contains(e.target))hide()});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){hide();return}
    const cell=e.target.closest?.('td[data-inspect]');
    if(!cell||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const row=cell.parentElement,vertical=e.key==='ArrowUp'||e.key==='ArrowDown';
    const next=vertical?row.parentElement.rows[row.sectionRowIndex+(e.key==='ArrowUp'?-1:1)]?.cells[cell.cellIndex]:row.cells[cell.cellIndex+(e.key==='ArrowLeft'?-1:1)];
    if(next?.matches('td[data-inspect]')){cell.tabIndex=-1;next.tabIndex=0;next.focus()}
  });
  document.addEventListener('scroll',hide,true);
  window.addEventListener('resize',hide);
  window.ChartInspect={attach,headline};
})();
