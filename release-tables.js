const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const pp=x=>Number.isFinite(x)?(x>0?'+':'')+number.format(x):'—';
const fmt=x=>Number.isFinite(x)?number.format(x):'—';
function element(parent,tag,text){
 const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;
}
function table(parent,title,description,headers,rows){
 const sec=element(parent,'section');element(sec,'h2',title);element(sec,'p',description);
 const wrap=element(sec,'div');wrap.className='scroll';const t=element(wrap,'table');
 const head=t.createTHead().insertRow();headers.forEach(h=>{element(head,'th',h).scope='col'});
 const body=t.createTBody();for(const row of rows){const tr=body.insertRow();row.forEach(v=>tr.insertCell().textContent=v)}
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
function employment(parent,d,p){
 const hh=['Measure','Level','Monthly change','3m avg. change','6m avg. change','12m avg. change'];
 function rows(list){return list.map(s=>{const v=d.data[s.id]||{};return [s.label+' · '+s.unit+' · '+s.basis,fmt(v[p]),pp(delta(v,p)),...[3,6,12].map(n=>pp(avgChange(v,p,n)))]})}
 table(parent,'Nonfarm payrolls','Establishment survey · '+p+' · monthly and average changes in thousands of jobs.',hh,rows(d.pay));
 if(p===d.period && d.revisions?.length){
   const parts=d.revisions.map(x=>x.month+': '+fmt(x.previous)+' to '+fmt(x.revised)+' ('+pp(x.change)+')');
   element(parent.lastElementChild,'p','Revisions to prior monthly gains, thousands of jobs · '+parts.join(' · '));
 }
 table(parent,'Unemployment and the labor force','Household survey · '+p+' · rate changes use percentage points. Missing calendar months leave gaps.',hh,rows(d.house));
 const industry=d.industries.map(s=>{
   const calc=(id,decimal)=>{const v=d.data[id]||{};return [Number.isFinite(v[p])?v[p].toFixed(decimal):'—',...[1,3,6,12].map(n=>pp(growth(v,p,n)))]};
   return [s.label,...calc(s.hourly,2),...calc(s.weeklyHours,1)];
 });
 table(parent,'Hourly earnings and workweek by industry','Private payrolls · '+p+' · seasonally adjusted. Changes are percent. Three- and six-month changes are annualized.',['Industry','Hourly earnings ($)','1m %','3m ann. %','6m ann. %','YoY %','Workweek (hours)','1m %','3m ann. %','6m ann. %','YoY %'],industry);
 const thead=parent.lastElementChild.querySelector('thead');const groups=thead.insertRow(0);
 for(const [label,span] of [['',1],['Average hourly earnings',5],['Average weekly hours',5]]){const cell=element(groups,'th',label);cell.colSpan=span;cell.scope='colgroup'}
}
let gdpGroup='overview';
function gdp(parent,d,p){
 const slots=Array.from({length:6},(_,i)=>month(p,-i*3));
 const labels=slots.map(t=>t.slice(0,4)+' Q'+Math.ceil(Number(t.slice(5))/3));
 const positions=slots.map(t=>d.quarters.indexOf(t)),position=positions[0];
 const label=element(parent,'label','GDP component detail'),selector=element(label,'select');
 for(const [id,name] of [['overview','Overview'],['consumption','Consumer spending'],['investment','Private investment'],['trade','Trade'],['government','Government'],['final','Final demand'],['all','All available components']])selector.add(new Option(name,id));
 selector.value=gdpGroup;
 selector.onchange=()=>{gdpGroup=selector.value;parent.replaceChildren();gdp(parent,d,p)};
 for(const [key,title,explain] of [['growth','Real GDP and component growth','Quarter-to-quarter percent change at an annual rate. Signed balances and inventory changes have no meaningful percent growth series.'],['contribution','Contributions to real GDP growth','Percentage points of annualized GDP growth. Parent categories overlap their subcategories. Import contributions include the subtraction in GDP.']]){
   const ids=key==='growth'?[1,2,7,16,19,22]:[4,5,6,9,13,14,15,22];
   const rows=d.lines.filter(l=>Array.isArray(l[key])&&(gdpGroup==='overview'?ids.includes(l.line):gdpGroup==='all'||l.group===gdpGroup)).map(l=>[l.label,...positions.map(i=>pp(l[key][i]))]);
   if(!rows.length)continue;
   table(parent,title,explain,['Component',...labels],rows);
 }
 const exclusive=d.lines.filter(l=>[4,5,6,9,13,14,15,22].includes(l.line)&&Number.isFinite(l.contribution?.[position])).sort((a,b)=>b.contribution[position]-a.contribution[position]);
 if(exclusive.length===8){
  const first=exclusive[0],last=exclusive.at(-1);
  element(parent.lastElementChild,'p',labels[0]+' · Largest contribution among eight nonoverlapping components: '+first.label+' ('+pp(first.contribution[position])+' pp). Smallest: '+last.label+' ('+pp(last.contribution[position])+' pp).');
 }
}
export function render(parent,slug,detail,period){
 if(slug==='employment')employment(parent,detail,period);
 if(slug==='gdp')gdp(parent,detail,period);
}
