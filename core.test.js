import {test} from 'node:test';import assert from 'node:assert/strict';import {updateCard,arrange,move,normalize,validate} from './core.js';
const fixture=()=>({people:[{id:'s1',name:'숙련1',skilled:true,status:'근무'},{id:'s2',name:'숙련2',skilled:true,status:'근무'},{id:'n1',name:'신입1',skilled:false,status:'근무'},{id:'n2',name:'신입2',skilled:false,status:'근무'},{id:'away',name:'출장',skilled:true,status:'출장'}],robots:[{id:'r1',serial:'R1'},{id:'r2',serial:'R2'}],inspectionEnabled:false,inspection:[],assignments:{r1:[],r2:[]}});
test('random assignments satisfy all constraints across 100 runs',()=>{for(let i=0;i<100;i++){const s=arrange(fixture());validate(s);assert.equal(Object.values(s.assignments).flat().length,4);for(const a of Object.values(s.assignments)){assert.equal(a.length,2);assert.equal(a.filter(id=>id.startsWith('n')).length,1);}}});
test('fixed inspection, vacation and trip stay out of single assignments',()=>{
  const s=fixture();
  s.inspectionEnabled=true;
  s.inspection=['s1'];
  s.people.push({id:'leave',name:'휴가',status:'휴가',skilled:true});
  const n=arrange(s);
  assert.deepEqual(n.inspection,['s1']);
  assert.deepEqual(Object.values(n.assignments).flat().sort(),['n1','n2','s2']);
});
test('novices take separate robots and only excess workers wait',()=>{
  const s=fixture();
  s.people=s.people.filter(p=>!p.skilled);
  s.people.push({...s.people[0],id:'n3',name:'신입3'});
  assert.deepEqual(Object.values(arrange(s).assignments).map(t=>t.length),[1,1]);
});
test('odd skilled worker gets the free robot after mixed pair',()=>{
  const s=fixture();
  s.people=s.people.filter(p=>p.id!=='n2');
  const teams=Object.values(arrange(s).assignments).sort((a,b)=>a.length-b.length);
  assert.deepEqual(teams.map(t=>t.length),[1,2]);
  assert.ok(teams[1].includes('n1'));
});
test('eleven workers fill six robots with four mixed pairs, one skilled pair and one single',()=>{
  const s=fixture();
  s.robots=Array.from({length:6},(_,i)=>({id:'r'+i,serial:String(1000+i)}));
  s.people=Array.from({length:11},(_,i)=>({id:'p'+i,name:'작업자'+i,status:'근무',skilled:i<7}));
  const teams=Object.values(arrange(s).assignments);
  assert.deepEqual(teams.map(t=>t.length).sort(),[1,2,2,2,2,2]);
  assert.equal(teams.filter(t=>t.length===2&&t.some(id=>!s.people.find(p=>p.id===id).skilled)).length,4);
});
test('move rejects double novices and swap permits them across groups',()=>{const s=fixture();s.assignments={r1:['s1','n1'],r2:['s2','n2']};assert.throws(()=>move(s,'n1','r2'));const n=move(s,'n1','r2','n2');assert.deepEqual(n.assignments.r1,['s1','n2']);assert.deepEqual(n.assignments.r2,['s2','n1']);});
test('manual third skilled member allowed; absence clears assignment',()=>{const s=fixture();s.assignments={r1:['s1','n1'],r2:['s2']};const n=move(s,'s2','r1');assert.equal(n.assignments.r1.length,3);n.people[0].status='휴가';normalize(n);assert(!n.assignments.r1.includes('s1'));});

test('numeric-only robot serial remains valid',()=>{const s=fixture();s.robots[0].serial='1011';assert.equal(validate(s).robots[0].serial,'1011');});

test('all free cards reserve the entire robot until its last card leaves',()=>{
  const s=fixture();
  s.assignments.r1=['s1','n1'];
  const one=updateCard(s,null,null,'r1','인턴');
  assert.deepEqual(one.assignments.r1,[]);
  assert.deepEqual(one.people,s.people);
  assert.throws(()=>move(one,'s1','r1'),/자유 카드/);
  assert.throws(()=>validate({...one,assignments:s.assignments}),/자유 카드/);
  const two=updateCard(one,null,null,'r1','매니저');
  const moved=updateCard(two,'r1',0,'r2','시연');
  assert.deepEqual(arrange(moved).assignments,{r1:[],r2:[]});
  const unlocked=arrange(updateCard(moved,'r1',0,null));
  assert.equal(unlocked.assignments.r1.length,2);
  assert.deepEqual(unlocked.assignments.r2,[]);
  assert.deepEqual(unlocked.robots[1].cards,['시연']);
});
