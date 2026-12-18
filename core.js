import {validateLayout,validateLayoutLibrary} from './layout.js';
export const emptyState=()=>({people:[],robots:[],inspectionEnabled:false,inspection:[],assignments:{}});
export function normalize(s){const eligible=new Set(s.people.filter(p=>p.status==='근무').map(p=>p.id));s.inspection=s.inspectionEnabled?s.inspection.filter(id=>eligible.has(id)):[];const used=new Set(s.inspection);const assignments={};for(const r of s.robots){assignments[r.id]=(s.assignments[r.id]||[]).filter(id=>{if(!eligible.has(id)||used.has(id))return false;used.add(id);return true;});}s.assignments=assignments;const robotIds=new Set(s.robots.map(r=>r.id));for(const layout of [s.layout,...(s.layouts||[]).map(item=>item.layout)].filter(Boolean)){for(const id of Object.keys(layout.robots))if(!robotIds.has(id))delete layout.robots[id];}return s;}
export function validate(s){if(!s||!Array.isArray(s.people)||!Array.isArray(s.robots)||!Array.isArray(s.inspection)||typeof s.inspectionEnabled!=='boolean'||!s.assignments||typeof s.assignments!=='object')throw Error('데이터 형식이 올바르지 않습니다.');const ids=new Set();for(const p of s.people){if(typeof p.id!=='string'||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>80||typeof p.skilled!=='boolean'||!['근무','출장','휴가'].includes(p.status))throw Error('인원 정보를 확인하세요.');ids.add(p.id);}const rs=new Set(),serials=new Set();for(const r of s.robots){if(typeof r.id!=='string'||rs.has(r.id)||typeof r.serial!=='string'||!r.serial.trim()||serials.has(r.serial)||r.serial.length>80)throw Error('로봇 일련번호를 확인하세요.');if(r.cards!==undefined){
  if(!Array.isArray(r.cards)||r.cards.length>20||r.cards.some(c=>typeof c!=='string'||!c.trim()||c.length>60))throw Error('자유 카드는 로봇당 최대 20개, 카드당 60자까지 가능합니다.');
  if(r.cards.length&&s.assignments[r.id]?.length)throw Error('자유 카드가 있는 로봇에는 오퍼레이터를 배치할 수 없습니다.');
}
rs.add(r.id);serials.add(r.serial);}const used=new Set();for(const [key,list] of [['inspection',s.inspection],...Object.entries(s.assignments)]){if(key!=='inspection'&&!rs.has(key))throw Error('존재하지 않는 로봇입니다.');if(!Array.isArray(list))throw Error('배치 정보 오류');for(const id of list){const p=s.people.find(p=>p.id===id);if(!p||p.status!=='근무'||used.has(id))throw Error('중복 또는 제외 인원이 배치되어 있습니다.');used.add(id);}if(list.filter(id=>!s.people.find(p=>p.id===id).skilled).length>1)throw Error('조당 비숙련자는 최대 1명입니다.');}validateLayout(s.layout,s.robots);validateLayoutLibrary(s);if(!s.inspectionEnabled&&s.inspection.length)throw Error('검수조가 비활성화되어 있습니다.');return s;}
export function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function arrange(s){
  s=normalize(structuredClone(s));
  const pool=s.people.filter(p=>p.status==='근무'&&!s.inspection.includes(p.id));
  const skilled=shuffle(pool.filter(p=>p.skilled).map(p=>p.id));
  const novices=shuffle(pool.filter(p=>!p.skilled).map(p=>p.id));
  s.assignments={};
  for(const robot of shuffle(s.robots)){
    if(robot.cards?.length){s.assignments[robot.id]=[];continue;}
    const team=[];
    if(skilled.length){
      team.push(skilled.pop());
      if(novices.length)team.push(novices.pop());
      else if(skilled.length)team.push(skilled.pop());
    }else if(novices.length){
      team.push(novices.pop());
    }
    s.assignments[robot.id]=team;
  }
  return validate(s);
}
export function move(s,id,dest,swap){s=structuredClone(s);const p=s.people.find(p=>p.id===id);if(!p||p.status!=='근무')throw Error('근무 인원만 배치할 수 있습니다.');const location=id=>s.inspection.includes(id)?'inspection':Object.keys(s.assignments).find(k=>s.assignments[k].includes(id))||'waiting';const from=location(id);if(dest===from)return s;if(dest==='inspection'&&!s.inspectionEnabled)throw Error('검수조를 먼저 켜 주세요.');const list=k=>k==='inspection'?s.inspection:(s.assignments[k]??=[]);if(swap&&location(swap)!==dest)throw Error('교환 대상을 확인하세요.');if(from!=='waiting')list(from).splice(list(from).indexOf(id),1);if(swap){if(dest!=='waiting')list(dest).splice(list(dest).indexOf(swap),1);if(from!=='waiting')list(from).push(swap);}if(dest!=='waiting')list(dest).push(id);return validate(s);}

export function updateCard(state,source,index,dest,text){
  const next=structuredClone(state);
  const from=next.robots.find(r=>r.id===source);
  const to=next.robots.find(r=>r.id===dest);
  if(source!==null){
    if(!Number.isInteger(index)||!from?.cards?.[index])throw Error('자유 카드를 다시 선택하세요.');
    from.cards.splice(index,1);
  }
  if(dest!==null){
    if(!to)throw Error('로봇을 선택하세요.');
    to.cards??=[];
    to.cards.splice(source===dest?index:to.cards.length,0,text.trim());
    next.assignments[dest]=[];
  }
  return validate(next);
}
