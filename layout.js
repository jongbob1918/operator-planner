export const ROBOT_W=200,ROBOT_H=216;
export function defaultLayout(robots=[]){
 const areas=[
  {id:'area-d',label:'D 구역',note:'',kind:'room',x:32,y:300,w:190,h:400},
  {id:'area-c',label:'C 구역',note:'',kind:'room',x:256,y:300,w:190,h:400},
  {id:'area-e',label:'E 구역',note:'',kind:'room',x:480,y:60,w:370,h:250},
  {id:'area-b',label:'B 구역',note:'BGF',kind:'room',x:480,y:400,w:370,h:250},
  {id:'area-a',label:'A 구역',note:'가정환경',kind:'room',x:888,y:200,w:232,h:500},
  {id:'partition-1',label:'파티션',note:'',kind:'wall',x:238,y:300,w:3,h:400},
  {id:'partition-2',label:'파티션',note:'',kind:'wall',x:480,y:354,w:370,h:3},
  {id:'entrance',label:'입구',note:'',kind:'entrance',x:1150,y:300,w:32,h:240}
 ];
 const slots={'1085':{x:50,y:350},'1107':{x:50,y:530},'1063':{x:274,y:350},'1106':{x:274,y:530},'1050':{x:500,y:112},'1110':{x:676,y:112},'1044':{x:500,y:452},'1109':{x:676,y:452},'1018':{x:927,y:258},'1022':{x:927,y:460}};
 const positions={};let unknown=0;
 for(const r of robots){if(slots[r.serial])positions[r.id]=slots[r.serial];else{positions[r.id]={x:32+(unknown%5)*224,y:810+Math.floor(unknown/5)*240};unknown++;}}
 return {version:1,width:1200,height:Math.max(760,unknown?810+Math.ceil(unknown/5)*240:760),areas,robots:positions,inspection:{x:32,y:60,w:380,h:175}};
}
function crossesCard(line,x,y){
 // Intersect the finite segment with the card's horizontal and vertical ranges.
 let start=0,end=1;
 for(const [a,b,min,max] of [[line.x,line.x2,x-5,x+ROBOT_W+5],[line.y,line.y2,y-5,y+ROBOT_H+5]]){
   if(a===b){if(a<min||a>max)return false;continue;}
   const t=(min-a)/(b-a),u=(max-a)/(b-a);
   start=Math.max(start,Math.min(t,u));
   end=Math.min(end,Math.max(t,u));
 }
 return start<=end;
}
export function getLayout(s){if(!s.layout)return defaultLayout(s.robots);const l=structuredClone(s.layout);
 for(const a of l.areas){
   if(a.kind!=='divider'||a.x2!==undefined||a.y2!==undefined)continue;
   if(a.h===3){a.y+=1.5;a.x2=a.x+a.w;a.y2=a.y;}
   else if(a.w===3){a.x+=1.5;a.y2=a.y+a.h;a.x2=a.x;}
   delete a.w;delete a.h;
 }
 const ids=new Set(s.robots.map(r=>r.id));for(const id of Object.keys(l.robots))if(!ids.has(id))delete l.robots[id];for(const robot of s.robots){
   if(l.robots[robot.id])continue;
   const occupied=Object.values(l.robots);
   // Search existing gaps before extending the workspace by a single row.
   const lines=l.areas.filter(a=>a.kind==='divider');
   const xs=[24,...lines.map(a=>Math.ceil(Math.max(a.x,a.x2))+12),...occupied.map(p=>p.x+ROBOT_W+20)].sort((a,b)=>a-b);
   const ys=[24,...lines.map(a=>Math.ceil(Math.max(a.y,a.y2))+12),...occupied.map(p=>p.y+ROBOT_H+20)].sort((a,b)=>a-b);
   let slot,fallback;
   rows: for(const y of ys){
     if(fallback && y+ROBOT_H>l.height)break;
     for(const x of xs){
       if(x+ROBOT_W>l.width)break;
       if(occupied.some(p=>Math.abs(p.x-x)<ROBOT_W+12&&Math.abs(p.y-y)<ROBOT_H+12))continue;
       fallback??={x,y};
       if(lines.some(line=>crossesCard(line,x,y)))continue;
       slot={x,y};
       break rows;
     }
   }
   slot??=fallback;
   l.robots[robot.id]=slot;
   if(slot.y+ROBOT_H>l.height)l.height=slot.y+ROBOT_H+16;
 }
 for(const p of Object.values(l.robots)){p.x=Math.max(0,Math.min(l.width-ROBOT_W,p.x));p.y=Math.max(0,Math.min(l.height-ROBOT_H,p.y));}return l;}
