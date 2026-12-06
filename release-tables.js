const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const pp=x=>Number.isFinite(x)?(x>0?'+':'')+number.format(x):'—';
const fmt=x=>Number.isFinite(x)?number.format(x):'—';
function element(parent,tag,text){
 const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;
}
function table(parent,title,description,headers,rows,unit=""){
 const sec=element(parent,'section');element(sec,'h2',title);element(sec,'p',description);
 const wrap=element(sec,'div');wrap.className='scroll';const t=element(wrap,'table');
 const head=t.createTHead().insertRow();headers.forEach(h=>{element(head,'th',h).scope='col'});
 const body=t.createTBody();for(const row of rows){const tr=body.insertRow();row.forEach((v,i)=>{const cell=tr.insertCell();cell.textContent=v;if(i&&unit){cell.dataset.inspectHead=[row[0],headers[i],v+" "+unit].join("\n");cell.tabIndex=0;cell.setAttribute("aria-label",cell.dataset.inspectHead.replaceAll("\n",", "))}})}
}
function month(p,n){const d=new Date(p+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)}
function delta(v,p){const a=v[p],b=v[month(p,-1)];return Number.isFinite(a)&&Number.isFinite(b)?a-b:null}
function avgChange(v,p,n){
 const changes=Array.from({length:n},(_,i)=>delta(v,month(p,-i)));
 return changes.every(Number.isFinite)?changes.reduce((a,b)=>a+b,0)/n:null;
}
function growth(v,p,n){
 const a=v[p],b=v[month(p,-n)];
 return Number.isFinite(a)&&b>0?(Math.pow(a/b,n===1?1:12/n)-1)*100:null;
}
function employment(parent,d,p,crossesCpsBreak){
 const hh=['Measure','Level','Monthly change','3m avg. change','6m avg. change','12m avg. change'];
 function rows(list){return list.map(s=>{const v=d.data[s.id]||{};return [s.label+' · '+s.unit+' · '+s.basis,fmt(v[p]),pp(delta(v,p)),...[3,6,12].map(n=>pp(avgChange(v,p,n)))]})}
 const totals=d.pay.slice(0,2),sectors=d.pay.slice(2).filter(s=>!s.parent);
 const rank=(a,b)=>(d.data[b.id]?.[p]??-Infinity)-(d.data[a.id]?.[p]??-Infinity);
 const ordered=[...totals,...sectors.sort(rank).flatMap(s=>[s,...d.pay.filter(c=>c.parent===s.id).sort(rank)])];
 table(parent,'Nonfarm payrolls','Establishment survey · '+p+' · monthly and average changes in thousands of jobs. Industries ranked by selected-month employment within group.',hh,rows(ordered));
 if(p===d.period && d.revisions?.length){
   const parts=d.revisions.map(x=>x.month+': '+fmt(x.previous)+' to '+fmt(x.revised)+' ('+pp(x.change)+')');
   element(parent.lastElementChild,'p','Revisions to prior monthly gains, thousands of jobs · '+parts.join(' · '));
 }
 const household=d.house.map(s=>{const v=d.data[s.id]||{};const m=crossesCpsBreak(p,month(p,-1))?null:delta(v,p);return [s.label+' · '+s.unit+' · '+s.basis,fmt(v[p]),pp(m)+(s.unit==='%'&&Number.isFinite(m)?' pp':''),...[3,6,12].map(n=>{const values=Array.from({length:n},(_,i)=>v[month(p,-i)]);return values.every(Number.isFinite)?fmt(values.reduce((a,b)=>a+b,0)/n):'—'})]});
 table(parent,'Unemployment and the labor force','Household survey · '+p+' · Moving averages use published levels or rates and may span a break. Monthly changes crossing the January 2025 or January 2026 BLS population-control updates are not shown. Earlier breaks are not flagged. Missing calendar months leave gaps.',['Measure','Level','Monthly change','3m average','6m average','12m average'],household);
 const industry=d.industries.map(s=>{
   const calc=(id,decimal)=>{const v=d.data[id]||{};return [Number.isFinite(v[p])?v[p].toFixed(decimal):'—',...[1,3,6,12].map(n=>pp(growth(v,p,n)))]};
   return [s.label,...calc(s.hourly,2),...calc(s.weeklyHours,1)];
 });
 table(parent,'Hourly earnings and workweek by industry','Private payrolls · '+p+' · seasonally adjusted. Changes are percent. Three- and six-month changes are annualized.',['Industry','Hourly earnings ($)','1m %','3m ann. %','6m ann. %','YoY %','Workweek (hours)','1m %','3m ann. %','6m ann. %','YoY %'],industry);
 const thead=parent.lastElementChild.querySelector('thead');const groups=thead.insertRow(0);
 for(const [label,span] of [['',1],['Average hourly earnings',5],['Average weekly hours',5]]){const cell=element(groups,'th',label);cell.colSpan=span;cell.scope='colgroup'}
}
let gdpGroup='overview',quarterCount=6;
function gdp(parent,d,p){
 const slots=Array.from({length:quarterCount},(_,i)=>month(p,-i*3));
 const labels=slots.map(t=>t.slice(0,4)+' Q'+Math.ceil(Number(t.slice(5))/3));
 const positions=slots.map(t=>d.quarters.indexOf(t)),position=positions[0];
 const comparison=element(element(parent,'label','Comparison quarters'),'select');
 for(const n of [6,12,20])comparison.add(new Option(String(n),String(n)));
 comparison.value=String(quarterCount);comparison.onchange=()=>{quarterCount=Number(comparison.value);parent.replaceChildren();gdp(parent,d,p)};
 const label=element(parent,'label','GDP component detail'),selector=element(label,'select');
 for(const [id,name] of [['overview','Overview'],['consumption','Consumer spending'],['investment','Private investment'],['trade','Trade'],['government','Government'],['final','Final demand'],['all','All available components']])selector.add(new Option(name,id));
 selector.value=gdpGroup;
 selector.onchange=()=>{gdpGroup=selector.value;parent.replaceChildren();gdp(parent,d,p)};
 for(const [key,title,explain] of [['growth','Real GDP and component growth','Quarter-to-quarter percent change at an annual rate. Signed balances and inventory changes have no meaningful percent growth series.'],['contribution','Contributions to real GDP growth','Percentage points of annualized GDP growth. Parent categories overlap their subcategories. Import contributions include the subtraction in GDP.']]){
   const ids=key==='growth'?[1,2,7,16,19,22]:[4,5,6,9,13,14,15,22];
   const rows=d.lines.filter(l=>Array.isArray(l[key])&&(gdpGroup==='overview'?ids.includes(l.line):gdpGroup==='all'||l.group===gdpGroup)).map(l=>[l.label,...positions.map(i=>pp(l[key][i]))]);
   if(!rows.length)continue;
   table(parent,title,explain,['Component',...labels],rows,key==='growth'?'% annualized':'percentage points');
 }
 const drivers=positions.map((position,i)=>{
  const ranked=d.lines.filter(l=>[4,5,6,9,13,14,15,22].includes(l.line)&&Number.isFinite(l.contribution?.[position])).sort((a,b)=>b.contribution[position]-a.contribution[position]);
  if(ranked.length!==8)return [labels[i],'—','—'];
  const show=l=>l.label+' ('+pp(l.contribution[position])+' pp)';
  return [labels[i],ranked[0].contribution[position]>0?show(ranked[0]):'None',ranked.at(-1).contribution[position]<0?show(ranked.at(-1)):'None'];
 });
 table(parent,'Quarterly growth drivers','Largest positive and negative contributions among eight nonoverlapping components.',['Quarter','Largest positive contribution','Largest drag'],drivers,'');

}
export function render(parent,slug,detail,period,crossesCpsBreak=()=>false){
 if(slug==='employment')employment(parent,detail,period,crossesCpsBreak);
 if(slug==='gdp')gdp(parent,detail,period);
}
