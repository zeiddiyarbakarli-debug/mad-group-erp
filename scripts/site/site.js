(function(){
var d=document,root=d.documentElement,rm=matchMedia('(prefers-reduced-motion: reduce)').matches;
var U="https://kgnqsonykmrisibnoifi.supabase.co",K="sb_publishable_bazJg5shJeaS-iJZADQlfA_sdmMyvII",H={headers:{apikey:K,Authorization:"Bearer "+K}};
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
function facade(v,seed,slice){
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
 return o+'</svg>';
}
function fillFacades(){$$('[data-facade]').forEach(function(e){if(!e.firstChild)e.innerHTML=facade(e.dataset.facade,+e.dataset.seed||1,!!e.dataset.slice)})}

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
 $$('.card',scope).forEach(function(c){c.addEventListener('pointermove',function(ev){var r=c.getBoundingClientRect();c.style.setProperty('--mx',(ev.clientX-r.left)+'px');c.style.setProperty('--my',(ev.clientY-r.top)+'px')})});
}
var io=null;
if('IntersectionObserver' in window&&!rm){io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{threshold:.14,rootMargin:'0px 0px -4% 0px'})}
var PROJ=[];
function fill(sel,html){var c=$(sel);if(c){c.innerHTML=html;wire(c)}}
function render(items){
 var sv=of(items,'service'),wy=of(items,'why'),st=of(items,'step'),pj=of(items,'project'),fq=of(items,'faq');
 if(sv.length)fill('#listServices',sv.map(function(i,n){return '<article class="card reveal" style="--d:'+(n*.08).toFixed(2)+'s">'+svg(ICO[i.icon]||ICO.building,'ico')+'<h3>'+P(i.title_ar,i.title_en)+'</h3><p>'+P(i.body_ar,i.body_en)+'</p><a class="more" href="#contact" data-svc="'+(SVC[n]||'gen')+'">'+P('اكتشف المزيد','Learn more')+ARROW+'</a></article>'}).join(''));
 if(wy.length)fill('#listWhy',wy.map(function(i,n){return '<div class="why-item reveal" style="--d:'+(n*.06).toFixed(2)+'s"><span class="n">0'+(n+1)+'</span><h3>'+P(i.title_ar,i.title_en)+'</h3><p>'+P(i.body_ar,i.body_en)+'</p></div>'}).join(''));
 if(st.length)fill('#listSteps',st.map(function(i,n){return '<div class="step reveal" style="--d:'+(n*.1).toFixed(2)+'s"><b>'+(n<9?'0':'')+(n+1)+'</b><h3>'+P(i.title_ar,i.title_en)+'</h3><p>'+P(i.body_ar,i.body_en)+'</p></div>'}).join(''));
 if(pj.length){PROJ=pj;fill('#listProjects',pj.map(function(i,n){var art=i.image_url?'<img src="'+esc(i.image_url)+'" alt="" loading="lazy">':facade(n%2?'complex':'tower',3+n*6,true);return '<article class="proj reveal" style="--d:'+(n*.1).toFixed(2)+'s"><div class="art">'+art+'</div><div class="body">'+(i.tag_ar||i.tag_en?'<span class="tag">'+P(i.tag_ar,i.tag_en)+'</span>':'')+'<h3>'+P(i.title_ar,i.title_en)+'</h3><span class="loc">'+svg('<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>')+P(i.loc_ar,i.loc_en)+'</span><p class="d">'+P(i.body_ar,i.body_en)+'</p><button class="btn btn-line btn-sm" type="button" data-proj="'+n+'">'+P('استكشف المشروع','Explore the project')+ARROW+'</button></div></article>'}).join(''))}
 if(fq.length)fill('#listFaq',fq.map(function(i,n){return '<div class="q" data-open="false"><button type="button" aria-expanded="false" aria-controls="a'+n+'"><span>'+P(i.title_ar,i.title_en)+'</span><span class="pm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span></button><div class="a" id="a'+n+'"><div><p>'+P(i.body_ar,i.body_en)+'</p></div></div></div>'}).join(''));
}
function get(t,q){return fetch(U+"/rest/v1/"+t+"?"+q,H).then(function(r){return r.ok?r.json():[]}).catch(function(){return[]})}
fillFacades();render(window.__SEED||[]);wire(d);
get('site_items','select=*&published=eq.true&order=sort.asc').then(function(rows){if(rows&&rows.length)render(rows)});
get('site_content','select=key,ar,en&published=eq.true').then(function(rows){rows.forEach(function(r){$$('[data-k="'+r.key+'"]').forEach(function(el){var v=el.classList.contains('ar')?r.ar:r.en;if(el.dataset.both){v=r.ar;if(v)el.classList.remove('todo')}if(v!=null&&v!=='')el.textContent=v});$$('[data-k-copy="'+r.key+'"]').forEach(function(el){if(r.ar)el.textContent=r.ar})})});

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

