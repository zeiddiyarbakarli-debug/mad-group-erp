(function(){
var d=document,root=d.documentElement,rm=matchMedia('(prefers-reduced-motion: reduce)').matches;
/* The live database only on the live domain. Anywhere else: the development one, or none (built-in texts, form off). */
var LIVE=/(^|\.)madgroup\.tech$/.test(location.hostname);
var U=LIVE?"https://kgnqsonykmrisibnoifi.supabase.co":"[[DEV_URL]]",K=LIVE?"sb_publishable_bazJg5shJeaS-iJZADQlfA_sdmMyvII":"[[DEV_KEY]]",H={headers:{apikey:K,Authorization:"Bearer "+K}};
function $(s,r){return (r||d).querySelector(s)}
function $$(s,r){return [].slice.call((r||d).querySelectorAll(s))}
function esc(x){return String(x==null?"":x).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function P(a,b){return '<span class="ar">'+esc(a)+'</span><span class="en">'+esc(b)+'</span>'}
function lang(){return root.lang==='en'?'en':'ar'}
function T(a,b){return lang()==='en'?b:a}
function svg(p,c){return '<svg class="'+(c||'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'}
var ARROW='<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
var ICO={building:'<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6M8 11h.01M12 11h.01M16 11h.01"/>',home:'<path d="M3 20h18M5 20V9l7-5 7 5v11"/><path d="M9 20v-5h6v5"/>',clipboard:'<path d="M9 11l2 2 4-4"/><rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 4V3h6v1"/>',tools:'<path d="M14 7l3-3 3 3-3 3M3 21l9-9M11 9l4 4"/><path d="M5 5l4 4"/>',key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',pencil:'<path d="M4 20l1-5L17 3l4 4L9 19z"/>'};

/* ---------- architectural elevation (generated, tonal) ---------- */
function rng(s){return function(){s|=0;s=s+0x6D2B79F5|0;var t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
var BL={
 tower:[{x:24,y:398,w:352,h:32,c:12,f:'#1A1F23'},{x:34,y:212,w:98,h:186,c:4,f:'#1D2327'},{x:278,y:142,w:90,h:256,c:4,f:'#1D2327'},{x:128,y:34,w:154,h:364,c:6,f:'#262D32'}],
 complex:[{x:14,y:400,w:372,h:30,c:14,f:'#1A1F23'},{x:22,y:254,w:176,h:146,c:7,f:'#232A2F'},{x:206,y:170,w:172,h:230,c:7,f:'#262D32'},{x:150,y:120,w:64,h:280,c:3,f:'#1D2327'}],
 slab:[{x:18,y:404,w:364,h:26,c:14,f:'#1A1F23'},{x:30,y:150,w:130,h:254,c:5,f:'#262D32'},{x:170,y:230,w:200,h:174,c:8,f:'#232A2F'}]
};
function facade(v,seed,slice,dim){
 var r=rng(seed),b=BL[v]||BL.tower,o='<svg class="facade" viewBox="0 0 400 460" preserveAspectRatio="xMidYMax '+(slice?'slice':'meet')+'" aria-hidden="true">',lit=0;
 o+='<path d="M0 430H400" stroke="rgba(255,255,255,.28)" stroke-width="1.5"/>';
 b.forEach(function(k){
  var fl=Math.max(1,Math.round(k.h/27)),cw=k.w/k.c,fh=k.h/fl;
  o+='<rect x="'+k.x+'" y="'+k.y+'" width="'+k.w+'" height="'+k.h+'" fill="'+k.f+'" stroke="rgba(255,255,255,.3)" stroke-width="1"/>';
  for(var i=1;i<k.c;i++)o+='<path d="M'+(k.x+i*cw).toFixed(1)+' '+k.y+'v'+k.h+'" stroke="rgba(255,255,255,.09)"/>';
  for(var j=1;j<fl;j++)o+='<path d="M'+k.x+' '+(k.y+j*fh).toFixed(1)+'h'+k.w+'" stroke="rgba(255,255,255,.07)"/>';
  for(var j2=0;j2<fl;j2++)for(var i2=0;i2<k.c;i2++){
   var wx=(k.x+i2*cw+cw*.2).toFixed(1),wy=(k.y+j2*fh+fh*.24).toFixed(1),ww=(cw*.6).toFixed(1),wh=(fh*.52).toFixed(1);
   if(k.h>60&&lit<5&&r()<.022){o+='<rect class="lit" style="--i:'+lit+'" x="'+wx+'" y="'+wy+'" width="'+ww+'" height="'+wh+'" rx="1"/>';lit++}
   else o+='<rect x="'+wx+'" y="'+wy+'" width="'+ww+'" height="'+wh+'" rx="1" fill="#fff" opacity="'+(.05+r()*.12).toFixed(3)+'"/>';
  }
 });
 if(dim){var m=b[b.length-1],x0=m.x,x1=m.x+m.w;o+='<g class="dim"><path d="M'+x0+' 447H'+x1+'M'+x0+' 441v12M'+x1+' 441v12M'+(x0-3)+' 450l6-6M'+(x1-3)+' 450l6-6"/><path d="M394 '+m.y+'V430M388 '+m.y+'h12M388 430h12M391 '+(m.y+3)+'l6-6M391 433l6-6"/></g><path class="axisln" d="M'+(x0+m.w/2)+' 20V440"/>'}
 return o+'</svg>';
}
var SALT=[['واجهة برج سكني وتجاري حديث','Facade of a contemporary residential and commercial tower'],['تفاصيل تشطيب داخلي بالحجر والخشب والإضاءة','Interior finishing in stone, wood and light'],['مراجعة المخططات وتنسيق مراحل المشروع','Reviewing plans and coordinating project stages']];
var IMG_ALT={hero:['برج سكني وتجاري حديث، تصور معماري توضيحي','Contemporary mixed-use tower, architectural illustration'],about:['مكتب تطوير ومخططات معمارية ونماذج مواد','Development desk with architectural drawings, model and material samples'],project1:['تصور معماري توضيحي لبرج ماروتا A12، وليس صورة للمشروع','Architectural concept visual for Marota Tower A12, not a photograph of the project'],project2:['تصور معماري توضيحي لمجمع البوليفارد B04، وليس صورة للمشروع','Architectural concept visual for Boulevard Complex B04, not a photograph of the project']};
/* Drop-in photography: if /site-img/<name>.webp exists it replaces the drawn elevation; otherwise the drawing stays. */
function useImg(box,name){if(!box||box.dataset.ph)return;box.dataset.ph='1';var go=function(){var im=new Image(),a=IMG_ALT[name]||['',''];im.className='ph';im.decoding='async';im.alt=a[document.documentElement.lang==='en'?1:0];im.onload=function(){var f=box.querySelector('svg.facade');if(f)f.remove();box.insertBefore(im,box.firstChild)};im.src='/site-img/'+name+'.webp'};if(name==='hero'||!('IntersectionObserver' in window)){go();return}var io=new IntersectionObserver(function(en){if(en[0].isIntersecting){io.disconnect();go()}},{rootMargin:'700px 0px'});io.observe(box)}

/* ---------- hero story: the route from first line item to handover, drawn live ---------- */
var HS={n:0,i:0,auto:!rm,timer:0};
function hsBuild(){
 var host=$('#heroStory');if(!host||host.dataset.built)return;host.dataset.built='1';
 var X0=50,GW=84,GY=540,FH=28,NS='http://www.w3.org/2000/svg',r=rng(11);
 var blocks=[{x:X0,w:GW*2,n:6},{x:X0+GW*2,w:GW*2,n:14},{x:X0+GW*4,w:GW*1,n:9}];
 var h='<svg viewBox="0 0 520 620" class="hs-svg" role="img" aria-hidden="true"><g class="hs-bg">';
 for(var a=0;a<6;a++){var x=X0+a*GW;h+='<line class="ax" x1="'+x+'" y1="56" x2="'+x+'" y2="'+(GY+22)+'"/><text class="axl" x="'+x+'" y="42" text-anchor="middle">'+'ABCDEF'.charAt(a)+'</text>'}
 h+='<line class="gl" x1="20" y1="'+GY+'" x2="500" y2="'+GY+'"/><rect class="plot" x="'+X0+'" y="'+(GY+8)+'" width="'+(GW*5)+'" height="14"/>';
 h+='<g class="tick">';for(var q=0;q<=14;q++){h+='<line x1="'+(X0+GW*5+22)+'" y1="'+(GY-q*FH)+'" x2="'+(X0+GW*5+(q%5?30:38))+'" y2="'+(GY-q*FH)+'"/>'}h+='</g>';
 h+='<line class="dm" x1="'+(X0+GW*5+22)+'" y1="'+(GY-14*FH)+'" x2="'+(X0+GW*5+22)+'" y2="'+GY+'"/>';
 h+='<g class="cross"><circle cx="'+(X0+GW*3)+'" cy="'+GY+'" r="5"/><line x1="'+(X0+GW*3-14)+'" y1="'+GY+'" x2="'+(X0+GW*3+14)+'" y2="'+GY+'"/></g></g>';
 h+='<g class="hs-fg">';
 blocks.forEach(function(b,bi){
  var H=b.n*FH,top=GY-H;
  h+='<g class="blk" data-b="'+bi+'"><rect class="wire" x="'+b.x+'" y="'+top+'" width="'+b.w+'" height="'+H+'" pathLength="1"/>';
  for(var f=0;f<b.n;f++){
   var y=GY-(f+1)*FH,d=(bi===1?f*70:(f*45+120));
   h+='<g class="fl" style="--d:'+d+'ms;--e:'+(f*55)+'ms" data-f="'+f+'"><rect class="slab" x="'+b.x+'" y="'+y+'" width="'+b.w+'" height="'+FH+'"/>';
   var cols=Math.round(b.w/21);
   for(var c=0;c<cols;c++){var wx=b.x+6+c*((b.w-12)/cols),lit=(r()<.075&&f>1);
    h+='<rect class="win'+(lit?' lit':'')+'" x="'+wx.toFixed(1)+'" y="'+(y+7)+'" width="'+(((b.w-12)/cols)-5).toFixed(1)+'" height="13"/>'}
   h+='</g>'}
  h+='</g>'});
 var cx=X0+GW*3-30,ct=GY-14*FH-70;
 h+='<g class="crane"><line x1="'+cx+'" y1="'+(GY-14*FH)+'" x2="'+cx+'" y2="'+ct+'"/><line x1="'+(cx-70)+'" y1="'+ct+'" x2="'+(cx+110)+'" y2="'+ct+'"/><line x1="'+cx+'" y1="'+ct+'" x2="'+(cx-70)+'" y2="'+(ct+14)+'"/><g class="hook"><line x1="'+(cx+70)+'" y1="'+ct+'" x2="'+(cx+70)+'" y2="'+(ct+46)+'"/><rect x="'+(cx+64)+'" y="'+(ct+46)+'" width="12" height="9"/></g></g>';
 h+='<g class="guide" style="opacity:0"><line x1="'+(X0-26)+'" y1="0" x2="'+(X0+GW*5+22)+'" y2="0"/><text x="'+(X0-30)+'" y="-6" text-anchor="end"></text></g></g></svg>';
 var stage=$('.hs-stage',host);stage.innerHTML=h;
 var seg=$('#hsSeg');seg.innerHTML=[0,1,2,3,4].map(function(i){return '<button type="button" class="sg" data-i="'+i+'" aria-label="'+(i+1)+'"><i></i></button>'}).join('');
 seg.addEventListener('click',function(e){var b=e.target.closest('.sg');if(!b)return;HS.auto=false;host.classList.add('manual');hsGo(+b.dataset.i)});
 var svgEl=$('.hs-svg',host),guide=$('.guide',host),gt=$('.guide text',host),bg=$('.hs-bg',host),fg=$('.hs-fg',host);
 stage.addEventListener('pointermove',function(e){
  var rc=svgEl.getBoundingClientRect(),px=(e.clientX-rc.left)/rc.width,py=(e.clientY-rc.top)/rc.height;
  if(!rm){bg.style.transform='translate('+((px-.5)*-8).toFixed(1)+'px,'+((py-.5)*-5).toFixed(1)+'px)';fg.style.transform='translate('+((px-.5)*10).toFixed(1)+'px,'+((py-.5)*6).toFixed(1)+'px)'}
  var y=py*620,lv=Math.floor((GY-y)/FH);
  if(lv>=0&&lv<14&&HS.i>=2){guide.style.opacity=1;guide.setAttribute('transform','translate(0,'+(GY-(lv+1)*FH+FH/2)+')');gt.textContent='L'+(lv<9?'0':'')+(lv+1)}else guide.style.opacity=0});
 stage.addEventListener('pointerleave',function(){guide.style.opacity=0;bg.style.transform='';fg.style.transform=''});
 host.addEventListener('pointerenter',function(){host.classList.add('hold')});
 host.addEventListener('pointerleave',function(){host.classList.remove('hold')});
 host.addEventListener('focusin',function(){host.classList.add('hold')});
 host.addEventListener('focusout',function(){host.classList.remove('hold')});
 if('IntersectionObserver' in window){new IntersectionObserver(function(es){host.classList.toggle('off',!es[0].isIntersecting)},{threshold:.15}).observe(host)}
 seg.addEventListener('animationend',function(e){if(e.animationName!=='hsfill'||!HS.auto)return;hsGo((HS.i+1)%5)});
 hsGo(rm?4:0);
}
function hsGo(i){
 var host=$('#heroStory');if(!host)return;HS.i=i;host.dataset.stage=String(i+1);
 $$('.sg',host).forEach(function(b,k){b.classList.toggle('done',k<i);b.classList.toggle('act',k===i);b.classList.toggle('run',k===i&&HS.auto);b.setAttribute('aria-current',k===i?'step':'false')});
 $$('.hs-cap',host).forEach(function(c,k){c.classList.toggle('on',k===i)})}
function hsCaps(st){
 var host=$('#heroStory'),c=$('#hsCaps');if(!host||!c||!st||!st.length)return;
 c.innerHTML=st.slice(0,5).map(function(i,n){return '<div class="hs-cap'+(n===HS.i?' on':'')+'"><b class="numeric">0'+(n+1)+'</b><div><strong>'+P(i.title_ar,i.title_en)+'</strong><p>'+P(i.body_ar,i.body_en)+'</p></div></div>'}).join('')}
function phSrc(n){var im=$$('#listProjects .pe-art')[n];im=im&&im.querySelector('img.ph');return im?im.src:''}
function fillPhotos(){useImg(document.querySelector('.about-art'),'about');$$('#listProjects .pe-art').forEach(function(e,n){if(!e.querySelector('img'))useImg(e,'project'+(n+1))})}
function fillFacades(){$$('[data-facade]').forEach(function(e){if(!e.firstChild)e.innerHTML=facade(e.dataset.facade,+e.dataset.seed||1,!!e.dataset.slice,!!e.dataset.dim)});fillPhotos()}

/* ---------- language ---------- */
function applyLang(){
 $$('option[data-ar]').forEach(function(o){o.textContent=T(o.dataset.ar,o.dataset.en)});
 $$('[data-err]').forEach(function(e){if(e.dataset.k)e.textContent=ERR[e.dataset.k][lang()==='en'?1:0]});
 var m=$('#projTitle');if(m&&m.dataset.ar)document.title=document.title;
 d.title=T('MAD Group | التطوير العقاري والتشطيبات وإدارة المشاريع','MAD Group | Real estate development, finishing and project management');
 $$('[data-close]').forEach(function(b){b.setAttribute('aria-label',T('إغلاق','Close'))});
}
function setLang(l){root.lang=l;root.dir=l==='ar'?'rtl':'ltr';try{localStorage.setItem('mad-site-lang',l)}catch(e){}applyLang()}
$('#lang').addEventListener('click',function(){setLang(lang()==='ar'?'en':'ar')});
var saved=null;try{saved=localStorage.getItem('mad-site-lang')}catch(e){}
if(saved==='en')setLang('en');

/* ---------- lists (seed first, then database) ---------- */
var SVC=['dev','fin','pm'];
function of(items,k){return items.filter(function(i){return i.kind===k}).sort(function(a,b){return a.sort-b.sort})}
function wire(scope){
 $$('.reveal',scope).forEach(function(e){if(io)io.observe(e);else e.classList.add('in')});
 $$('.card,.s',scope).forEach(function(c){c.addEventListener('pointermove',function(ev){var r=c.getBoundingClientRect();c.style.setProperty('--mx',(ev.clientX-r.left)+'px');c.style.setProperty('--my',(ev.clientY-r.top)+'px')})});
}
var io=null;
if('IntersectionObserver' in window&&!rm){io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{threshold:.14,rootMargin:'0px 0px -4% 0px'})}
var PROJ=[];
function fill(sel,html){var c=$(sel);if(c){c.innerHTML=html;wire(c)}}
function render(items){
 var sv=of(items,'service'),wy=of(items,'why'),st=of(items,'step'),pj=of(items,'project'),fq=of(items,'faq');
 var num=function(n){return (n<9?'0':'')+(n+1)};
 if(sv.length)fill('#listServices',sv.map(function(i,n){return '<article class="s reveal" style="--d:'+(n*.08).toFixed(2)+'s">'+(n<3?'<img class="s-ph" src="/site-img/svc'+(n+1)+'.webp" alt="'+SALT[n][document.documentElement.lang==='en'?1:0]+'" loading="lazy" decoding="async" onerror="this.remove()">':'')+'<span class="big-n" aria-hidden="true">'+num(n)+'</span>'+svg(ICO[i.icon]||ICO.building,'ico')+(i.tag_ar||i.tag_en?'<div class="sub">'+P(i.tag_ar,i.tag_en)+'</div>':'')+'<h3>'+P(i.title_ar,i.title_en)+'</h3><p>'+P(i.body_ar,i.body_en)+'</p><a class="more" href="#contact" data-svc="'+(SVC[n]||'gen')+'">'+P('ناقش هذه الخدمة','Discuss this service')+ARROW+'</a></article>'}).join(''));
 if(wy.length)fill('#listWhy',wy.map(function(i,n){return '<div class="why-row reveal" style="--d:'+(n*.06).toFixed(2)+'s"><span class="big-n" aria-hidden="true">'+num(n)+'</span><h3>'+P(i.title_ar,i.title_en)+'</h3><p>'+P(i.body_ar,i.body_en)+'</p></div>'}).join(''));
 if(st.length)hsCaps(st);
 if(st.length)fill('#listSteps',st.map(function(i,n){return '<div class="step reveal" style="--d:'+(n*.1).toFixed(2)+'s"><span class="big-n" aria-hidden="true">'+num(n)+'</span><i class="node"></i><h3>'+P(i.title_ar,i.title_en)+'</h3><p>'+P(i.body_ar,i.body_en)+'</p></div>'}).join(''));
 if(pj.length){PROJ=pj;fill('#listProjects',pj.map(function(i,n){var art=i.image_url?'<img src="'+esc(i.image_url)+'" alt="">':facade(n%2?'complex':'tower',3+n*6,true,true)+'<span class="cap">'+P('تصور معماري توضيحي','Architectural illustration')+'</span>';return '<article class="pe reveal"><div class="pe-art" data-proj="'+n+'" role="button" tabindex="0" aria-label="Open">'+art+'</div><div class="pe-body"><span class="big-n" aria-hidden="true">'+num(n)+'</span><div class="pe-meta">'+(i.tag_ar||i.tag_en?'<span class="tag">'+P(i.tag_ar,i.tag_en)+'</span>':'')+'<span class="loc">'+svg('<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>')+P(i.loc_ar,i.loc_en)+'</span></div><h3>'+P(i.title_ar,i.title_en)+'</h3><p class="d">'+P(i.body_ar,i.body_en)+'</p><button class="btn btn-line" type="button" data-proj="'+n+'">'+P('استكشف المشروع','Explore the project')+ARROW+'</button></div></article>'}).join(''))}
 if(fq.length)fill('#listFaq',fq.map(function(i,n){return '<div class="q" data-open="false"><button type="button" aria-expanded="false" aria-controls="a'+n+'"><span>'+P(i.title_ar,i.title_en)+'</span><span class="pm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span></button><div class="a" id="a'+n+'"><div><p>'+P(i.body_ar,i.body_en)+'</p></div></div></div>'}).join(''));
}
function get(t,q){if(!U)return Promise.resolve([]);return fetch(U+"/rest/v1/"+t+"?"+q,H).then(function(r){return r.ok?r.json():[]}).catch(function(){return[]})}
fillFacades();hsBuild();render(window.__SEED||[]);fillPhotos();wire(d);
get('site_items','select=*&published=eq.true&order=sort.asc').then(function(rows){if(rows&&rows.length){render(rows);fillPhotos()}});
get('site_content','select=key,ar,en&published=eq.true').then(function(rows){var any=false;rows.forEach(function(r){
 if(/^c_/.test(r.key)){var v=(r.ar||'').trim();if(!v||v.charAt(0)==='[')return;any=true;var row=$('[data-row="'+r.key+'"]');if(row)row.hidden=false;$$('[data-k="'+r.key+'"]').forEach(function(el){el.textContent=el.classList.contains('en')?(r.en||v):v});$$('[data-k-copy="'+r.key+'"]').forEach(function(el){el.textContent=v;el.hidden=false});return}
 $$('[data-k="'+r.key+'"]').forEach(function(el){var v=el.classList.contains('ar')?r.ar:r.en;if(v!=null&&v!=='')el.textContent=v})});
 var ci=$('#cinfo');if(ci)ci.hidden=!any})

/* ---------- header, nav, scroll state ---------- */
var bar=$('#bar'),links=$$('.nav a[data-s]'),secs=links.map(function(a){return d.getElementById(a.dataset.s)}),tk=false;
function frame(){tk=false;var y=window.scrollY||0;bar.classList.toggle('solid',y>24);var cur=0,probe=y+innerHeight*.35;secs.forEach(function(s,i){if(s&&s.offsetTop<=probe)cur=i});if(innerHeight+y>=d.body.scrollHeight-4)cur=secs.length-1;links.forEach(function(a,i){a.setAttribute('aria-current',i===cur?'true':'false')})}
addEventListener('scroll',function(){if(!tk){tk=true;requestAnimationFrame(frame)}},{passive:true});addEventListener('resize',frame);frame();
var burger=$('#burger'),nav=$('#nav');
burger.addEventListener('click',function(){var o=nav.classList.toggle('open');burger.setAttribute('aria-expanded',o)});
nav.addEventListener('click',function(e){if(e.target.closest('a')){nav.classList.remove('open');burger.setAttribute('aria-expanded','false')}});

/* ---------- delegated clicks ---------- */
d.addEventListener('click',function(e){
 var q=e.target.closest('.q button');if(q){var box=q.parentNode,o=box.dataset.open!=='true';$$('.q').forEach(function(x){x.dataset.open='false';$('button',x).setAttribute('aria-expanded','false')});box.dataset.open=String(o);q.setAttribute('aria-expanded',String(o));return}
 var s=e.target.closest('[data-svc]');if(s){var sel=$('#f-service');if(sel)sel.value=s.dataset.svc}
 var op=e.target.closest('[data-open]');if(op){openDlg(op.dataset.open);return}
 var pj=e.target.closest('[data-proj]');if(pj){openProject(+pj.dataset.proj);return}
 var cl=e.target.closest('[data-close]');if(cl){var dl=cl.closest('dialog');if(dl)dl.close();return}
 var goc=e.target.closest('[data-goto-contact]');if(goc){var dl2=goc.closest('dialog');if(dl2)dl2.close();var c=$('#contact');if(c)c.scrollIntoView({behavior:rm?'auto':'smooth'})}
});
function openDlg(id){var dl=d.getElementById(id);if(!dl||dl.open)return;if(typeof dl.showModal==='function')dl.showModal();else dl.setAttribute('open','');d.body.style.overflow='hidden'}
$$('dialog').forEach(function(dl){dl.addEventListener('close',function(){d.body.style.overflow=''});dl.addEventListener('click',function(e){if(e.target===dl)dl.close()})});

/* ---------- demo data (illustrative only) ---------- */
var STAGES=[['مرحلة الهيكل','Structure'],['مرحلة التمديدات','Utilities and services'],['مرحلة العزل','Insulation'],['مرحلة التبليط والتشطيبات','Tiling and finishes'],['مرحلة الأعمال النهائية','Final works']];
function stat(p){return p>=100?['ok','مكتملة','Completed']:p>0?['go','قيد التنفيذ','In progress']:['wait','لم تبدأ','Not started']}
function stTag(s){return '<span class="st '+s[0]+'">'+P(s[1],s[2])+'</span>'}
function money(n){return '<span class="num" dir="ltr">$'+n.toLocaleString('en-US')+'</span>'}
function dt(s){return '<span class="num" dir="ltr">'+s+'</span>'}
function prog(p){return '<div class="prog"><i style="--w:'+p+'%"></i><b dir="ltr">'+p+'%</b></div>'}
var DEMO_FLAG='<span class="demo-flag">'+P('بيانات توضيحية','Illustrative data')+'</span>';

var ROUTE=[['دراسة الاحتياج','Needs study'],['إعداد العرض','Proposal'],['اعتماد الخطة','Plan approval'],['التنفيذ والمتابعة','Execution and follow-up'],['المراجعة والتسليم','Review and handover']];
function openProject(n){
 var i=PROJ[n];if(!i)return;
 $('#projTitle').innerHTML=P(i.title_ar,i.title_en);
 var ph=i.image_url||phSrc(n),gal=ph?'<div class="one"><img src="'+esc(ph)+'" alt="'+esc(T('تصور معماري توضيحي، وليس صورة فعلية للمشروع','Architectural illustration, not a photograph of the project'))+'" loading="lazy"></div>':[0,1,2].map(function(k){return '<div>'+facade(k%2?'complex':(n%2?'slab':'tower'),11+k*5+n,true,k===0)+'</div>'}).join('');
 $('#projBody').innerHTML=
  '<div><p style="color:var(--soft);max-width:68ch;font-size:17px">'+P(i.body_ar,i.body_en)+'</p></div>'+
  '<div><h4>'+P('المعلومات المعتمدة','Confirmed information')+'</h4><div class="kv" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><small>'+P('التصنيف','Category')+'</small><b>'+P(i.tag_ar,i.tag_en)+'</b></div><div><small>'+P('الموقع','Location')+'</small><b>'+P(i.loc_ar,i.loc_en)+'</b></div></div></div>'+
  '<div><h4>'+P('مسار العمل في مشاريعنا','How work runs on our projects')+'</h4><ol class="path">'+ROUTE.map(function(r,k){return '<li><b>0'+(k+1)+'</b>'+P(r[0],r[1])+'</li>'}).join('')+'</ol></div>'+
  '<div><h4>'+P('معرض الصور','Gallery')+'</h4><div class="gal">'+gal+'</div><p style="margin-top:10px;font-size:13px;color:var(--soft)">'+P('التصورات المعروضة معمارية توضيحية، وليست صوراً فعلية للمشروع.','The images shown are architectural illustrations, not photographs of the actual project.')+'</p></div>'+
  '<div><button class="btn btn-primary" type="button" data-goto-contact data-svc="gen">'+P('ناقش مشروعك معنا','Discuss your project with us')+'</button></div>';
 openDlg('projDlg');
}

/* ---------- client portal demo ---------- */
var PD=[
 ['overview','نظرة عامة','Overview','<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>'],
 ['stages','تتبّع التقدم','Progress tracking','<path d="M4 6h16M4 12h10M4 18h6"/>'],
 ['finance','سجل الدفعات','Payment records','<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>'],
 ['docs','المستندات','Documents','<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>'],
 ['updates','تحديثات المشروع','Project updates','<path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/>'],
 ['snags','الملاحظات والطلبات','Notes and requests','<path d="M5 4h14v12H9l-4 4z"/>']
];
var PSTAGE=[100,70,40,10,0],TOTAL=90000,PAY=[[ 'الدفعة الأولى','First payment',18000,'2026-03-05','ok'],['الدفعة الثانية','Second payment',18000,'2026-04-20','ok'],['الدفعة الثالثة','Third payment',18000,'2026-06-12','ok'],['الدفعة الرابعة','Fourth payment',22500,'2026-08-30','go'],['الدفعة الخامسة','Fifth payment',13500,'2026-11-15','wait']];
var PAIDSUM=PAY.filter(function(p){return p[4]==='ok'}).reduce(function(a,p){return a+p[2]},0);
function box(t1,t2,inner){return '<div class="box"><h5>'+P(t1,t2)+'</h5>'+inner+'</div>'}
function panel(id,head,body){return '<div class="pd-panel" id="pd-'+id+'" role="tabpanel"><div class="pd-head"><h4>'+head+'</h4></div>'+body+'</div>'}
function buildPortal(){
 var tabs=PD.map(function(t,k){return '<button type="button" role="tab" aria-selected="'+(k===0)+'" data-pd="'+t[0]+'">'+svg(t[3])+P(t[1],t[2])+'</button>'}).join('');
 $('#pdTabs').innerHTML='<div class="who"><img src="/brand/icon.svg" alt="" width="26" height="26" style="display:block;margin-bottom:10px">'+P('مشروع تجريبي','Sample project')+'<small>'+P('عميل تجريبي','Sample client')+'</small></div>'+tabs;
 var avg=Math.round(PSTAGE.reduce(function(a,b){return a+b},0)/PSTAGE.length);
 var p1=panel('overview',P('نظرة عامة على المشروع','Project overview'),
  '<div class="box ovr"><svg class="ringbig" viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" fill="none" stroke="#DDE0E4" stroke-width="4.5"/><circle cx="22" cy="22" r="18" fill="none" stroke="#1F2428" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="'+(avg*1.131).toFixed(1)+' 113.1" transform="rotate(-90 22 22)"/></svg><div><b class="pct" dir="ltr">'+avg+'%</b><small style="color:var(--soft);font-weight:600">'+P('نسبة الإنجاز (توضيحية)','Progress (illustrative)')+'</small></div></div><div class="stats"><div class="stat"><small>'+P('اسم المشروع','Project')+'</small><b style="font-family:inherit;font-size:17px">'+P('وحدة سكنية نموذجية','Sample residential unit')+'</b></div><div class="stat"><small>'+P('الحالة','Status')+'</small><b style="font-family:inherit;font-size:17px">'+stTag(['go','قيد التنفيذ','In progress'])+'</b></div><div class="stat"><small>'+P('نسبة الإنجاز','Progress')+'</small><b dir="ltr">'+avg+'%</b></div><div class="stat"><small>'+P('تاريخ البداية','Start date')+'</small><b dir="ltr" style="font-size:18px">2026-03-01</b></div></div>'+
  '<div class="two">'+box('نسبة الإنجاز العامة','Overall progress',prog(avg)+'<p style="margin-top:14px;color:var(--soft);font-size:14px">'+P('موعد التسليم الافتراضي: ','Illustrative delivery date: ')+'<span dir="ltr" class="num">2027-02-15</span></p>')+
  box('آخر تحديث','Latest update','<p style="font-weight:600">'+P('اكتمال أعمال العزل في الطابق الأول','Insulation works completed on the first floor')+'</p><p style="color:var(--soft);font-size:14px;margin-top:4px" dir="ltr">2026-09-14</p>')+'</div>');
 var p2=panel('stages',P('تتبّع التقدم','Progress tracking'),'<div class="tw"><table class="tbl"><thead><tr><th>'+P('المرحلة','Stage')+'</th><th>'+P('التقدم','Progress')+'</th><th>'+P('الحالة','Status')+'</th></tr></thead><tbody>'+STAGES.map(function(s,k){return '<tr><td>'+P(s[0],s[1])+'</td><td>'+prog(PSTAGE[k])+'</td><td>'+stTag(stat(PSTAGE[k]))+'</td></tr>'}).join('')+'</tbody></table></div>');
 var p3=panel('finance',P('سجل الدفعات','Payment records'),
  '<div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="stat"><small>'+P('القيمة الإجمالية (افتراضية)','Total value (illustrative)')+'</small><b>'+money(TOTAL)+'</b></div><div class="stat"><small>'+P('الدفعات المسجلة','Recorded payments')+'</small><b>'+money(PAIDSUM)+'</b></div><div class="stat"><small>'+P('المتبقي','Remaining')+'</small><b>'+money(TOTAL-PAIDSUM)+'</b></div></div>'+
  '<div class="box"><h5>'+P('الدفعات حسب المرحلة','Payments by stage')+'</h5><div class="bars">'+PAY.map(function(p,k){return '<div><i class="'+(p[4]==='ok'?'':'dim')+'" style="height:'+Math.round(p[2]/22500*100)+'%"></i><span dir="ltr">0'+(k+1)+'</span></div>'}).join('')+'</div></div><div class="tw"><table class="tbl"><thead><tr><th>'+P('الدفعة','Payment')+'</th><th>'+P('التاريخ','Date')+'</th><th>'+P('المبلغ','Amount')+'</th><th>'+P('الحالة','Status')+'</th></tr></thead><tbody>'+PAY.map(function(p){var s={ok:['ok','مسجلة','Recorded'],go:['go','مستحقة','Due'],wait:['wait','قادمة','Upcoming']}[p[4]];return '<tr><td>'+P(p[0],p[1])+'</td><td>'+dt(p[3])+'</td><td>'+money(p[2])+'</td><td>'+stTag(s)+'</td></tr>'}).join('')+'</tbody></table></div><p style="font-size:13px;color:var(--soft)">'+P('جميع المبالغ بالدولار الأمريكي وهي أرقام توضيحية، ولا تُجرى أي عمليات دفع فعلية من هذه الواجهة.','All amounts are in US dollars and are illustrative. No real payments are made from this interface.')+'</p>');
 var DOCS=[['العرض الفني والمالي','Technical and financial proposal','PDF'],['جدول الكميات','Bill of quantities','XLSX'],['المستندات التعاقدية','Contract documents','PDF'],['تقارير المتابعة','Progress reports','PDF'],['مستندات التسليم','Handover documents','PDF']];
 var p4=panel('docs',P('المستندات','Documents'),'<ul class="docs">'+DOCS.map(function(x){return '<li>'+svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>')+P(x[0],x[1])+'<em class="ft">'+(x[2])+'</em></li>'}).join('')+'</ul>');
 var p5=panel('updates',P('تحديثات المشروع','Project updates'),
  '<div class="two">'+box('سجل التحديثات','Update log','<ul class="tl"><li><b>'+P('اكتمال أعمال العزل في الطابق الأول','Insulation completed on the first floor')+'</b><small dir="ltr">2026-09-14</small></li><li><b>'+P('بدء أعمال التبليط','Tiling works started')+'</b><small dir="ltr">2026-09-02</small></li><li><b>'+P('اعتماد مواد التشطيب','Finishing materials approved')+'</b><small dir="ltr">2026-08-20</small></li></ul>')+
  box('الأعمال','Works','<p style="font-weight:700;font-size:14px">'+P('تم إنجازها','Completed')+'</p><p style="color:var(--soft);font-size:14.5px;margin-bottom:10px">'+P('الهيكل، التمديدات الأساسية','Structure, primary services')+'</p><p style="font-weight:700;font-size:14px">'+P('جارٍ العمل عليها','In progress')+'</p><p style="color:var(--soft);font-size:14.5px">'+P('العزل، التبليط','Insulation, tiling')+'</p>')+'</div>'+
  box('صور من مراحل العمل','Photos from the stages','<div class="mini"><div>'+facade('tower',31,true)+'</div><div>'+facade('complex',32,true)+'</div><div>'+facade('slab',33,true)+'</div></div>'));
 var SN=[['ملاحظة على لون الدهان في الصالة','Paint colour note in the living room','2026-08-22',['go','قيد المعالجة','Being resolved']],['تعديل موضع نقطة كهرباء','Relocate an electrical outlet','2026-09-03',['warn','مفتوحة','Open']],['فحص عزل الشرفة','Balcony insulation check','2026-09-10',['warn','مفتوحة','Open']],['تغيير نوع قاعدة الحمام','Change of bathroom fixture type','2026-07-30',['ok','مغلقة','Closed']]];
 var p6=panel('snags',P('الملاحظات والطلبات','Notes and requests'),'<div class="tw"><table class="tbl"><thead><tr><th>'+P('الملاحظة','Note')+'</th><th>'+P('تاريخ التسجيل','Date logged')+'</th><th>'+P('حالة المعالجة','Resolution')+'</th></tr></thead><tbody>'+SN.map(function(s){return '<tr><td>'+P(s[0],s[1])+'</td><td>'+dt(s[2])+'</td><td>'+stTag(s[3])+'</td></tr>'}).join('')+'</tbody></table></div>');
 $('#pdMain').innerHTML=p1+p2+p3+p4+p5+p6;
 showPd('overview');
}
function showPd(id){$$('#pdTabs button').forEach(function(b){b.setAttribute('aria-selected',String(b.dataset.pd===id))});$$('.pd-panel').forEach(function(p){p.classList.toggle('on',p.id==='pd-'+id)})}
d.addEventListener('click',function(e){var b=e.target.closest('[data-pd]');if(b)showPd(b.dataset.pd)});
buildPortal();

/* ---------- contact form (saved to site_inquiries) ---------- */
var ERR={req:['يرجى تعبئة هذا الحقل','Please fill in this field'],phone:['يبدو رقم الهاتف غير مكتمل','This phone number looks incomplete'],email:['تحقق من صيغة البريد الإلكتروني','Check the format of the email address'],short:['أضف بضع كلمات عن المشروع','Add a few words about the project'],service:['اختر الخدمة المطلوبة','Choose a service']};
function check(f,v){
 if(f==='name')return v.trim().length<3?'req':'';
 if(f==='phone')return !/^\+?[\d\s\-()]{7,}$/.test(v.trim())?(v.trim()?'phone':'req'):'';
 if(f==='email')return v.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())?'email':'';
 if(f==='service')return v?'':'service';
 if(f==='details')return v.trim().length<10?(v.trim()?'short':'req'):'';
 return '';
}
function mark(fld,key){var e=$('[data-err]',fld);fld.classList.toggle('bad',!!key);if(key){e.dataset.k=key;e.textContent=ERR[key][lang()==='en'?1:0]}else{e.textContent='';delete e.dataset.k}}
var cf=$('#cf');
cf.addEventListener('blur',function(e){var fld=e.target.closest('.fld');if(fld&&e.target.name)mark(fld,check(e.target.name,e.target.value))},true);
cf.addEventListener('input',function(e){var fld=e.target.closest('.fld');if(fld&&fld.classList.contains('bad'))mark(fld,check(e.target.name,e.target.value))});
cf.addEventListener('submit',function(e){
 e.preventDefault();var ok=true,first=null;
 $$('.fld',cf).forEach(function(fld){var el=$('input,select,textarea',fld),k=check(el.name,el.value);mark(fld,k);if(k){ok=false;if(!first)first=el}});
 var msg=$('#formMsg');
 if(!ok){msg.classList.remove('show');if(first)first.focus();return}
 var btn=$('button[type=submit]',cf),err=$('#formErr'),v=function(n){return (cf.elements[n].value||'').trim()};
 err.classList.remove('show');
 if(v('company')){msg.classList.add('show');return}
 btn.disabled=true;
 (U?fetch(U+'/rest/v1/site_inquiries',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+K,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({name:v('name'),phone:v('phone'),email:v('email')||null,service:v('service')||null,location:v('location')||null,details:v('details')})}):Promise.reject())
 .then(function(r){if(!r.ok)throw 0;cf.reset();msg.classList.add('show');msg.scrollIntoView({block:'nearest',behavior:rm?'auto':'smooth'})})
 .catch(function(){err.classList.add('show');err.scrollIntoView({block:'nearest',behavior:rm?'auto':'smooth'})})
 .then(function(){btn.disabled=false});
});
applyLang();
})();
