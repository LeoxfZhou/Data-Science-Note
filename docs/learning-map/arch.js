// Owns only the architecture canvas; app.js owns top-level navigation and search.
window.ArchitectureMap = (() => {
  'use strict';
  const D = window.ARCHMAP, nodes = new Map(D.nodes.map(n => [n.id,n]));
  const $ = s => document.querySelector(s);
  const element = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const svgElement = (tag, attrs) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) e.setAttribute(k,v);
    return e;
  };
  let wrap, stage, panel, pz, selected = null, preset = D.presets[0], initialized = false;
  let moved = false, down = null;
  const cards = new Map(), paths = [];
  const W = D.card.width, H = D.card.height;
  function pathFor(e) {
    const a = nodes.get(e.from), b = nodes.get(e.to);
    if (e.via?.x) {
      const x = e.via.x;
      return `M${a.x+W},${a.y+H/2} H${x} V${b.y+H/2} H${b.x+W+3}`;
    }
    if (e.via?.y) {
      const y = e.via.y;
      const ay = y < a.y ? a.y : a.y+H, by = y < b.y ? b.y-3 : b.y+H+3;
      return `M${a.x+W/2},${ay} V${y} H${b.x+W/2} V${by}`;
    }
    if (a.y === b.y) return `M${a.x+W},${a.y+H/2} H${b.x-3}`;
    return `M${a.x+W/2},${a.y} V${b.y+H+3}`;
  }
  function init() {
    if (initialized) return;
    initialized = true;
    wrap = $('#arch-wrap'); stage = $('#arch-stage'); panel = $('#panel');
    Object.assign(stage.style,{width:`${D.width}px`,height:`${D.height}px`});
    for (const [title,top,height] of [['线一 · 用户请求数据流',16,690],['线二 · 研发构建与运维流（开发者通道）',724,274]]) {
      const lane = element('section',null,'arch-lane');
      Object.assign(lane.style,{top:`${top}px`,height:`${height}px`,width:`${D.width-16}px`});
      lane.append(element('h2',title)); stage.append(lane);
    }
    const svg = svgElement('svg',{width:D.width,height:D.height,class:'arch-edges','aria-hidden':'true'});
    const defs = svgElement('defs',{});
    const marker = svgElement('marker',{id:'arch-arrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto-start-reverse'});
    marker.append(svgElement('path',{d:'M0 1L10 5L0 9z',fill:'context-stroke'})); defs.append(marker); svg.append(defs);
    D.edges.forEach(e => {
      const p = svgElement('path',{d:pathFor(e),class:`arch-edge ${e.kind}`,'marker-end':'url(#arch-arrow)'});
      p.dataset.from=e.from; p.dataset.to=e.to;
      const title = svgElement('title',{}); title.textContent=e.label; p.append(title);
      svg.append(p); paths.push({e,p});
    });
    stage.append(svg);
    D.nodes.forEach(n => {
      const c = element('button',null,'arch-card'); c.type='button'; c.dataset.id=n.id;
      Object.assign(c.style,{left:`${n.x}px`,top:`${n.y}px`,width:`${W}px`,height:`${H}px`});
      c.append(element('span',n.alias,'arch-alias'),element('strong',n.name),element('span',n.desc,'arch-desc'));
      const tags=element('span',null,'arch-tags');
      n.choices.slice(0,3).forEach(t=>tags.append(element('span',t.name,'arch-tag')));
      c.append(tags,element('span',null,'arch-badge'));
      c.addEventListener('click',e=>{if(e.detail===0 || !moved)select(n.id);});
      c.addEventListener('focus',()=>{if(!wrap.hidden)center(n.id,false);});
      cards.set(n.id,c); stage.append(c);
    });
    pz=Panzoom(stage,{minScale:0.08,maxScale:2,step:0.2,canvas:true,cursor:''});
    wrap.addEventListener('wheel',e=>{e.preventDefault();pz.zoomWithWheel(e);},{passive:false});
    wrap.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];moved=false;},true);
    wrap.addEventListener('pointermove',e=>{if(down && Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)moved=true;},true);
    wrap.addEventListener('pointerup',()=>{down=null;},true);
    wrap.addEventListener('pointercancel',()=>{down=null;},true);
    wrap.addEventListener('click',e=>{
      if(!e.target.closest('.arch-card, .zoom-ctl') && !moved && selected)close();
    });
    wrap.addEventListener('scroll',()=>{wrap.scrollLeft=0;wrap.scrollTop=0;});
    $('#arch-zoom-in').onclick=()=>pz.zoomIn(); $('#arch-zoom-out').onclick=()=>pz.zoomOut();
    new ResizeObserver(()=>{if(!wrap.hidden){if(selected)center(selected,false);else fit();}}).observe(wrap);
    paint();
  }
  function panTo(x,y,px,py) {
    const s=pz.getScale();
    pz.pan((x-D.width/2)/s+D.width/2-px,(y-D.height/2)/s+D.height/2-py,{force:true,animate:false});
  }
  function fit() {
    if(!pz || wrap.hidden)return;
    const r=wrap.getBoundingClientRect();
    pz.zoom(Math.max(0.08,Math.min(1,(r.width-32)/D.width,(r.height-24)/D.height)),{force:true,animate:false});
    panTo(r.width/2,r.height/2,D.width/2,D.height/2);
  }
  function center(id,readable=true) {
    const n=nodes.get(id), r=wrap.getBoundingClientRect();
    if(readable)pz.zoom(Math.max(pz.getScale(),Math.min(1,(r.width-40)/W)),{force:true,animate:false});
    // On phones the shared detail panel overlays the lower canvas.
    const availableHeight=matchMedia('(max-width:900px)').matches && !panel.hidden ? Math.max(80,r.height-panel.getBoundingClientRect().height) : r.height;
    panTo(r.width/2,availableHeight/2,n.x+W/2,n.y+H/2);
  }
  function paint() {
    const adjacent=new Set(selected?[selected]:[]);
    D.edges.forEach(e=>{if(e.from===selected)adjacent.add(e.to);if(e.to===selected)adjacent.add(e.from);});
    for(const [id,c] of cards) {
      const role=preset.roles[id];
      c.classList.toggle('is-muted',!!role);
      c.classList.toggle('is-selected',id===selected);
      c.classList.toggle('is-neighbor',!!selected && id!==selected && adjacent.has(id));
      c.classList.toggle('is-emphasis',!!preset.emphasis?.includes(id));
      c.setAttribute('aria-pressed',String(id===selected));
      c.querySelector('.arch-badge').textContent=role?.[0] || '';
      c.querySelector('.arch-badge').hidden=!role;
    }
    paths.forEach(({e,p})=>{
      p.classList.toggle('is-active',e.from===selected || e.to===selected);
      p.classList.toggle('is-muted',!!selected ? e.from!==selected && e.to!==selected : !!preset.roles[e.from] || !!preset.roles[e.to]);
    });
  }
  function close() {
    const old=selected; selected=null; panel.hidden=true;paint();
    if(old)cards.get(old).focus({preventScroll:true});
  }
  function renderPanel() {
    const n=nodes.get(selected); panel.hidden=false;panel.replaceChildren();panel.scrollTop=0;
    panel.setAttribute('aria-label','架构节点详情');
    const closeButton=element('button','← 返回架构图','btn');closeButton.onclick=close;
    panel.append(closeButton,element('h2',`${n.alias} · ${n.name}`),element('p',`${n.lane==='request'?'线一 · 用户请求数据流':'线二 · 研发构建与运维流'} · ${n.en}`,'arch-meta'),element('p',`当前场景：${preset.name}。${preset.roles[n.id]?.[1] || (preset.emphasis?.includes(n.id)?'本场景的重点环节。':'保留此职责，按业务规模选择具体实现。')}`));
    panel.append(element('h3','流转定位'),element('p',n.desc));
    for(const [direction,title] of [['in','上游输入'],['out','下游去向']]) {
      panel.append(element('h4',title));
      const edges=D.edges.filter(e=>direction==='in'?e.to===n.id:e.from===n.id);
      if(!edges.length)panel.append(element('p',direction==='in'?'起点：用户操作或开发者变更。':'当前图未继续展开；结果由调用方消费。'));
      for(const e of edges){const id=direction==='in'?e.from:e.to;const b=element('button',`${nodes.get(id).name} · ${e.label}`,'topic-link');b.onclick=()=>select(id);panel.append(b);}
    }
    panel.append(element('h3','极简 / 个人项目能否省略'),element('p',`${n.simple[0]}：${n.simple[1]}`));
    panel.append(element('h3','技术栈选型对比'));
    n.choices.forEach(t=>{
      const section=element('section',null,'arch-choice');
      const heading=element('h4',t.name);heading.append(element('span',t.tier,'chip'));
      section.append(heading,element('p',`适用：${t.use}`),element('p',`Pros · 优势：${t.pros}`),element('p',`Cons · 局限 / 常见坑：${t.cons}`)); panel.append(section);
    });
    panel.append(element('h3','排障速查'),element('pre',n.debug,'arch-debug'),element('h3','关联笔记'));
    const skills=new Map(window.SKILLTREE.skills.map(s=>[s.id,s])), seen=new Set();
    for(const id of n.skillIds) {
      const skill=skills.get(id);
      for(const note of skill?.notes || []) {
        const override=n.noteOverrides?.[id];
        if(override && !override.includes(note.title) || seen.has(note.url))continue;
        seen.add(note.url);
        const link=element('a',note.title);link.href=note.url;link.target='_blank';link.rel='noopener noreferrer';
        panel.append(link,element('p',`${skill.name} · ${note.scope || '主题笔记'}`,'arch-meta'));
      }
    }
    if(!seen.size)panel.append(element('p','暂无对应知识笔记，可先参考上方技术选型'));
    const sources=element('details',null,'arch-sources');sources.append(element('summary','平台能力参考'));
    D.sources.forEach(s=>{const p=element('p'),a=element('a',s.title);a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);sources.append(p);});panel.append(sources);
  }
  function select(id) {
    if(!nodes.has(id))return;
    selected=id;renderPanel();paint();center(id);
  }
  return {
    init,fit,close,select,
    // Panzoom schedules its initial pan in a timer; place only after that reset.
    show(){init(); if(selected)renderPanel();else panel.hidden=true; setTimeout(()=>{if(!wrap.hidden)selected?center(selected,false):fit();},0);},
    setPreset(id){preset=D.presets.find(p=>p.id===id)||D.presets[0];paint();if(selected)renderPanel();},
    getNote:()=>preset.note,
    search(q){return D.nodes.filter(n=>[n.name,n.alias,n.en,n.desc,...n.choices.map(t=>t.name)].join(' ').toLowerCase().includes(q));}
  };
})();