function openProject(n){
 var i=PROJ[n];if(!i)return;
 var pr=n%2?[100,100,60,25,0]:[100,70,40,10,0];
 $('#projTitle').innerHTML=P(i.title_ar,i.title_en);
 var rows=STAGES.map(function(s,k){return '<tr><td>'+P(s[0],s[1])+'</td><td>'+prog(pr[k])+'</td><td>'+stTag(stat(pr[k]))+'</td></tr>'}).join('');
 var gal=[0,1,2].map(function(k){return '<div>'+(k===0&&i.image_url?'<img src="'+esc(i.image_url)+'" alt="">':facade(k%2?'complex':(n%2?'slab':'tower'),11+k*5+n,true))+'</div>'}).join('');
 $('#projBody').innerHTML=
  '<div><p style="color:var(--soft);max-width:70ch">'+P(i.body_ar,i.body_en)+'</p><p style="margin-top:12px">'+DEMO_FLAG+' <span style="font-size:13.5px;color:var(--soft)">'+P('النسب والحالات والصور المعروضة هنا توضيحية وليست تحديثات فعلية للمشروع.','The percentages, statuses and images shown here are illustrative and are not actual project updates.')+'</span></p></div>'+
  '<div><h4>'+P('المعلومات الأساسية','Key information')+'</h4><div class="kv"><div><small>'+P('اسم المشروع','Project')+'</small><b>'+P(i.title_ar,i.title_en)+'</b></div><div><small>'+P('التصنيف','Category')+'</small><b>'+P(i.tag_ar,i.tag_en)+'</b></div><div><small>'+P('الموقع','Location')+'</small><b>'+P(i.loc_ar,i.loc_en)+'</b></div></div></div>'+
  '<div><h4>'+P('نطاق الأعمال','Scope of work')+'</h4><div class="chips"><span>'+P('العزل','Insulation')+'</span><span>'+P('التبليط','Tiling')+'</span><span>'+P('الأعمال الكهربائية','Electrical works')+'</span><span>'+P('الأعمال الميكانيكية','Mechanical works')+'</span><span>'+P('الواجهات','Facades')+'</span></div></div>'+
  '<div><h4>'+P('مراحل العمل وتقدمها','Stages of work and progress')+' '+DEMO_FLAG+'</h4><div class="tw"><table class="tbl"><thead><tr><th>'+P('المرحلة','Stage')+'</th><th>'+P('التقدم','Progress')+'</th><th>'+P('الحالة','Status')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div></div>'+
  '<div><h4>'+P('معرض الصور','Gallery')+' '+DEMO_FLAG+'</h4><div class="gal">'+gal+'</div></div>'+
  '<div><button class="btn btn-primary" type="button" data-goto-contact data-svc="gen">'+P('اطلب عرضاً لهذا المشروع','Request a proposal for this project')+'</button></div>';
 openDlg('projDlg');
}

