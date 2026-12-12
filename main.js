import './style.css';
import * as XLSX from 'xlsx';
import {emptyState,normalize,validate,arrange,move} from './core.js';
import {defaultLayout,getLayout,validateLayout,ROBOT_W,ROBOT_H,moveLayoutObject,layoutLibrary,syncLayoutLibrary,addLayout,switchLayout,deleteLayout} from './layout.js';
import {icon} from './icons.js';
let state=emptyState(),revision=-1,busy=false,tab='board',selected=null,editLibrary=null,editDraft=null,editSelection=null,zoom=null,search='',connected=false,moveWithRobots=true,allocationOpen=false;
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const assigned=()=>new Set([...state.inspection,...Object.values(state.assignments).flat()]);
const waiting=()=>state.people.filter(p=>p.status==='근무'&&!assigned().has(p.id));
const currentLayout=()=>editDraft||getLayout(state);
function askConfirm(message){return new Promise(resolve=>{const dialog=document.createElement('dialog');dialog.className='confirm-dialog';dialog.innerHTML=`<span class="dialog-icon">${icon('info',24)}</span><h2>변경 확인</h2><p></p><div class="dialog-actions"><button value="cancel">취소</button><button class="primary" value="ok">확인</button></div>`;dialog.querySelector('p').textContent=message;dialog.querySelectorAll('button').forEach(b=>b.onclick=()=>dialog.close(b.value));dialog.addEventListener('close',()=>{const result=dialog.returnValue==='ok';dialog.remove();resolve(result);},{once:true});document.body.append(dialog);dialog.showModal();});}
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),6500);}
async function refresh(){if(editDraft)return;try{const r=await fetch('/api/state');if(!r.ok)throw Error();const v=await r.json();const changed=v.revision!==revision||!connected;connected=true;if(changed&&!busy&&!editDraft){state=syncLayoutLibrary(v.state);revision=v.revision;render();}}catch{connected=false;const s=$('#connection');if(s)s.textContent='서버 연결 끊김';}}
async function save(next){if(busy)return false;try{syncLayoutLibrary(next);validate(next);busy=true;const r=await fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,state:next})});const v=await r.json();if(r.status===409){state=syncLayoutLibrary(v.state);revision=v.revision;editLibrary=null;editDraft=null;editSelection=null;render();throw Error(v.error+' 작업공간 편집 중이었다면 최신 배치도에서 다시 수정하세요.');}if(!r.ok)throw Error(v.error);state=syncLayoutLibrary(v.state);revision=v.revision;connected=true;selected=null;render();return true;}catch(e){toast(e.message||'저장에 실패했습니다.');return false;}finally{busy=false;}}
function person(id){const p=state.people.find(p=>p.id===id);return `<button class="person ${selected===id?'selected':''}" draggable="${!editDraft}" data-person="${esc(id)}" ${editDraft?'disabled':''} title="${esc(p.name)} · 드래그로 이동 / 다른 사람 위로 놓으면 교환"><span class="person-name">${esc(p.name)}</span></button>`;}
function zone(id,title,subtitle,ids){return `<section class="zone" data-zone="${esc(id)}"><div class="zone-head"><div><h3>${esc(title)}</h3><small>${esc(subtitle)}</small></div><span class="count">${ids.length}</span></div><div class="people">${ids.map(person).join('')||'<div class="empty">인원을 여기로 이동하세요</div>'}</div></section>`;}
function render(){const available=state.people.filter(p=>p.status==='근무').length;$('#app').innerHTML=`<aside class="sidebar"><a class="brand" href="#" aria-label="오퍼레이터 홈"><span class="brand-mark">${icon('floor',23)}</span><span>OPERATOR<small>WORKSPACE</small></span></a><div class="workspace-label">운영 관리 <span>01</span></div><nav>${[['board','map','작업공간'],['people','users','인원 관리'],['robots','robot','로봇 관리']].map(([key,i,label])=>`<button data-tab="${key}" aria-label="${label}" title="${label}" class="${tab===key?'active':''}">${icon(i)}<span>${label}</span>${key==='board'?'':`<b>${key==='people'?state.people.length:state.robots.length}</b>`}</button>`).join('')}</nav><div class="side-bottom"><button id="backup">${icon('download',15)} 데이터 백업</button><label class="restore">${icon('upload',15)} 백업 복원<input id="restore" type="file" accept=".json" hidden></label><div class="connection-row"><span class="connection-dot"></span><span id="connection">${connected?'변경 사항 저장됨':'서버 연결 확인 중'}</span></div><small>공유 작업공간 · v${Math.max(0,revision)}</small></div></aside><div class="app-main"><main>${tab!=='board'?`<header class="page-header"><div><div class="eyebrow">${tab==='people'?'PEOPLE DIRECTORY':'ROBOT DIRECTORY'}</div><h1>${tab==='people'?'인원 관리':'로봇 관리'}</h1><p>${tab==='people'?'숙련도와 근무 상태를 관리하고 작업에 필요한 인원을 준비하세요.':'로봇 일련번호를 등록하고 작업공간에서 위치를 지정하세요.'}</p></div></header>`:''}${tab==='board'?board():tab==='people'?peoplePage():robotsPage()}</main></div>`;bind();bindWorkspace();}
function board(){return `<div class="header-actions workspace-actions">${tab==='board'?`<div class="compact-stats" aria-label="작업 현황"><span>전체 인원 <b>${state.people.length}</b><small>명</small></span><span>작업 배치 <b>${Object.values(state.assignments).flat().length}</b><small>명</small></span><span>대기 인원 <b>${waiting().length}</b><small>명</small></span><span>운영 로봇 <b>${state.robots.length}</b><small>대</small></span></div><div class="team-actions">${!editDraft?`<button class="text-button" id="clearAssignments">전체 배치 해제</button><button class="dark-outline" id="arrange">${icon('shuffle',16)} ${Object.values(state.assignments).some(a=>a.length)?'랜덤 재배치':'자동 조 짜주기'}</button><button id="toggleAllocation" class="${allocationOpen?'panel-active':''}" aria-expanded="${allocationOpen}" aria-controls="allocationSidebar">${icon('users',16)} 인원 배치</button>`:''}</div><div class="workspace-files">${layoutManager()}${editDraft?`<button id="cancelLayout">취소</button><button class="primary" id="saveLayout">${icon('check',16)} 배치도 저장</button>`:`<button class="primary" id="editLayout">${icon('edit',16)} 작업장 편집</button><button id="excel" ${editDraft?'disabled':''}>${icon('download',16)} 엑셀 내보내기</button>`}</div>`:''}</div><section class="workspace-shell"><div class="workspace-body ${!editDraft&&!allocationOpen?'panel-collapsed':''}"><div class="map-column">${floor()}</div>${editDraft?editorPanel():allocationOpen?allocationPanel():''}</div></section>`;}
function robotNode(r,l){const p=l.robots[r.id],ids=state.assignments[r.id]||[];return `<section class="robot-node ${editSelection?.type==='robot'&&editSelection.id===r.id?'object-selected':''} ${editDraft?'editable':''}" style="left:${p.x}px;top:${p.y}px" data-object="robot" data-object-id="${esc(r.id)}" data-zone="${esc(r.id)}"><div class="robot-heading" ${editDraft?`data-handle="robot" data-id="${esc(r.id)}" tabindex="0" role="button" aria-label="로봇 ${esc(r.serial)} 위치 이동"`:''}><img src="/robotis-ai-worker-front.svg" alt="로보티즈 AI WORKER" draggable="false"><div><h3>${esc(r.serial)}<span>호기</span></h3></div>${editDraft?icon('grip',15):''}</div><div class="robot-members">${ids.map(person).join('')||'<div class="robot-empty">+ 조원 배치</div>'}</div></section>`;}
function geometry(line){
 const dx=line.x2-line.x,dy=line.y2-line.y;
 return {length:Math.hypot(dx,dy),angle:Math.atan2(dy,dx)*180/Math.PI};
}
function lineStyle(line){
 const {length,angle}=geometry(line);
 return `left:${line.x}px;top:${line.y}px;width:${length}px;transform:rotate(${angle}deg)`;
}
function dividerNode(line,index){
 const active=editSelection?.type==='area' && editSelection.id===line.id;
 const id=esc(line.id);
 return `<div class="divider-line ${line.note==='dashed'?'dashed':''} ${active?'object-selected':''}" style="${lineStyle(line)}"
   ${editDraft?`data-object="area" data-object-id="${id}" data-handle="area" data-id="${id}" tabindex="0" role="button" aria-label="구분선 ${index+1} 이동"`:''}>
   ${editDraft && active?`<i data-resize="${id}" data-direction="start"></i><i data-resize="${id}" data-direction="end"></i>`:''}</div>`;
}
function floor(){const l=currentLayout();return `<div class="floor-viewport" id="floorViewport"><div id="floorSizer"><div class="floor-canvas ${editDraft?'edit-mode':''}" id="floorCanvas" style="width:${l.width}px;height:${l.height}px">${l.areas.filter(a=>a.kind==='divider').map(dividerNode).join('')}${state.robots.map(r=>robotNode(r,l)).join('')}</div></div></div>`;}
function allocationPanel(){const excluded=state.people.filter(p=>p.status!=='근무');const people=waiting().filter(p=>p.name.includes(search));return `<aside class="allocation-panel" id="allocationSidebar" aria-label="인원 배치"><div class="panel-heading"><h2>인원 배치</h2><button id="closeAllocation" class="icon-button" aria-label="인원 배치 닫기">${icon('close',16)}</button></div><p class="panel-intro">인원을 선택하고 배치할 로봇을 누르거나,<br>이름 카드를 드래그하세요.</p><label class="search-box">${icon('users',15)}<input id="peopleSearch" aria-label="대기 인원 검색" placeholder="대기 인원 검색" value="${esc(search)}"></label><section class="waiting-panel zone" data-zone="waiting"><div class="section-heading"><h3>대기 인원</h3><span class="count">${waiting().length}</span></div><div class="people">${people.map(p=>person(p.id)).join('')||`<div class="empty">${search?'검색 결과가 없습니다.':'대기 중인 인원이 없습니다.'}</div>`}</div><small>배치를 해제하려면 여기로 이동하세요.</small></section><div class="inspection-setting"><div><span>${icon('lock',14)} 검수조 사용</span><label class="switch"><input type="checkbox" id="inspectionToggle" aria-label="검수조 사용" ${state.inspectionEnabled?'checked':''}><span></span></label></div><p>지정한 검수 인원은 재배치 시 유지됩니다.</p></div>${state.inspectionEnabled?zone('inspection','검수 인원','',state.inspection):''}${excluded.length?`<section class="excluded-section"><div class="section-heading"><h3>배치 제외</h3><span class="count">${excluded.length}</span></div>${excluded.map(p=>`<div class="excluded-person"><span>${esc(p.name)}</span><small>${p.status}</small></div>`).join('')}</section>`:''}<div class="rule-note">${icon('info',16)}<p>각 조는 비숙련자 최대 1명.<br>추가 인원은 수동 배치할 수 있습니다.</p></div></aside>`;}
function selectedObject(){if(!editDraft||!editSelection)return null;if(editSelection.type==='robot')return editDraft.robots[editSelection.id];if(editSelection.type==='inspection')return editDraft.inspection;return editDraft.areas.find(a=>a.id===editSelection.id);}
function dividerTools(obj){
 const lines=editDraft.areas.filter(a=>a.kind==='divider');
 const selectedLine=obj?.kind==='divider';
 const shape=selectedLine && geometry(obj);
 return `<section class="layout-tools divider-tools">
   <div class="panel-heading"><h2>구분선</h2></div>
   <button data-add-line>＋ 구분선 추가</button>
   ${lines.length?`<select id="pickLine" aria-label="구분선 선택"><option value="">구분선 선택</option>${lines.map((a,i)=>`<option value="${esc(a.id)}" ${a===obj?'selected':''}>구분선 ${i+1} · ${Math.round(geometry(a).angle)}°</option>`).join('')}</select>`:''}
   ${selectedLine?`<div class="property-grid"><label>길이<input type="number" min="40" step="any" id="lineLength" value="${+shape.length.toFixed(2)}"></label><label>각도 (°)<input type="number" step="any" id="lineAngle" value="${+shape.angle.toFixed(2)}"></label></div><label>선 모양<select id="strokeStyle"><option value="">실선</option><option value="dashed" ${obj.note==='dashed'?'selected':''}>점선</option></select></label>
   <button id="removeLine">구분선 삭제</button>`:''}
 </section>`;
}
function bindDividers(){
 document.querySelectorAll('[data-add-line]').forEach(button=>button.onclick=()=>{
   const l=editDraft;
   if(l.areas.length>=100)return toast('구분선을 더 추가할 수 없습니다.');
   const id=crypto.randomUUID(),x=l.width/2-160,y=l.height/2+l.areas.filter(a=>a.kind==='divider').length%9*16;
   l.areas.push({kind:'divider',id,label:'구분선',note:'',x,y,x2:x+320,y2:y});
   editSelection={type:'area',id};
   render();
 });
 for(const field of ['lineLength','lineAngle']){
   $('#'+field)?.addEventListener('change',e=>{
     const line=selectedObject(),shape=geometry(line),value=e.target.valueAsNumber;
     if(!Number.isFinite(value)){render();return;}
     const length=field==='lineLength'?value:shape.length;
     const angle=(field==='lineAngle'?value:shape.angle)*Math.PI/180;
     const dx=length*Math.cos(angle),dy=length*Math.sin(angle);
     if(length<39.999999||Math.abs(dx)>editDraft.width||Math.abs(dy)>editDraft.height){
       render();return toast('작업장에 맞는 길이와 각도를 입력하세요. 최소 길이는 40입니다.');
     }
     line.x2=line.x+dx;line.y2=line.y+dy;
     moveLayoutObject(editDraft,'area',line.id,line.x,line.y);
     render();
   });
 }
 $('#pickLine')?.addEventListener('change',e=>{editSelection=e.target.value?{type:'area',id:e.target.value}:null;render();});
 $('#strokeStyle')?.addEventListener('change',e=>{selectedObject().note=e.target.value;render();});
 $('#removeLine')?.addEventListener('click',()=>{
   editDraft.areas=editDraft.areas.filter(a=>a.id!==editSelection.id);
   editSelection=null;
   render();
 });
}
function editorPanel(){const obj=selectedObject();return `<aside class="allocation-panel editor-panel"><section class="layout-tools">
  <div class="panel-heading"><h2>배치도 관리</h2><span>${editLibrary.layouts.length} / 30</span></div>
  <div class="layout-tool-grid">
    <button id="addLayout">${icon('plus',15)} 새 배치도</button>
    <button id="copyLayout">복제</button>
    <button id="renameLayout">이름 변경</button>
    <button id="deleteLayout" ${editLibrary.layouts.length===1?'disabled title="배치도는 한 개 이상 필요합니다."':''}>배치도 삭제</button>
  </div>
</section>${dividerTools(obj)}<div class="panel-heading"><h2>${obj?.kind==='divider'?'구분선':'로봇'} 위치 편집</h2>${icon('settings',18)}</div><p class="panel-intro">${obj?.kind==='divider'?'선을 끌어 이동하고 양 끝을 끌어 각도와 길이를 조절하세요.':'로봇 카드를 잡아 원하는 위치로 이동하세요.'}</p><div class="editor-properties">${obj?`<div class="property-title">${obj?.kind==='divider'?'구분선':esc(state.robots.find(r=>r.id===editSelection.id)?.serial)+'호기'}</div><div class="property-grid">${['x','y'].map(k=>`<label>${k==='x'?'가로 위치':'세로 위치'}<input data-property="${k}" type="number" step="1" min="0" value="${Math.round(obj[k])}"></label>`).join('')}</div>`:'<div class="editor-empty">위치를 바꿀 로봇 카드를 선택하세요.</div>'}</div><div class="canvas-properties"><h3>작업장 크기</h3><div class="property-grid"><label>너비<input data-canvas="width" type="number" min="800" max="4000" step="40" value="${editDraft.width}"></label><label>높이<input data-canvas="height" type="number" min="600" max="6000" step="40" value="${editDraft.height}"></label></div></div><div class="editor-help"><p>방향키로 8px, Shift와 함께 1px 이동합니다.<br>위치 변경 후 배치도 저장을 눌러 주세요.</p></div></aside>`;}
function peoplePage(){return `<section class="panel"><h2>인원 추가</h2><form id="personForm"><input name="name" placeholder="이름" aria-label="이름" maxlength="80" required><select name="skilled" aria-label="숙련도"><option value="true">숙련자</option><option value="false">비숙련자</option></select><select name="status" aria-label="근무 상태"><option>근무</option><option>출장</option><option>휴가</option></select><button class="primary">+ 인원 추가</button></form></section><section class="panel"><div class="table-wrap"><table><thead><tr><th>이름</th><th>숙련도</th><th>근무 상태</th><th>관리</th></tr></thead><tbody>${state.people.map(p=>`<tr data-id="${esc(p.id)}"><td><input data-field="name" value="${esc(p.name)}" maxlength="80" aria-label="이름 수정"></td><td><select data-field="skilled" aria-label="숙련도 수정"><option value="true" ${p.skilled?'selected':''}>숙련자</option><option value="false" ${!p.skilled?'selected':''}>비숙련자</option></select></td><td><select data-field="status" aria-label="근무 상태 수정">${['근무','출장','휴가'].map(x=>`<option ${p.status===x?'selected':''}>${x}</option>`).join('')}</select></td><td><button class="danger" data-delete-person="${esc(p.id)}">삭제</button></td></tr>`).join('')||'<tr><td colspan="4" class="empty">등록된 인원이 없습니다. 첫 인원을 추가하세요.</td></tr>'}</tbody></table></div></section>`;}
function robotsPage(){return `<section class="panel"><h2>로봇 추가</h2><form id="robotForm"><input name="serial" placeholder="로봇 일련번호 (예: RB-001)" aria-label="로봇 일련번호" maxlength="80" required><button class="primary">+ 로봇 등록</button></form></section><section class="panel"><h2>등록된 로봇 <span class="count">${state.robots.length}</span></h2>${state.robots.map(r=>`<div class="robot-row"><img class="directory-robot" src="/robotis-ai-worker-front.svg" alt="로보티즈 AI WORKER"><strong>${esc(r.serial)}<small> 호기</small></strong><span>${(state.assignments[r.id]||[]).length}명 배치</span><button class="danger" data-delete-robot="${esc(r.id)}">삭제</button></div>`).join('')||'<p class="empty">등록된 로봇이 없습니다.</p>'}</section>`;}
async function transfer(id,dest,swap){try{if(await save(move(state,id,dest,swap)))toast(swap?'두 인원을 교환했습니다.':'배치를 저장했습니다.');}catch(e){toast(e.message);}}
function bind(){document.querySelectorAll('[data-tab]').forEach(el=>el.onclick=async()=>{if(editDraft&&!await askConfirm('배치도 편집을 저장하지 않고 나갈까요?'))return;editLibrary=null;editDraft=null;editSelection=null;tab=el.dataset.tab;selected=null;render();});$('#arrange')?.addEventListener('click',async()=>{if(!state.robots.length)return toast('로봇을 먼저 등록하세요.');if(await save(arrange(state))){const teams=Object.values(state.assignments);toast(`편성 완료 · 2인조 ${teams.filter(t=>t.length===2).length}개 · 1인조 ${teams.filter(t=>t.length===1).length}개 · 대기 ${waiting().length}명`);}});$('#clearAssignments')?.addEventListener('click',async()=>{if(!assigned().size)return toast('해제할 배치가 없습니다.');if(!await askConfirm('작업조와 고정 검수조의 배치를 모두 해제하고 전원을 대기 공간으로 이동할까요? 인원과 로봇 등록 정보는 유지됩니다.'))return;const n=structuredClone(state);n.inspection=[];n.assignments=Object.fromEntries(n.robots.map(r=>[r.id,[]]));if(await save(n))toast('전체 배치를 해제했습니다. 모든 근무 인원이 대기 공간으로 이동했습니다.');});$('#inspectionToggle')?.addEventListener('change',async e=>{const n=structuredClone(state);n.inspectionEnabled=e.target.checked;if(!await save(normalize(n)))render();});
$('#personForm')?.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),n=structuredClone(state);n.people.push({id:crypto.randomUUID(),name:f.get('name').trim(),skilled:f.get('skilled')==='true',status:f.get('status')});await save(n);});$('#robotForm')?.addEventListener('submit',async e=>{e.preventDefault();const n=structuredClone(state);const id=crypto.randomUUID();n.robots.push({id,serial:new FormData(e.target).get('serial').trim()});n.assignments[id]=[];await save(n);});
document.querySelectorAll('[data-field]').forEach(el=>el.onchange=async()=>{const n=structuredClone(state),p=n.people.find(p=>p.id===el.closest('tr').dataset.id);p[el.dataset.field]=el.dataset.field==='skilled'?el.value==='true':el.value.trim();normalize(n);try{validate(n);}catch(e){toast(e.message+' 해당 인원을 먼저 대기 공간으로 이동하세요.');render();return;}if(!await save(n))render();});
document.querySelectorAll('[data-delete-person]').forEach(el=>el.onclick=async()=>{if(!await askConfirm('이 인원을 명단과 배치에서 삭제할까요?'))return;const n=structuredClone(state);n.people=n.people.filter(p=>p.id!==el.dataset.deletePerson);await save(normalize(n));});document.querySelectorAll('[data-delete-robot]').forEach(el=>el.onclick=async()=>{if(!await askConfirm('로봇을 삭제할까요? 배치 인원은 대기 공간으로 이동합니다.'))return;const n=structuredClone(state);n.robots=n.robots.filter(r=>r.id!==el.dataset.deleteRobot);await save(normalize(n));});
document.querySelectorAll('[data-person]').forEach(el=>{if(editDraft)return;el.ondragstart=e=>{e.dataTransfer.setData('text/plain',el.dataset.person);e.dataTransfer.effectAllowed='move';};el.onclick=e=>{e.stopPropagation();selected=selected===el.dataset.person?null:el.dataset.person;render();};});document.querySelectorAll('[data-zone]').forEach(el=>{if(editDraft)return;el.ondragover=e=>{e.preventDefault();el.classList.add('dragover');};el.ondragleave=()=>el.classList.remove('dragover');el.ondrop=e=>{e.preventDefault();el.classList.remove('dragover');const id=e.dataTransfer.getData('text/plain'),target=e.target.closest('[data-person]')?.dataset.person;if(id!==target)transfer(id,el.dataset.zone,target);};el.onclick=()=>{if(selected)transfer(selected,el.dataset.zone);};});$('#excel')?.addEventListener('click',exportExcel);$('#backup').onclick=()=>download(JSON.stringify({format:'operator-planner-v1',state:syncLayoutLibrary(structuredClone(state))},null,2),'operator-backup.json','application/json');$('#restore').onchange=async e=>{if(editDraft){toast('배치도 편집을 먼저 완료하세요.');e.target.value='';return;}const f=e.target.files[0];if(!f)return;try{const v=JSON.parse(await f.text());if(v.format!=='operator-planner-v1')throw Error('지원하지 않는 백업입니다.');validate(v.state);if(await askConfirm('전체 공유 데이터를 이 백업으로 교체할까요? 현재 데이터를 먼저 백업하는 것을 권장합니다.'))await save(v.state);}catch(err){toast(err.message);}e.target.value='';};}
function download(data,name,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
function exportExcel(){const wb=XLSX.utils.book_new(),rows=[['구분','로봇 일련번호','이름','숙련도','근무 상태']];const add=(kind,serial,ids)=>{if(!ids.length)rows.push([kind,serial,'미배치','','']);for(const id of ids){const p=state.people.find(p=>p.id===id);rows.push([kind,serial,p.name,p.skilled?'숙련자':'비숙련자',p.status]);}};state.robots.forEach((r,i)=>add(`${i+1}조`,r.serial,state.assignments[r.id]||[]));if(state.inspectionEnabled)add('검수조','',state.inspection);add('대기','',waiting().map(p=>p.id));for(const p of state.people.filter(p=>p.status!=='근무'))rows.push(['배치 제외','',p.name,p.skilled?'숙련자':'비숙련자',p.status]);for(const [name,data] of [['조 편성',rows],['인원 명단',[['이름','숙련도','근무 상태'],...state.people.map(p=>[p.name,p.skilled?'숙련자':'비숙련자',p.status])]]]){const ws=XLSX.utils.aoa_to_sheet(data);ws['!cols']=data[0].map(()=>({wch:22}));XLSX.utils.book_append_sheet(wb,ws,name);}const layout=getLayout(state);XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['로봇 일련번호','가로 위치','세로 위치'],...state.robots.map(r=>[r.serial,layout.robots[r.id].x,layout.robots[r.id].y])]),'로봇 위치');XLSX.writeFile(wb,`조편성_${new Date().toISOString().slice(0,10)}.xlsx`);}
setInterval(()=>{if(!editDraft&&!document.querySelector('input:focus,select:focus,dialog[open]')&&!selected)refresh();},5000);
let fitObserver;
function applyZoom(){
 const viewport=$('#floorViewport'),canvas=$('#floorCanvas'),sizer=$('#floorSizer'),body=$('.workspace-body');if(!viewport||!canvas||!body)return;
 const mobile=window.innerWidth<760;
 if(mobile){body.style.height='';viewport.style.height=Math.max(300,window.innerHeight-Math.max(0,viewport.getBoundingClientRect().top)-16)+'px';}
 else{viewport.style.height='';body.style.height=Math.max(320,window.innerHeight-Math.max(0,body.getBoundingClientRect().top)-16)+'px';}
 const l=currentLayout(),scale=Math.max(.05,Math.min((viewport.clientWidth-40)/l.width,(viewport.clientHeight-40)/l.height));
 canvas.style.transform=`scale(${scale})`;sizer.style.width=`${l.width*scale}px`;sizer.style.height=`${l.height*scale}px`;canvas.dataset.scale=scale;canvas.style.setProperty('--grip',Math.min(48,14/scale)+'px');canvas.style.setProperty('--member-font',Math.min(32,Math.max(18,17/scale))+'px');canvas.style.setProperty('--serial-font',Math.min(36,Math.max(23,21/scale))+'px');
}
window.addEventListener('resize',applyZoom);

