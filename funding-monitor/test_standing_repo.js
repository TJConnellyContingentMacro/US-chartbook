'use strict';
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const src=fs.readFileSync('monitor.js','utf8');
const input=JSON.parse(fs.readFileSync('funding-data.json','utf8'));
class E {
  constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.attrs={};this.classList={toggle(){},add(){}};this.events={};}
  append(...n){this.children.push(...n);}
  replaceChildren(...n){this.children=n;}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,f){this.events[k]=f;}
}
(async()=>{
  const keys=['rates','spreads','operations','liquidity','refresh','chart','history','window','repo-timing','repo-live'];
  const ids=Object.fromEntries(keys.map(k=>[k,new E(k)]));ids.window.value='30';
  const ctx=vm.createContext({
    document:{createElement:t=>new E(t),createElementNS:(_,t)=>new E(t),getElementById:k=>ids[k]},
    URL, location:{href:'https://example.github.io/funding-monitor/'}, AbortSignal, Intl,
    fetch:async url=>String(url).endsWith('funding-data.json')?{ok:true,json:async()=>structuredClone(input)}:Promise.reject(Error('mock offline')),
    setInterval:()=>{}
  });
  vm.runInContext(src,ctx);
  await new Promise(r=>setImmediate(r));
  const vals=k=>ids[k].children.map(x=>x.children[1].textContent);
  assert.match(ids['repo-timing'].textContent,/feed unavailable/);
  assert.equal(vals('operations').length,3);
  const op=(date,slot,total,mbs,extra={})=>({operationId:date+slot,auctionStatus:'Results',operationType:'Repo',
    term:'Overnight',operationMethod:'Full Allotment',settlementType:'Same Day',operationDate:date,releaseTime:slot,
    totalAmtAccepted:total,details:[{securityType:'Mortgage-Backed',amtAccepted:mbs}],...extra});
  const o=[
    op('2026-12-03','08:15',1002000000,1002000000),
    op('2026-12-03','13:30',8000000,3000000),
    op('2026-12-04','08:15',1000000,0),
    op('2026-12-04','13:30',0,0)
  ];
  ctx.payload={repo:{operations:[...o,o[2],op('2026-12-07','12:00',9000000,0),
    op('2026-12-07','13:30',9000000,0,{note:'Small value contingency exercise'}),
    op('2026-12-08','08:15',9000000,0)]}};
  vm.runInContext("showRepo(parseRepo(payload,'2026-12-06'),'2026-12-06')",ctx);
  assert.deepEqual(vals('repo-live'),['$1M','$0','$1M']);
  assert.match(ids['repo-timing'].textContent,/Both scheduled/);
  vm.runInContext("showRepo(parseRepo(payload,'2026-12-03'),'2026-12-03')",ctx);
  assert.deepEqual(vals('repo-live'),['$1.002B','$8M','$1.010B']);
  vm.runInContext("showRepo(parseRepo(payload,'2026-12-07'),'2026-12-07')",ctx);
  assert.deepEqual(vals('repo-live'),['Not published','Not published','Not published']);
  assert.match(ids['repo-timing'].textContent,/Last verified Dec 4, 2026: \$1M/);
  ctx.payload.repo.operations.push(op('2026-12-07','08:15',3000000,2000000));
  vm.runInContext("showRepo(parseRepo(payload,'2026-12-07'),'2026-12-07')",ctx);
  assert.deepEqual(vals('repo-live'),['$3M','Not published','$3M']);
  assert.match(ids['repo-timing'].textContent,/Partial/);
  assert.match(ids['repo-live'].children[0].children[2].textContent,/MBS category: \$2M/);
  ctx.payload.repo.operations.push(op('2026-12-07','13:30',0,0));
  vm.runInContext("showRepo(parseRepo(payload,'2026-12-07'),'2026-12-07')",ctx);
  assert.deepEqual(vals('repo-live'),['$3M','$0','$3M']);
  assert.match(ids['repo-timing'].textContent,/Both scheduled/);
  assert.equal(vals('spreads')[0],'+3 bp');
  // Explicitly reconcile the actual official feed when a captured response is supplied.
  if(process.argv[2]){
    ctx.payload=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
    vm.runInContext("showRepo(parseRepo(payload,'2026-12-06'),'2026-12-06')",ctx);
    assert.deepEqual(vals('repo-live'),['$1M','$0','$1M']);
    vm.runInContext("showRepo(parseRepo(payload,'2026-12-03'),'2026-12-03')",ctx);
    assert.deepEqual(vals('repo-live'),['$1.002B','$8M','$1.010B']);
  }
  console.log('Standing repo UI contract passed: Dec 3/4, Sunday fallback, Monday missing/partial/explicit zero, dedupe, unknown/exercise exclusion, offline fallback, unchanged daily matched spreads');
})().catch(e=>{console.error(e);process.exit(1)});