/* ---------- client portal demo ---------- */
var PD=[
 ['overview','نظرة عامة','Overview','<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>'],
 ['stages','مراحل التنفيذ','Stages','<path d="M4 6h16M4 12h10M4 18h6"/>'],
 ['finance','السجل المالي','Financial record','<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>'],
 ['docs','المستندات','Documents','<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>'],
 ['updates','تحديثات المشروع','Project updates','<path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/>'],
 ['snags','الملاحظات والطلبات','Notes and requests','<path d="M5 4h14v12H9l-4 4z"/>']
];
var PSTAGE=[100,70,40,10,0],TOTAL=90000,PAY=[[ 'الدفعة الأولى','First payment',18000,'2026-03-05','ok'],['الدفعة الثانية','Second payment',18000,'2026-04-20','ok'],['الدفعة الثالثة','Third payment',18000,'2026-06-12','ok'],['الدفعة الرابعة','Fourth payment',22500,'2026-08-30','go'],['الدفعة الخامسة','Fifth payment',13500,'2026-11-15','wait']];
var PAIDSUM=PAY.filter(function(p){return p[4]==='ok'}).reduce(function(a,p){return a+p[2]},0);
function box(t1,t2,inner){return '<div class="box"><h5>'+P(t1,t2)+'</h5>'+inner+'</div>'}
function panel(id,head,body){return '<div class="pd-panel" id="pd-'+id+'" role="tabpanel"><div class="pd-head"><h4>'+head+'</h4>'+DEMO_FLAG+'</div>'+body+'</div>'}
function buildPortal(){
 var tabs=PD.map(function(t,k){return '<button type="button" role="tab" aria-selected="'+(k===0)+'" data-pd="'+t[0]+'">'+svg(t[3])+P(t[1],t[2])+'</button>'}).join('');
 $('#pdTabs').innerHTML='<div class="who">'+P('مشروع تجريبي','Sample project')+'<small>'+P('عميل تجريبي','Sample client')+'</small></div>'+tabs;
 var avg=Math.round(PSTAGE.reduce(function(a,b){return a+b},0)/PSTAGE.length);
 var p1=panel('overview',P('نظرة عامة على المشروع','Project overview'),
  '<div class="stats"><div class="stat"><small>'+P('اسم المشروع','Project')+'</small><b style="font-family:inherit;font-size:17px">'+P('وحدة سكنية نموذجية','Sample residential unit')+'</b></div><div class="stat"><small>'+P('الحالة','Status')+'</small><b style="font-family:inherit;font-size:17px">'+stTag(['go','قيد التنفيذ','In progress'])+'</b></div><div class="stat"><small>'+P('نسبة الإنجاز','Progress')+'</small><b dir="ltr">'+avg+'%</b></div><div class="stat"><small>'+P('تاريخ البداية','Start date')+'</small><b dir="ltr" style="font-size:18px">2026-03-01</b></div></div>'+
  '<div class="two">'+box('نسبة الإنجاز العامة','Overall progress',prog(avg)+'<p style="margin-top:14px;color:var(--soft);font-size:14px">'+P('موعد التسليم الافتراضي: ','Illustrative delivery date: ')+'<span dir="ltr" class="num">2027-02-15</span></p>')+
  box('آخر تحديث','Latest update','<p style="font-weight:600">'+P('اكتمال أعمال العزل في الطابق الأول','Insulation works completed on the first floor')+'</p><p style="color:var(--soft);font-size:14px;margin-top:4px" dir="ltr">2026-09-14</p>')+'</div>');
 var p2=panel('stages',P('متابعة مراحل التنفيذ','Stage tracking'),'<div class="tw"><table class="tbl"><thead><tr><th>'+P('المرحلة','Stage')+'</th><th>'+P('التقدم','Progress')+'</th><th>'+P('الحالة','Status')+'</th></tr></thead><tbody>'+STAGES.map(function(s,k){return '<tr><td>'+P(s[0],s[1])+'</td><td>'+prog(PSTAGE[k])+'</td><td>'+stTag(stat(PSTAGE[k]))+'</td></tr>'}).join('')+'</tbody></table></div>');
 var p3=panel('finance',P('السجل المالي','Financial record'),
  '<div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="stat"><small>'+P('القيمة الإجمالية (افتراضية)','Total value (illustrative)')+'</small><b>'+money(TOTAL)+'</b></div><div class="stat"><small>'+P('الدفعات المسجلة','Recorded payments')+'</small><b>'+money(PAIDSUM)+'</b></div><div class="stat"><small>'+P('المتبقي','Remaining')+'</small><b>'+money(TOTAL-PAIDSUM)+'</b></div></div>'+
  '<div class="tw"><table class="tbl"><thead><tr><th>'+P('الدفعة','Payment')+'</th><th>'+P('التاريخ','Date')+'</th><th>'+P('المبلغ','Amount')+'</th><th>'+P('الحالة','Status')+'</th></tr></thead><tbody>'+PAY.map(function(p){var s={ok:['ok','مسجلة','Recorded'],go:['go','مستحقة','Due'],wait:['wait','قادمة','Upcoming']}[p[4]];return '<tr><td>'+P(p[0],p[1])+'</td><td>'+dt(p[3])+'</td><td>'+money(p[2])+'</td><td>'+stTag(s)+'</td></tr>'}).join('')+'</tbody></table></div><p style="font-size:13px;color:var(--soft)">'+P('جميع المبالغ بالدولار الأمريكي وهي أرقام توضيحية، ولا تُجرى أي عمليات دفع فعلية من هذه الواجهة.','All amounts are in US dollars and are illustrative. No real payments are made from this interface.')+'</p>');
 var DOCS=[['العرض الفني والمالي','Technical and financial proposal'],['جدول الكميات','Bill of quantities'],['المستندات التعاقدية','Contract documents'],['تقارير المتابعة','Progress reports'],['مستندات التسليم','Handover documents']];
 var p4=panel('docs',P('المستندات','Documents'),'<ul class="docs">'+DOCS.map(function(x){return '<li>'+svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>')+P(x[0],x[1])+'<em>'+T('نموذج','SAMPLE')+'</em></li>'}).join('')+'</ul>');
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

/* ---------- contact form (demo) ---------- */
var ERR={req:['هذا الحقل مطلوب','This field is required'],phone:['أدخل رقم هاتف صحيحاً','Enter a valid phone number'],email:['أدخل بريداً إلكترونياً صحيحاً','Enter a valid email address'],short:['اكتب تفاصيل أكثر قليلاً','Please write a little more detail'],service:['اختر نوع الخدمة','Select a service']};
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
 msg.classList.add('show');msg.scrollIntoView({block:'nearest',behavior:rm?'auto':'smooth'});
});
applyLang();
})();