function clampObject(o,type){const l=editDraft,w=type==='robot'?ROBOT_W:o.w,h=type==='robot'?ROBOT_H:o.h;o.x=Math.max(0,Math.min(l.width-w,Math.round(o.x)));o.y=Math.max(0,Math.min(l.height-h,Math.round(o.y)));}
function bindWorkspace(){
 bindLayoutManager();
 $('#toggleAllocation')?.addEventListener('click',()=>{allocationOpen=!allocationOpen;render();$('#toggleAllocation')?.focus();});
 $('#closeAllocation')?.addEventListener('click',()=>{allocationOpen=false;render();$('#toggleAllocation')?.focus();});
 $('.brand').onclick=async e=>{e.preventDefault();if(editDraft&&!await askConfirm('저장하지 않은 배치도 변경을 취소할까요?'))return;editLibrary=null;editDraft=null;tab='board';render();};
 $('#editLayout')?.addEventListener('click',()=>{editLibrary=syncLayoutLibrary(structuredClone(state));editDraft=getLayout(state);editSelection=null;selected=null;render();});

 $('#cancelLayout')?.addEventListener('click',async()=>{if(!await askConfirm('저장하지 않은 배치도 변경을 취소할까요?'))return;editLibrary=null;editDraft=null;editSelection=null;render();refresh();});
 $('#saveLayout')?.addEventListener('click',async()=>{try{validateLayout(editDraft,state.robots);const n=draftState();if(await save(n)){editLibrary=null;editDraft=null;editSelection=null;render();toast('작업공간 배치도를 저장했습니다.');}}catch(e){toast(e.message);}});
 $('#zoomIn')?.addEventListener('click',()=>{zoom=Math.min(1.5,Number($('#floorCanvas').dataset.scale)+.1);applyZoom();});
 $('#zoomOut')?.addEventListener('click',()=>{zoom=Math.max(.35,Number($('#floorCanvas').dataset.scale)-.1);applyZoom();});
 $('#zoomFit')?.addEventListener('click',()=>{zoom=null;applyZoom();});
 if(fitObserver)fitObserver.disconnect();if($('#floorViewport')){fitObserver=new ResizeObserver(applyZoom);fitObserver.observe($('#floorViewport'));applyZoom();}
 $('#peopleSearch')?.addEventListener('input',e=>{const pos=e.target.selectionStart;search=e.target.value;render();const input=$('#peopleSearch');input.focus();input.setSelectionRange(pos,pos);});
 if(!editDraft)return;
 bindDividers();
 document.querySelectorAll('[data-property]').forEach(input=>input.onchange=()=>{const obj=selectedObject(),key=input.dataset.property,val=Number(input.value);if(!Number.isFinite(val)||input.value===''){render();return;}const previous=structuredClone(editDraft);if(key==='x'||key==='y')moveLayoutObject(editDraft,editSelection.type,editSelection.id,key==='x'?val:obj.x,key==='y'?val:obj.y,moveWithRobots);else obj[key]=val;try{validateLayout(editDraft,state.robots);render();}catch(e){editDraft=previous;toast(e.message);render();}});
 document.querySelectorAll('[data-canvas]').forEach(input=>input.onchange=()=>{const key=input.dataset.canvas,old=editDraft[key];editDraft[key]=Number(input.value);try{validateLayout(editDraft,state.robots);render();}catch(e){editDraft[key]=old;toast('크기가 너무 작거나 요소가 작업장 경계를 벗어납니다.');render();}});
 document.querySelectorAll('[data-handle]').forEach(handle=>{
  handle.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;e.preventDefault();const type=handle.dataset.handle,id=handle.dataset.id;editSelection={type,id};if(e.key.startsWith('Arrow')){const o=selectedObject(),step=e.shiftKey?1:8;moveLayoutObject(editDraft,type,id,o.x+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),o.y+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0),moveWithRobots);}render();const target=[...document.querySelectorAll('[data-handle]')].find(el=>el.dataset.handle===type&&el.dataset.id===id);target?.focus();};
  handle.onpointerdown=e=>{if(!e.target.closest('[data-resize]'))startObjectDrag(e,handle,false);};
 });
 document.querySelectorAll('[data-object]:not([data-handle])').forEach(el=>{el.onpointerdown=e=>{if(e.target.closest('[data-handle],[data-resize]'))return;startObjectDrag(e,el,false);};});
 document.querySelectorAll('[data-resize]').forEach(handle=>handle.onpointerdown=e=>startObjectDrag(e,handle,true));
}
function startObjectDrag(e,handle,resize){
 if(e.button!==0)return;e.preventDefault();e.stopPropagation();
 const type=resize?(handle.dataset.resizeType||'area'):handle.dataset.handle||handle.dataset.object,id=resize?handle.dataset.resize:handle.dataset.id||handle.dataset.objectId;
 editSelection={type,id};const o=selectedObject(),el=handle.closest('[data-object]'),scale=Number($('#floorCanvas').dataset.scale),snapshot=structuredClone(editDraft),start={x:o.x,y:o.y,w:o.w,h:o.h,mx:e.clientX,my:e.clientY},direction=handle.dataset.direction||'se';
 handle.setPointerCapture(e.pointerId);document.querySelectorAll('.object-selected').forEach(n=>n.classList.remove('object-selected'));el.classList.add('object-selected');
 const onMove=ev=>{const dx=(ev.clientX-start.mx)/scale,dy=(ev.clientY-start.my)/scale;
  if(o.kind==='divider'){
   const original=snapshot.areas.find(a=>a.id===id);
   if(resize){
     const x=direction==='start'?'x':'x2',y=direction==='start'?'y':'y2';
     const next={...original,
       [x]:Math.max(0,Math.min(editDraft.width,original[x]+dx)),
       [y]:Math.max(0,Math.min(editDraft.height,original[y]+dy))};
     if(geometry(next).length<40)return;
     Object.assign(o,next);
   }else moveLayoutObject(editDraft,type,id,start.x+dx,start.y+dy);
   el.style.cssText=lineStyle(o);
   const shape=geometry(o);
   if($('#lineAngle')){
     $('#lineAngle').value=+shape.angle.toFixed(2);
     $('#lineLength').value=+shape.length.toFixed(2);
   }
   return;
  }else if(resize){const minW=type==='inspection'?180:o.kind==='wall'?3:80,minH=type==='inspection'?100:o.kind==='wall'?3:60;let left=start.x,right=start.x+start.w,top=start.y,bottom=start.y+start.h;
   if(direction.includes('w'))left=Math.max(0,Math.min(right-minW,Math.round((start.x+dx)/8)*8));else right=Math.min(editDraft.width,Math.max(left+minW,Math.round((start.x+start.w+dx)/8)*8));
   if(direction.includes('n'))top=Math.max(0,Math.min(bottom-minH,Math.round((start.y+dy)/8)*8));else bottom=Math.min(editDraft.height,Math.max(top+minH,Math.round((start.y+start.h+dy)/8)*8));
   Object.assign(o,{x:left,y:top,w:right-left,h:bottom-top});el.style.width=o.w+'px';el.style.height=o.h+'px';
  }else{const draft=structuredClone(snapshot);moveLayoutObject(draft,type,id,Math.round((start.x+dx)/8)*8,Math.round((start.y+dy)/8)*8,moveWithRobots);editDraft=draft;const moved=selectedObject();Object.assign(o,moved);for(const node of document.querySelectorAll('[data-object="robot"]')){const p=editDraft.robots[node.dataset.objectId];node.style.left=p.x+'px';node.style.top=p.y+'px';}}
  const moved=selectedObject();el.style.left=moved.x+'px';el.style.top=moved.y+'px';
 };
 const finish=()=>{const viewport=$('#floorViewport'),scroll={x:viewport.scrollLeft,y:viewport.scrollTop};handle.removeEventListener('pointermove',onMove);handle.removeEventListener('pointerup',finish);handle.removeEventListener('pointercancel',cancel);render();$('#floorViewport').scrollTo(scroll.x,scroll.y);};
 const cancel=()=>{editDraft=snapshot;finish();};handle.addEventListener('pointermove',onMove);handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',cancel);
}