export function validateLayout(l,robots){if(l===undefined)return;const num=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
 if(!l||l.version!==1||!num(l.width,800,4000)||!num(l.height,600,6000)||!Array.isArray(l.areas)||l.areas.length>100||!l.robots||typeof l.robots!=='object'||Array.isArray(l.robots))throw Error('작업공간 형식을 확인하세요.');
 const rect=(r,minW=1,minH=1)=>r&&num(r.x,0,l.width)&&num(r.y,0,l.height)&&num(r.w,minW,l.width)&&num(r.h,minH,l.height)&&r.x+r.w<=l.width&&r.y+r.h<=l.height;
 const ids=new Set();for(const a of l.areas){if(typeof a.id!=='string'||ids.has(a.id)||!['room','wall','entrance','divider'].includes(a.kind)||typeof a.label!=='string'||!a.label.trim()||a.label.length>60||typeof a.note!=='string'||a.note.length>80)throw Error('구역 정보를 확인하세요.');
 if(a.kind==='divider' && (a.x2!==undefined||a.y2!==undefined)){
   if(!num(a.x,0,l.width)||!num(a.y,0,l.height)||!num(a.x2,0,l.width)||!num(a.y2,0,l.height)||Math.hypot(a.x2-a.x,a.y2-a.y)<39.999999)throw Error('구분선을 작업장 안에 길이 40 이상으로 놓으세요.');
 }else if(!rect(a)||(a.kind==='divider'&&!((a.w===3 && a.h>=40)||(a.h===3 && a.w>=40))))throw Error('구역 위치 또는 크기를 확인하세요.');
 ids.add(a.id);}
 const robotIds=new Set(robots.map(r=>r.id));for(const [id,p]of Object.entries(l.robots)){if(!robotIds.has(id)||!p||!num(p.x,0,l.width-ROBOT_W)||!num(p.y,0,l.height-ROBOT_H))throw Error('로봇 위치가 작업공간을 벗어났습니다.');}
 if(!rect(l.inspection,180,100))throw Error('검수 공간 위치를 확인하세요.');
}

export function moveLayoutObject(layout,type,id,x,y,carry=true){
 const obj=type==='robot'?layout.robots[id]:type==='inspection'?layout.inspection:layout.areas.find(a=>a.id===id);
 if(!obj)return;
 if(type==='area' && obj.kind==='divider' && obj.x2!==undefined){
   const dx=obj.x2-obj.x,dy=obj.y2-obj.y;
   obj.x=Math.max(0,-dx,Math.min(x,layout.width,layout.width-dx));
   obj.y=Math.max(0,-dy,Math.min(y,layout.height,layout.height-dy));
   obj.x2=Math.min(layout.width,obj.x+dx);
   obj.y2=Math.min(layout.height,obj.y+dy);
   return;
 }
 const w=type==='robot'?ROBOT_W:obj.w,h=type==='robot'?ROBOT_H:obj.h;
 const children=type==='area'&&obj.kind==='room'&&carry?Object.values(layout.robots).filter(p=>p.x+ROBOT_W/2>=obj.x&&p.x+ROBOT_W/2<=obj.x+obj.w&&p.y+ROBOT_H/2>=obj.y&&p.y+ROBOT_H/2<=obj.y+obj.h):[];
 let dx=x-obj.x,dy=y-obj.y,minX=-obj.x,maxX=layout.width-obj.x-w,minY=-obj.y,maxY=layout.height-obj.y-h;
 for(const p of children){minX=Math.max(minX,-p.x);maxX=Math.min(maxX,layout.width-p.x-ROBOT_W);minY=Math.max(minY,-p.y);maxY=Math.min(maxY,layout.height-p.y-ROBOT_H);}
 dx=Math.max(minX,Math.min(maxX,dx));dy=Math.max(minY,Math.min(maxY,dy));obj.x+=dx;obj.y+=dy;for(const p of children){p.x+=dx;p.y+=dy;}
}

