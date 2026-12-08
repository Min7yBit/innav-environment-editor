/* InNav · December 2026 redesign layer.
   Loaded after app.js and experience.js. It restructures the editor into Draw / Connect / Check modes,
   a floor stack, a floating tool dock and a contextual selection bar. All editing, routing, validation
   and saving still run through the shared functions in app.js and experience.js. */
(()=>{
'use strict';
let rdMode='draw',rdCamera='orbit';
const prevRender=render,prevPlan=renderPlan,prevInspector=renderInspectorOnly;

const ico={
 select:'<path d="m4 4 7 16 2-7 7-2z"/>',
 pan:'<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M21 12l-3-3M21 12l-3 3M3 12l3-3M3 12l3 3M12 21l-3-3M12 21l3-3"/>',
 room:'<rect x="4" y="5" width="16" height="14"/>',
 door:'<path d="M4 20h16M6 20V6a14 14 0 0 1 14 14"/>',
 poi:'<path d="M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
 node:'<circle cx="12" cy="12" r="5"/>',
 edge:'<circle cx="5" cy="12" r="3"/><circle cx="19" cy="12" r="3"/><path d="M8 12h8"/>',
 lift:'<rect x="5" y="3" width="14" height="18" rx="1"/><path d="m9 9 3-3 3 3M9 15l3 3 3-3"/>',
 stairs:'<path d="M3 20h5v-5h5v-5h5V5h3"/>',
 escalator:'<path d="M3 19h4l10-12h4"/>',
 orbit:'<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>',
 fly:'<path d="m2 12 20-8-8 20-2-9z"/>',
 focus:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'
};
const svgIcon=(k,color='currentColor')=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ico[k]||''}</svg>`;
const toolSets={
 draw:[['select','Select','V'],['pan','Pan','H'],'|',['room','Room','R'],['door','Door','D'],'|',['lift','Lift','L'],['stairs','Stairs','S'],['escalator','Escalator','E'],'|',['poi','Destination','P']],
 connect:[['select','Select','V'],['pan','Pan','H'],'|',['node','Path node','N'],['edge','Connect nodes','C'],'|',['lift','Lift','L'],['stairs','Stairs','S'],['escalator','Escalator','E'],'|',['poi','Destination','P']]
};
const isEditing=()=>['editor','preview','validation','floors','rooms','destinations','graph'].includes(view)&&!!project();
const activeMode=()=>['preview','validation'].includes(view)?'check':(view==='graph'||rdMode==='connect')?'connect':'draw';

function objFloor(p,type,id){const list={room:p.rooms,poi:p.pois,node:p.nodes,fixture:p.fixtures||[]}[type];if(list)return list.find(x=>x.id===id)?.floorId;if(type==='edge'){const e=p.edges.find(x=>x.id===id);return p.nodes.find(n=>n.id===e?.a)?.floorId}if(type==='floor')return id;return null}

/* ---------- header ---------- */
function buildHeader(){
 const tb=$('.topbar');if(!tb||tb.dataset.rd)return;tb.dataset.rd='1';
 const brand=$('#brand');brand.innerHTML='<span class="rd-logo" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#14161B" stroke-width="2.5"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="M12 22V12M3 7l9 5 9-5"/></svg></span>';
 const title=document.createElement('div');title.className='rd-title';
 const line=document.createElement('div');line.className='rd-title-line';line.append($('#crumbProject'),$('#crumbBuilding'),$('#editTag'));
 title.append(line,$('#saveStatus'));
 const modes=document.createElement('div');modes.className='rd-modes';modes.setAttribute('role','tablist');modes.setAttribute('aria-label','Editor mode');
 modes.innerHTML='<button role="tab" data-rd="mode" data-rd-id="draw">Draw</button><button role="tab" data-rd="mode" data-rd-id="connect">Connect</button>';
 const check=$('#previewBtn');check.className='';check.setAttribute('role','tab');check.dataset.exAction='preview-route';check.innerHTML='Check <span class="rd-badge" id="rdCheckBadge" hidden></span>';check.title='Check: issues and route testing';modes.append(check);
 const right=document.createElement('div');right.className='rd-actions';
 $('#saveBtn').innerHTML='Save';$('#exportBtn').innerHTML='Export JSON';$('#modelBtn').innerHTML='Import model';
 right.append($('#undoBtn'),$('#redoBtn'),$('#modelBtn'),$('#validateBtn'),$('#saveBtn'),$('#exportBtn'));
 const sp=()=>{const s=document.createElement('div');s.className='rd-spacer';return s};
 tb.replaceChildren(brand,title,sp(),modes,sp(),right);
}
function updateHeader(){
 document.body.classList.toggle('rd-has-project',isEditing());
 const mode=activeMode();
 $$('.rd-modes [role=tab]').forEach(b=>{const m=b.id==='previewBtn'?'check':b.dataset.rdId;b.classList.toggle('active',m===mode);b.setAttribute('aria-selected',m===mode)});
 const badge=$('#rdCheckBadge'),p=project();
 if(badge&&p){const n=validate(p).filter(i=>i.level==='error'||i.level==='warning').length;badge.hidden=!n;badge.textContent=n;badge.classList.toggle('err',validate(p).some(i=>i.level==='error'))}
 const st=$('#saveStatus');if(st)st.classList.toggle('dirty',dirty);
}

/* ---------- left pane ---------- */
function floorStack(p){
 const floors=[...p.floors].sort((a,b)=>b.number-a.number);
 const has=(f,t)=>p.nodes.some(n=>n.floorId===f.id&&n.type===t);
 const span=t=>{const idx=floors.map((f,i)=>has(f,t)?i:-1).filter(i=>i>=0);return idx.length>1?[Math.min(...idx),Math.max(...idx)]:null};
 const lift=span('lift'),stair=span('stairs'),row=33;
 const line=(s,cls,left)=>s?`<span class="rd-shaft ${cls}" style="left:${left}px;top:${s[0]*row+8}px;height:${(s[1]-s[0])*row+12}px" aria-hidden="true"></span>`:'';
 return `<div class="rd-sec-head"><span class="rd-lbl">Floor stack · ${p.floors.length}</span><button class="rd-mini" data-action="add-floor">+ Floor</button></div>
 <div class="rd-stack" role="list">${line(lift,'lift',4)}${line(stair,'stairs',11)}${floors.map(f=>{const l=p.nodes.filter(n=>n.floorId===f.id&&n.type==='lift').length,s=p.nodes.filter(n=>n.floorId===f.id&&n.type==='stairs').length;return `<button role="listitem" class="rd-slab ${f.id===floorId?'active':''} ${f.visible===false?'hidden-floor':''}" data-action="select" data-id="floor:${esc(f.id)}" title="${esc(f.name)} · ${l} lift / ${s} stair links"><span>${esc(f.name)}${f.id===floorId?' · editing':''}</span><span class="rd-mono">${Number(f.elevation).toFixed(1)}</span></button>`}).join('')}</div>
 <div class="rd-note">${lift?'<span class="rd-key lift"></span>Lifts':''}${stair?' <span class="rd-key stairs"></span>Stairs':''}${lift||stair?' · lines show floors they connect':'No lifts or stairs linked yet'}</div>`;
}
function outline(p){
 const rooms=p.rooms.filter(r=>r.floorId===floorId),pois=p.pois.filter(x=>x.floorId===floorId),fx=(p.fixtures||[]).filter(x=>x.floorId===floorId),nodes=p.nodes.filter(n=>n.floorId===floorId);
 const issues=new Set(validate(p).filter(i=>i.level!=='success'&&i.id).map(i=>i.id));
 const item=(act,key,label,id,sub)=>`<button class="rd-item ${selection?.id===id?'active':''}" ${act==='fixture'?`data-rd="select-fixture" data-rd-id="${esc(id)}"`:`data-action="select" data-id="${key}:${esc(id)}"`}><span>${esc(label)}</span>${issues.has(id)?'<span class="rd-warn" aria-label="Has an issue">▲</span>':sub?`<small>${esc(sub)}</small>`:''}</button>`;
 const group=(name,list)=>`<details class="rd-group" open><summary>${name} · ${list.length}</summary>${list.join('')||'<div class="rd-empty">None on this floor</div>'}</details>`;
 return `<div class="rd-sec-head"><span class="rd-lbl">On this floor</span><span class="rd-note-inline">${esc(floor()?.name||'')}</span></div><div class="rd-outline">
 ${group('Rooms',rooms.map(r=>item('room','room',r.name,r.id,r.type)))}
 ${group('Destinations',pois.map(x=>item('poi','poi',x.name,x.id,x.category)))}
 ${group('Doors &amp; connectors',fx.map(x=>item('fixture','fixture',x.name,x.id,x.type)))}
 <div class="rd-group-line">${nodes.length} path nodes · <button class="rd-link" data-rd="mode" data-rd-id="connect">edit in Connect</button></div></div>`;
}
function checkPane(p){
 const all=validate(p),errs=all.filter(i=>i.level==='error'),warns=all.filter(i=>i.level==='warning'),ok=all.filter(i=>i.level==='success').length;
 const fl=i=>i.type&&i.id?objFloor(p,i.type,i.id):null;
 const row=(i,n)=>{const f=fl(i);const attrs=i.type&&i.id?`data-action="fix-issue" data-id="${esc(i.type)}:${esc(i.id)}"`:'';return `<${attrs?'button':'div'} class="rd-issue ${i.level}" ${attrs}><span class="rd-num">${n}</span><span><b>${esc(i.message)}</b><small>${f?esc(fName(f)):'Whole building'}${attrs?' · show in Draw':''}</small></span></${attrs?'button':'div'}>`};
 const list=[...errs,...warns];
 const health=[...p.floors].sort((a,b)=>b.number-a.number).map(f=>{const e=errs.filter(i=>fl(i)===f.id).length,w=warns.filter(i=>fl(i)===f.id).length;return `<div class="rd-health ${f.id===floorId?'cur':''}"><span>${esc(f.name)}</span><span>${e?`<b class="e">● ${e}</b> `:''}${w?`<b class="w">▲ ${w}</b>`:''}${!e&&!w?'<b class="o">✓ clear</b>':''}</span></div>`}).join('');
 return `<div class="rd-sec-head"><span class="rd-lbl">Checks · this building</span><button class="rd-mini" data-rd="validation">Report</button></div>
 <div class="rd-counts"><span class="e">● ${errs.length} error${errs.length===1?'':'s'}</span><span class="w">▲ ${warns.length} warn</span><span class="o">✓ ${ok||(!list.length?1:0)} ok</span></div>
 <div class="rd-issues">${list.slice(0,40).map((i,n)=>row(i,n+1)).join('')||'<div class="rd-empty big">No errors or warnings. Routes can be tested on the right.</div>'}${list.length>40?`<div class="rd-empty">+ ${list.length-40} more in the full report</div>`:''}</div>
 <div class="rd-sec-head"><span class="rd-lbl">Floor health</span></div><div class="rd-healthlist">${health}</div>
 <button class="rd-mini wide" data-action="clear-route">Reset route</button>`;
}

/* ---------- canvas overlays ---------- */
function canvasChrome(){
 const host=$('#canvasHost');if(!host)return;
 const p=project();
 const preview=view==='preview';
 const vs=document.createElement('div');vs.className='rd-viewswitch';vs.setAttribute('role','group');vs.setAttribute('aria-label','View');
 vs.innerHTML=[['2d','2D'],['3d','3D'],['stack','Stack']].map(([id,l])=>`<button data-action="view-mode" data-id="${id}" class="${viewMode===id?'active':''}" aria-pressed="${viewMode===id}">${l}</button>`).join('');
 const chips=document.createElement('div');chips.className='rd-chips';
 chips.innerHTML=`<select id="floorSelect" class="rd-floorselect" aria-label="Current floor">${[...p.floors].sort((a,b)=>b.number-a.number).map(fl=>`<option value="${esc(fl.id)}" ${fl.id===floorId?'selected':''}>${esc(fl.name)}</option>`).join('')}</select>${viewMode==='2d'?`<button class="rd-chip ${showGrid?'on':''}" data-action="toggle-grid">Grid</button><button class="rd-chip ${showGraph?'on':''}" data-action="toggle-graph">Paths</button><button class="rd-chip ${showPOI?'on':''}" data-action="toggle-poi">Destinations</button>`:''}`;
 host.append(vs);if(viewMode!=='stack')host.append(chips);
 if(viewMode==='2d'&&!preview){
  const dock=document.createElement('div');dock.className='rd-dock';dock.setAttribute('role','toolbar');dock.setAttribute('aria-label',rdMode==='connect'?'Connect tools':'Draw tools');
  dock.innerHTML=toolSets[activeMode()==='connect'?'connect':'draw'].map(t=>t==='|'?'<span class="rd-sep"></span>':`<button class="rd-tool ${tool===t[0]?'active':''}" data-action="tool" data-id="${t[0]}" aria-label="${t[1]}, ${t[2]}" title="${t[1]} (${t[2]})">${svgIcon(t[0])}<span class="rd-k">${t[2]}</span></button>`).join('');
  host.append(dock);
 }
 if(viewMode==='3d'){
  const dock=document.createElement('div');dock.className='rd-dock';dock.setAttribute('role','toolbar');dock.setAttribute('aria-label','Camera');
  dock.innerHTML=`<button class="rd-tool ${rdCamera==='orbit'?'active':''}" data-ex-action="camera" data-ex-id="orbit" title="Orbit / pivot">${svgIcon('orbit')}</button><button class="rd-tool ${rdCamera==='fly'?'active':''}" data-ex-action="camera" data-ex-id="fly" title="Free fly">${svgIcon('fly')}</button><span class="rd-sep"></span><button class="rd-tool" data-ex-action="reset-camera" title="Focus building">${svgIcon('focus')}</button>`;
  host.append(dock);
  const hint=$('.canvas-hint',host);if(hint)hint.textContent=rdCamera==='orbit'?'Drag to orbit · Shift + drag to pan · Wheel to zoom · Click a room to select':'Right-drag to look · W A S D to move · Q / E down / up · Shift to go faster';
 }
 if(viewMode==='2d'&&preview){const hint=$('.canvas-hint',host);if(hint)hint.textContent='Blue is the computed route · switch floors to see each part · use Pick on the right to choose rooms on the plan'}
}
function placeSelBar(){
 $$('.rd-selbar').forEach(x=>x.remove());
 const host=$('#canvasHost'),svg=$('#floorSvg');if(!host||!svg||!selection||view!=='editor')return;
 if(!['room','poi','node','fixture'].includes(selection.type))return;
 const el=svg.querySelector(`[data-type="${selection.type}"][data-id="${CSS.escape(selection.id)}"]`);if(!el)return;
 const o=selected();if(!o)return;
 const r=el.getBoundingClientRect(),h=host.getBoundingClientRect();
 const label=selection.type==='node'?`Path node · ${o.type}`:selection.type==='fixture'?`${o.name}`:`${o.name}`;
 const bar=document.createElement('div');bar.className='rd-selbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Selection actions');
 bar.innerHTML=`<span class="rd-sel-name">${esc(label)}</span>${['room','poi'].includes(selection.type)?'<button data-rd="route-to">Route here</button>':''}${selection.type==='fixture'&&o.type!=='door'?'<button data-rd="mode" data-rd-id="connect">Links</button>':''}<button data-rd="deselect">Done</button><button class="danger" data-action="remove" aria-label="Delete">Delete</button>`;
 host.append(bar);
 const bw=bar.offsetWidth||260;let x=r.left-h.left+r.width/2-bw/2,y=r.top-h.top-46;if(y<56)y=r.bottom-h.top+10;
 bar.style.left=Math.round(clamp(x,64,h.width-bw-12))+'px';bar.style.top=Math.round(clamp(y,56,h.height-90))+'px';
}

/* ---------- main decoration ---------- */
function decorate(){
 updateHeader();
 document.body.classList.toggle('rd-connect',view==='editor'&&activeMode()==='connect');
 document.body.classList.toggle('rd-check',view==='preview');document.body.classList.toggle('rd-3d',viewMode==='3d');
 const ed=$('.editor-layout');if(!ed)return;ed.classList.add('rd-editor');
 $('.workspace-bar')?.remove();$('.tools')?.remove();$('.design-canvas-badge')?.remove();
 const p=project(),left=$('.left-pane'),right=$('.right-pane');
 if(left)left.innerHTML=view==='preview'?checkPane(p):`${floorStack(p)}${outline(p)}`;
 if(right&&view==='editor'){const kind=selection?.type||'building';right.innerHTML=`<div class="rd-insp-head"><span class="rd-lbl">Inspector</span><small>${esc(kind==='poi'?'destination':kind)}</small></div><div id="propsInner">${inspectorHTML()}</div>`}
 if(right&&view==='preview')right.classList.add('rd-route-pane');
 canvasChrome();
 placeSelBar();
 scrollStack();
}
function scrollStack(){const st=$('.rd-stack'),act=$('.rd-slab.active');if(st&&act){const top=act.offsetTop;if(top<st.scrollTop||top>st.scrollTop+st.clientHeight-30)st.scrollTop=top-st.clientHeight/2}}
render=function(){prevRender();if(project()||view!=='splash')decorate();else updateHeader()};
renderPlan=function(){prevPlan();placeSelBar()};
renderInspectorOnly=function(){prevInspector();if(view!=='editor'||!$('.rd-editor'))return;const h=$('.rd-insp-head small');if(h){const k=selection?.type||'building';h.textContent=k==='poi'?'destination':k}const left=$('.left-pane');if(left){const sc=$('.rd-outline')?.parentElement?.scrollTop||0;left.innerHTML=`${floorStack(project())}${outline(project())}`;left.scrollTop=sc;scrollStack()}updateHeader()};

/* ---------- actions ---------- */
document.addEventListener('click',e=>{
 const cam=e.target.closest('[data-ex-action=camera]');if(cam)rdCamera=cam.dataset.exId;
 const b=e.target.closest('[data-rd]');if(!b)return;const a=b.dataset.rd,id=b.dataset.rdId;
 if(a==='mode'){if(!project())return;rdMode=id;view='editor';routePickMode=null;if(viewMode==='stack')viewMode='2d';tool='select';edgeStart=null;if(id==='connect')showGraph=true;render()}
 else if(a==='select-fixture'){selection={type:'fixture',id};const o=selected();if(o?.floorId)floorId=o.floorId;render()}
 else if(a==='deselect'){selection=null;render()}
 else if(a==='validation')setView('validation');
 else if(a==='route-to'){const s=selection;if(!s)return;routeTo=s.type==='room'?'room:'+s.id:s.id;view='preview';viewMode='2d';tool='select';routePickMode=null;const pr=project();if(!resolveRouteEndpoint(pr,routeFrom)||routeFrom===routeTo){const ent=pr.pois.find(x=>x.category==='Entrance'&&x.id!==routeTo);routeFrom=ent?.id||''}if(routeFrom&&routeTo)calculateAndRenderRoute();else render()}
});
window.addEventListener('resize',()=>placeSelBar());
buildHeader();render();
})();