render();refresh();

function draftState(){
  return syncLayoutLibrary({...editLibrary,layout:structuredClone(editDraft)});
}
function showDraft(next){
  validate(next);
  editLibrary=next;
  editDraft=getLayout(next);
  editSelection=null;
  zoom=null;
  render();
}
function layoutManager(){
  const library=layoutLibrary(editDraft?editLibrary:state);
  return `<div class="layout-selector toolbar-layout-selector">
    <select id="layoutSelect" aria-label="배치도 선택">${library.items.map(item=>`<option value="${esc(item.id)}" ${item.id===library.activeId?'selected':''}>${esc(item.name)}</option>`).join('')}</select>
  </div>`;
}
function layoutNameDialog(title,initial,description){return new Promise(resolve=>{const d=document.createElement('dialog');d.className='confirm-dialog';d.innerHTML=`<form><h2>${esc(title)}</h2><p>${esc(description)}</p><label class="layout-name-field">배치도 이름<input name="layoutName" aria-label="배치도 이름" maxlength="60" required value="${esc(initial)}" autocomplete="off"></label><div class="dialog-actions"><button type="button" class="cancel-name">취소</button><button type="submit" class="primary">확인</button></div></form>`;let value=null;d.querySelector('.cancel-name').onclick=()=>d.close();d.querySelector('form').onsubmit=e=>{e.preventDefault();const input=d.querySelector('input'),name=input.value.trim();if(!name){input.setCustomValidity('이름을 입력하세요.');input.reportValidity();return;}value=name;d.close();};d.querySelector('input').oninput=e=>e.target.setCustomValidity('');d.addEventListener('close',()=>{d.remove();resolve(value);},{once:true});document.body.append(d);d.showModal();d.querySelector('input').select();});}
function bindLayoutManager(){
  $('#layoutSelect')?.addEventListener('change',async e=>{
    try{
      if(editDraft) return showDraft(switchLayout(draftState(),e.target.value));
      if(await save(switchLayout(state,e.target.value))){
        zoom=null;
        toast('배치도를 전환했습니다.');
      }
      render();
    }catch(err){toast(err.message);render();}
  });
  if(!editDraft)return;
  const current=()=>editLibrary.layouts.find(item=>item.id===editLibrary.activeLayoutId);
  const create=async copy=>{
    if(busy)return;
    if(editLibrary.layouts.length>=30)return toast('배치도는 최대 30개까지 저장할 수 있습니다.');
    const name=await layoutNameDialog(copy?'배치도 복제':'새 배치도 추가',copy?current().name+' 복사':'새 작업장',
      copy?'현재 작업장 크기와 로봇 위치를 복사합니다.':'등록된 로봇을 기본 위치에 놓습니다.');
    if(name===null)return;
    try{showDraft(addLayout(draftState(),crypto.randomUUID(),name,copy));}catch(err){toast(err.message);}
  };
  $('#addLayout').onclick=()=>create(false);
  $('#copyLayout').onclick=()=>create(true);
  $('#renameLayout').onclick=async()=>{
    const name=await layoutNameDialog('배치도 이름 변경',current().name,'배치도 목록에 표시할 이름을 입력하세요.');
    if(name===null)return;
    try{
      const next=draftState();
      next.layouts.find(item=>item.id===next.activeLayoutId).name=name;
      showDraft(next);
    }catch(err){toast(err.message);}
  };
  $('#deleteLayout').onclick=async()=>{
    if(!await askConfirm(`‘${current().name}’ 배치도를 삭제할까요? 인원 명단, 로봇 등록, 조 편성은 유지됩니다.`))return;
    try{showDraft(deleteLayout(draftState(),current().id));}catch(err){toast(err.message);}
  };
}