export function layoutLibrary(s){
 if(!s.layouts)return {activeId:'main',items:[{id:'main',name:'메인 작업장',layout:getLayout(s)}]};
 const items=structuredClone(s.layouts).map(item=>({...item,layout:getLayout({...s,layout:item.layout})})),activeId=s.activeLayoutId;
 const active=items.find(item=>item.id===activeId);
 if(active)active.layout=getLayout(s);
 return {activeId,items};
}
export function syncLayoutLibrary(s){const library=layoutLibrary(s);s.layouts=library.items;s.activeLayoutId=library.activeId;s.layout=structuredClone(library.items.find(item=>item.id===library.activeId).layout);return s;}
export function validateLayoutLibrary(s){
 if(s.layouts===undefined){if(s.activeLayoutId!==undefined)throw Error('선택된 배치도를 확인하세요.');return;}
 if(!Array.isArray(s.layouts)||!s.layouts.length||s.layouts.length>30)throw Error('배치도는 1개 이상, 최대 30개까지 저장할 수 있습니다.');
 const ids=new Set(),names=new Set();for(const item of s.layouts){if(!item||typeof item.id!=='string'||!item.id||item.id.length>100||ids.has(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>60||names.has(item.name.trim()))throw Error('배치도 이름은 비어 있거나 중복될 수 없습니다.');ids.add(item.id);names.add(item.name.trim());if(!item.layout)throw Error('배치도 내용이 없습니다.');validateLayout(item.layout,s.robots);}
 if(!ids.has(s.activeLayoutId))throw Error('선택된 배치도를 찾을 수 없습니다.');
}
export function blankLayout(robots){const positions={};robots.forEach((r,i)=>positions[r.id]={x:32+(i%5)*224,y:280+Math.floor(i/5)*240});return {version:1,width:1200,height:Math.max(760,310+Math.ceil(robots.length/5)*240),areas:[],robots:positions,inspection:{x:32,y:60,w:380,h:175}};}
export function addLayout(s,id,name,copy=false){const n=syncLayoutLibrary(structuredClone(s));name=name.trim();if(n.layouts.some(item=>item.name===name))throw Error('같은 이름의 배치도가 있습니다.');const layout=copy?getLayout(n):blankLayout(n.robots);n.layouts.push({id,name,layout});n.activeLayoutId=id;n.layout=structuredClone(layout);validateLayoutLibrary(n);return n;}
export function switchLayout(s,id){const n=syncLayoutLibrary(structuredClone(s)),target=n.layouts.find(item=>item.id===id);if(!target)throw Error('배치도를 찾을 수 없습니다.');n.activeLayoutId=id;n.layout=getLayout({...n,layout:target.layout});return syncLayoutLibrary(n);}
export function deleteLayout(s,id){const n=syncLayoutLibrary(structuredClone(s));if(n.layouts.length<=1)throw Error('최소 한 개의 배치도는 남겨두어야 합니다.');if(!n.layouts.some(item=>item.id===id))throw Error('배치도를 찾을 수 없습니다.');n.layouts=n.layouts.filter(item=>item.id!==id);if(n.activeLayoutId===id){n.activeLayoutId=n.layouts[0].id;n.layout=structuredClone(n.layouts[0].layout);}return syncLayoutLibrary(n);}
