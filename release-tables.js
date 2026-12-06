const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const pp=x=>Number.isFinite(x)?(x>0?'+':'')+number.format(x):'—';
const fmt=x=>Number.isFinite(x)?number.format(x):'—';
function element(parent,tag,text){
 const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;
}
// Display a projection of published series; nesting is not a claim of additivity.
function hierarchyRows(items,{id=x=>x.id,parent=x=>x.parent,compare=()=>0,initiallyExpanded=()=>false}={}){
 const byId=new Map(items.map(x=>[id(x),x]));
 const children=new Map();
 for(const x of byId.values()){
   const key=id(x);let p=parent(x),cursor=p;
   const seen=new Set([key]);
   while(byId.has(cursor)){
     if(seen.has(cursor)){p=null;break;}
     seen.add(cursor);cursor=parent(byId.get(cursor));
   }
   if(!byId.has(p))p=null;
   if(!children.has(p))children.set(p,[]);
   children.get(p).push(x);
 }
 const result=[];
 function walk(p,ancestors){
   for(const item of (children.get(p)||[]).sort(compare)){
     const key=id(item);
     const hasChildren=children.has(key);
     result.push({item,id:key,ancestors,hasChildren,expanded:hasChildren&&initiallyExpanded(item)});
     if(hasChildren)walk(key,[...ancestors,key]);
   }
 }
 walk(null,[]);
 return result;
}
function table(parent,title,description,headers,rows,unit="",tree=null){
 const sec=element(parent,'section');element(sec,'h2',title);element(sec,'p',description);
 const wrap=element(sec,'div');wrap.className='scroll';const t=element(wrap,'table');
 const head=t.createTHead().insertRow();headers.forEach(h=>{element(head,'th',h).scope='col'});
 const body=t.createTBody();
 const expanded=new Set((tree||[]).filter(x=>x.expanded).map(x=>x.id));
 const controls=[],nestedRows=[];
 function update(){
   for(const {tr,branch} of nestedRows)tr.hidden=branch.ancestors.some(key=>!expanded.has(key));
   for(const {button,branch,label} of controls){
     const open=expanded.has(branch.id);
     button.textContent=open?'−':'+';
     button.setAttribute('aria-expanded',String(open));
     button.setAttribute('aria-label',(open?'Hide':'Show')+' '+label+' breakdown');
   }
 }
 for(const [index,row] of rows.entries()){
   const tr=body.insertRow(),branch=tree?.[index];
   if(branch)nestedRows.push({tr,branch});
   row.forEach((v,i)=>{
     const cell=i===0&&branch?element(tr,'th'):tr.insertCell();
     cell.textContent=v;
     if(i===0&&branch){
       cell.scope='row';cell.style.paddingInlineStart=(0.6+branch.ancestors.length*1.15)+'rem';
       if(branch.hasChildren){
         const button=document.createElement('button');button.type='button';
         button.className='seriesLink';button.style.marginInlineEnd='0.35rem';
         cell.prepend(button);
         button.addEventListener('click',()=>{if(expanded.has(branch.id))expanded.delete(branch.id);else expanded.add(branch.id);update();});
         controls.push({button,branch,label:v.split(' · ')[0]});
       }
     }
     if(i&&unit){cell.dataset.inspectHead=[row[0],headers[i],v+" "+unit].join("\n");cell.tabIndex=0;cell.setAttribute("aria-label",cell.dataset.inspectHead.replaceAll("\n",", "));}
   });
 }
 update();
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
 // BLS CES Table B-1: private and government roll to total. When an
 // intermediate aggregate is not in this snapshot, show available descendants.
 const total='CES0000000001',priv='CES0500000001',gov='CES9000000001';
 const privateSectors=new Set(['10','20','30','4142','42','43','4422','50','55','60','65','70','80'].map(x=>'CES'+x.padEnd(8,'0')+'01'));
 const tree=hierarchyRows(d.pay,{
   parent:s=>s.parent||(s.id===priv||s.id===gov?total:privateSectors.has(s.id)?priv:null),
   compare:(a,b)=>(d.data[b.id]?.[p]??-Infinity)-(d.data[a.id]?.[p]??-Infinity),
   initiallyExpanded:s=>s.id===total||s.id===priv,
 });
 table(parent,'Nonfarm payrolls','Establishment survey · '+p+' · monthly and average changes in thousands of jobs. Select + to show industry detail. Only available BLS series are shown; selected subcategories may not sum to their parent.',hh,rows(tree.map(x=>x.item)),'thousand jobs',tree);
 if(p===d.period && d.revisions?.length){
   const parts=d.revisions.map(x=>x.month+': '+fmt(x.previous)+' to '+fmt(x.revised)+' ('+pp(x.change)+')');
   element(parent.lastElementChild,'p','Revisions to prior monthly gains, thousands of jobs · '+parts.join(' · '));
 }
 const household=d.house.map(s=>{const v=d.data[s.id]||{};const m=crossesCpsBreak(p,month(p,-1))?null:delta(v,p);return [s.label+' · '+s.unit+' · '+s.basis,fmt(v[p]),pp(m)+(s.unit==='%'&&Number.isFinite(m)?' pp':''),...[3,6,12].map(n=>{const values=Array.from({length:n},(_,i)=>v[month(p,-i)]);return values.every(Number.isFinite)?fmt(values.reduce((a,b)=>a+b,0)/n):'—'})]});
 table(parent,'Unemployment and the labor force','Household survey · '+p+' · BLS population-control breaks are flagged for January 2011–2026. Monthly changes crossing these breaks are not shown. Moving averages use published levels or rates and may span a break. Missing months leave gaps.',['Measure','Level','Monthly change','3m average','6m average','12m average'],household);
 const wageTotal='CES0500000003',wageServices='CES0800000003';
 const wageGoods=new Set(['CES1000000003','CES2000000003','CES3000000003']);
 const wageServiceIndustries=new Set(['4142','42','43','4422','50','55','60','65','70','80'].map(x=>'CES'+x.padEnd(8,'0')+'03'));
 const wageTree=hierarchyRows(d.industries,{
   id:s=>s.hourly,
   parent:s=>s.hourly===wageServices||wageGoods.has(s.hourly)?wageTotal:wageServiceIndustries.has(s.hourly)?wageServices:null,
   initiallyExpanded:()=>true,
 });
 const industry=wageTree.map(({item:s})=>{
   const calc=(id,decimal)=>{const v=d.data[id]||{};return [Number.isFinite(v[p])?v[p].toFixed(decimal):'—',...[1,3,6,12].map(n=>pp(growth(v,p,n)))]};
   return [s.label,...calc(s.hourly,2),...calc(s.weeklyHours,1)];
 });
 table(parent,'Hourly earnings and workweek by industry','Private payrolls · '+p+' · seasonally adjusted. Changes are percent. Three- and six-month changes are annualized. Rows are industry averages, not additive.',['Industry','Hourly earnings ($)','1m %','3m ann. %','6m ann. %','YoY %','Workweek (hours)','1m %','3m ann. %','6m ann. %','YoY %'],industry,'',wageTree);
 const thead=parent.lastElementChild.querySelector('thead');const groups=thead.insertRow(0);
 for(const [label,span] of [['',1],['Average hourly earnings',5],['Average weekly hours',5]]){const cell=element(groups,'th',label);cell.colSpan=span;cell.scope='colgroup'}
}
// BEA NIPA 1.1.1/1.1.2. Final-demand alternatives are separate aggregates.
const gdpParents=new Map([[2,1],[3,2],[4,3],[5,3],[6,2],[7,1],[8,7],[9,8],[10,9],[11,9],[12,9],[13,8],[14,7],[15,1],[16,15],[17,16],[18,16],[19,15],[20,19],[21,19],[22,1],[23,22],[24,23],[25,23],[26,22]]);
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
   const components=d.lines.filter(l=>
     (gdpGroup==='overview'?typeof l.line==='number':gdpGroup==='all'||l.group===gdpGroup)
     && (Array.isArray(l[key]) || (key==='growth' && l.line===15)));
   if(!components.length)continue;
   const tree=hierarchyRows(components,{
     id:l=>String(l.line),
     parent:l=>gdpParents.has(l.line)?String(gdpParents.get(l.line)):null,
     initiallyExpanded:l=>l.line===1 || !['overview','all'].includes(gdpGroup)
   });
   const rows=tree.map(({item:l})=>[l.label,...positions.map(i=>pp(l[key]?.[i]))]);
   table(parent,title,explain+' Expand a subtotal to show its components. Rates do not add; reported contribution components may differ slightly from totals due to rounding.',['Component',...labels],rows,key==='growth'?'% annualized':'percentage points',tree);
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
