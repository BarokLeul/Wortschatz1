{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DAY=864e5;
const pad=n=>String(n).padStart(2,'0');
const dk=(d=new Date())=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const sod=ms=>{const d=new Date(ms);d.setHours(0,0,0,0);return d.getTime()};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

let V=[],BASE=[],P,C={},D={},U={},ready=false,store=null,tts=null,lastAct=Date.now();
const DEF={goal:30,newPer:15,days:6,exam:'',name:'',accent:'de',ss:false,voice:'browser',rate:0.9,lv:'all',th:'all',mode:'rec',prio:[],signed:''};
P={...DEF};

/* display helpers */
const disp=s=>P.ss?String(s).replace(/ß/g,'ss'):String(s);
const plain=s=>disp(String(s).replace(/\[\[|\]\]/g,''));
const marked=s=>esc(disp(s)).replace(/\[\[(.+?)\]\]/g,'<mark>$1</mark>');
const CASE={Akk:'Akkusativ',Dat:'Dativ',Gen:'Genitiv'};
const pill=(p,k)=>`<span class="pp">${p?`<b>${esc(p)}</b>`:''}<i class="${k}">${p?'+ ':''}${CASE[k]}</i></span>`;
const WO={an:'woran',auf:'worauf',aus:'woraus','für':'wofür',mit:'womit',nach:'wonach',von:'wovon',vor:'wovor',zu:'wozu','über':'worüber',um:'worum',unter:'worunter',in:'worin',gegen:'wogegen',bei:'wobei'};
const PREPS=['an','auf','aus','bei','für','gegen','in','mit','nach','über','um','unter','von','vor','zu'];
const CONN_TYPES=['Konnektor','Redewendung','Redemittel'];
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),3200)}

/* storage */
function localStore(){
  const g=k=>{try{return JSON.parse(localStorage.getItem('wz:'+k)||'null')}catch{return null}};
  const s=(k,v)=>{try{localStorage.setItem('wz:'+k,JSON.stringify(v))}catch{}};
  return{kind:'local',
    async load(){return{P:g('P'),C:g('C')||{},D:g('D')||{},U:g('U')||{}}},
    saveP(){s('P',P)},saveC(){s('C',C)},saveD(){s('D',D)},saveU(){s('U',U)},delU(){s('U',U)}};
}
function dbStore(db,uid){
  const base='data/users/'+uid;
  const chain={};
  const put=(path,obj)=>{chain[path]=(chain[path]||Promise.resolve()).then(()=>db.doc(path).set(obj)).catch(e=>{console.warn(e);toast('Speichern fehlgeschlagen – bitte Verbindung prüfen.')})};
  const col=async p=>{const q=await db.collection(base+'/lists/'+p).get();const o={};for(const s of q.docs){const d=s.data();o[d.id||s.id]=d}return{o,cache:q.metadata?.fromCache}};
  return{kind:'db',
    async load(){
      const [p,c,d,u]=await Promise.all([db.doc(base+'/profile').get(),col('cards'),col('days'),col('custom')]);
      return{P:p.exists?p.data():null,C:c.o,D:d.o,U:u.o};
    },
    saveP(){put(base+'/profile',{...P})},
    saveC(id){put(base+'/lists/cards/'+id,{...C[id],id})},
    saveD(k){put(base+'/lists/days/'+k,{...D[k],id:k})},
    saveU(id){put(base+'/lists/custom/'+id,{...U[id],id})},
    delU(id){chain['u'+id]=(chain['u'+id]||Promise.resolve()).then(()=>db.doc(base+'/lists/custom/'+id).delete()).catch(()=>toast('Löschen fehlgeschlagen.'))}
  };
}
const timeout=(ms,v)=>new Promise(r=>setTimeout(()=>r(v),ms));
async function initStore(){
  const use=window.claude&&window.claude.use;
  if(!use){store=localStore();return}
  window.claude.use('tts').then(t=>{tts=t}).catch(()=>{});
  const db=await Promise.race([window.claude.use('db').catch(()=>null),timeout(20000,null)]);
  const user=db?await window.claude.use('user').catch(()=>null):null;
  const uid=user&&user.id?await user.id().catch(()=>null):null;
  store=(db&&uid)?dbStore(db,uid):localStore();
}
let saveTimer;const saveP=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(()=>store.saveP(),600)};

/* vocab */
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
function buildV(){
  const cu=Object.values(U).sort((a,b)=>(a.at||0)-(b.at||0)).map(u=>({id:u.id,w:u.w,lv:'Eigene',t:'Eigener Eintrag',th:'Eigene',en:u.en,g:u.g||'',ipa:'',st:'',reg:'',ex:u.ex?[[u.ex,u.exen||'',u.src||'Eigene Quelle']]:[],col:[],tip:u.tip||'',own:1}));
  V=[...BASE,...cu];
}
const byId=id=>V.find(v=>v.id===id);

/* FSRS-4.5 scheduler */
const W=[0.4872,1.4003,3.7145,13.8206,5.1618,1.2298,0.8975,0.031,1.6474,0.1367,1.0461,2.1072,0.0793,0.3246,1.587,0.2272,2.8755];
const FAC=19/81;
const ret=(t,s)=>Math.pow(1+FAC*t/s,-0.5);
const d0=g=>clamp(W[4]-(g-3)*W[5],1,10);
function sched(c0,g,now){
  const c={...c0};
  if(!c.s){c.s=W[g-1];c.d=d0(g)}
  else{
    const r=ret(Math.max(0,(now-c.last)/DAY),c.s);
    let d=c.d-W[6]*(g-3);d=clamp(W[7]*d0(3)+(1-W[7])*d,1,10);
    if(g===1){c.s=Math.min(c.s,W[11]*Math.pow(d,-W[12])*(Math.pow(c.s+1,W[13])-1)*Math.exp(W[14]*(1-r)));c.lapses=(c.lapses||0)+1}
    else c.s=c.s*(1+Math.exp(W[8])*(11-d)*Math.pow(c.s,-W[9])*(Math.exp(W[10]*(1-r))-1)*(g===2?W[15]:1)*(g===4?W[16]:1));
    c.d=d;
  }
  c.reps=(c.reps||0)+1;c.last=now;
  if(g===1){c.due=now+10*60e3;c.st='learn';c.ivl=0}
  else{c.ivl=Math.max(1,Math.round(c.s));c.due=sod(now)+c.ivl*DAY;c.st='rev'}
  return c;
}
function ivls(c,now){const o=[1,2,3,4].map(g=>sched(c||{},g,now).ivl);if(o[2]<=o[1])o[2]=o[1]+1;if(o[3]<=o[2])o[3]=o[2]+1;return o}
const fmtI=d=>d===0?'10 Min.':d===1?'1 Tag':d<30?d+' Tage':d<365?Math.round(d/30)+' Mon.':(d/365).toFixed(1)+' J.';
function status(id){const c=C[id];if(!c)return['n','Neu'];if(c.st==='known')return['k','Bekannt'];if((c.s||0)>=21)return['s','Sicher'];return['l','Am Lernen']}

/* days & time */
const day=k=>D[k]||(D[k]={s:0,r:0,n:0,b:0,x:{},t:{}});
const mins=k=>{const d=D[k];if(!d)return 0;return(d.s||0)/60+Object.values(d.x||{}).reduce((a,b)=>a+b,0)};
const dirty=new Set();
function flush(){for(const k of dirty)store&&store.saveD(k);dirty.clear()}
function streak(){let n=0;const d=new Date();if(mins(dk(d))>=P.goal)n++;d.setDate(d.getDate()-1);while(mins(dk(d))>=P.goal){n++;d.setDate(d.getDate()-1)}return n}
function examDays(){if(!P.exam)return null;const [y,m,dd]=P.exam.split('-').map(Number);return Math.ceil((new Date(y,m-1,dd)-sod(Date.now()))/DAY)}
['pointerdown','keydown','touchstart','wheel'].forEach(e=>addEventListener(e,()=>{lastAct=Date.now()},{passive:true}));
let tick=0,goalShown='';
setInterval(()=>{
  if(!ready)return;
  const speaking=document.querySelector('.say.on');
  if(document.visibilityState==='visible'&&(Date.now()-lastAct<120e3||speaking)){
    const k=dk();const d=day(k);d.s=(d.s||0)+1;dirty.add(k);
    if(++tick%30===0)flush();
    if(mins(k)>=P.goal&&goalShown!==k&&(mins(k)-1/60)<P.goal){goalShown=k;toast('Tagesziel erreicht! Stark – deine Serie läuft weiter.')}
  }
  renderHead();
},1000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush()});
addEventListener('pagehide',flush);

function renderHead(){
  const k=dk(),m=mins(k),s=Math.round(m*60);
  $('#ringTime').textContent=Math.floor(s/60)+':'+pad(s%60);
  $('#ringGoal').textContent='von '+P.goal+' Min. heute';
  $('#ringArc').style.strokeDashoffset=326.7*(1-clamp(m/P.goal,0,1));
  const ed=examDays();
  const ch=['Serie: '+streak()+(streak()===1?' Tag':' Tage'),'Fällig: '+dueCount(),ed!==null&&ed>=0?'Prüfung in '+ed+' Tagen':null,store&&store.kind==='local'?'Nur in diesem Browser gespeichert':null].filter(Boolean);
  const h=ch.map(c=>'<span class="chip">'+esc(c)+'</span>').join('');
  if($('#hchips').innerHTML!==h)$('#hchips').innerHTML=h;
}

/* queue */
const inFilter=v=>(P.lv==='all'||v.lv===P.lv)&&(P.th==='all'||v.th===P.th);
const PM=()=>P.mode==='prep';
const keyOf=v=>PM()?'p_'+v.id:v.id;
const idOf=k=>k.startsWith('p_')?k.slice(2):k;
const pool=()=>V.filter(v=>inFilter(v)&&(!PM()||v.pr));
function dueList(){const lim=Date.now()+15*60e3;return pool().map(keyOf).filter(k=>C[k]&&C[k].st!=='known'&&C[k].due<=lim).sort((a,b)=>C[a].due-C[b].due)}
function dueCount(){const lim=Date.now()+15*60e3,ids=new Set(V.map(v=>v.id));let n=0;for(const k in C){const c=C[k];if(c&&c.st!=='known'&&c.due<=lim&&ids.has(idOf(k)))n++}return n}
function newLeft(){const d=D[dk()]||{};return Math.max(0,P.newPer+(d.b||0)-(PM()?(d.np||0):(d.n||0)))}
function newList(){
  const pr=P.prio||[];
  return pool().filter(v=>!C[keyOf(v)]).sort((a,b)=>{const pa=pr.indexOf(a.id),pb=pr.indexOf(b.id);if(pa!==pb)return(pa<0?1e9:pa)-(pb<0?1e9:pb);if(a.own!==b.own)return a.own?-1:1;return hash(a.id)-hash(b.id)}).slice(0,newLeft()).map(keyOf);
}

/* speech */
let curBtn=null;
async function say(text,btn){
  text=plain(text);lastAct=Date.now();
  if(curBtn)curBtn.classList.remove('on');curBtn=btn||null;if(btn)btn.classList.add('on');
  const done=()=>{if(btn)btn.classList.remove('on');if(curBtn===btn)curBtn=null};
  if(P.voice==='claude'&&tts){
    try{await tts.speak(text,{language:'de',rate:P.rate});done();return true}
    catch(e){if(e&&e.code==='not_granted')tts=null;if(e&&e.code==='viewer_stopped'){done();return false}}
  }
  if('speechSynthesis' in window){
    return new Promise(res=>{
      try{
        const u=new SpeechSynthesisUtterance(text);u.lang=P.accent==='ch'?'de-CH':'de-DE';u.rate=P.rate;
        const vs=speechSynthesis.getVoices();const v=vs.find(x=>x.lang===u.lang)||vs.find(x=>/^de/i.test(x.lang));if(v)u.voice=v;
        u.onend=u.onerror=()=>{done();res(true)};speechSynthesis.cancel();speechSynthesis.speak(u);
      }catch{done();res(false)}
    });
  }
  done();toast('Keine Sprachausgabe in diesem Browser verfügbar.');return false;
}
if('speechSynthesis' in window)try{speechSynthesis.getVoices()}catch{}
let shTimer,shSrc='';
async function shadowing(text){
  shSrc=text;const sh=$('#shadow');clearInterval(shTimer);
  $('#shTitle').textContent='Hör genau zu …';$('#shText').textContent=plain(text);sh.classList.add('show');
  await say(text);
  let n=Math.max(3,Math.round(plain(text).split(/\s+/).length*0.55));
  $('#shTitle').textContent='Jetzt du: Sprich laut nach!';
  const tickS=()=>{$('#shText').textContent=plain(text)+'  ·  '+n+' s';if(n--<=0){clearInterval(shTimer);$('#shTitle').textContent='Gut gemacht. Achte auf Betonung und Melodie.';setTimeout(()=>sh.classList.remove('show'),3500)}};
  tickS();shTimer=setInterval(()=>{lastAct=Date.now();tickS()},1000);
}
$('#shAgain').onclick=()=>shadowing(shSrc);

/* detail block */
function exHTML(v){return v.ex.map((e,i)=>`<div class="ex"><span class="ctx">${esc(e[2]||'')}</span><p>${marked(e[0])}</p>${e[1]?`<div class="en">${esc(e[1])}</div>`:''}<div class="row" style="margin-top:6px"><button class="say" data-say="${esc(v.id)}|${i}">Anhören</button><button class="say" data-shadow="${esc(v.id)}|${i}">Nachsprechen</button></div></div>`).join('')}
function prepBox(v){
  const[b,p,k]=v.pr;const w=WO[p];
  return`<div class="prepbox"><div class="big2">${esc(disp(b))} ${pill(p,k)}</div>${w?`<small>Frage nach einer Sache: <b>${w}?</b> · Rückverweis: <b>${w.replace(/^wo/,'da')}</b> · nach einer Person: <b>${esc(p)} ${k==='Akk'?'wen':'wem'}?</b></small>`:''}</div>`;
}
function prepOpts(v){const p=v.pr[1];const o=PREPS.filter(x=>x!==p).sort((a,b)=>hash(v.id+a)-hash(v.id+b)).slice(0,5);o.push(p);return o.sort((a,b)=>hash(a+v.id)-hash(b+v.id))}
function detailHTML(v){
  const hasUsage=v.reg||v.tip||(v.col&&v.col.length);
  return `<div class="mean">${esc(v.en)}</div>${v.pr?prepBox(v):''}${v.kas?`<div class="prepbox"><div class="big2">${esc(disp(v.w.split(' ')[0]))} ist eine Präposition mit ${pill('',v.kas)}</div></div>`:''}
  ${(v.ipa||v.st||v.g)?`<dl class="kv">
   ${v.ipa||v.st?`<dt>Aussprache</dt><dd>${v.st?`<b>${esc(disp(v.st))}</b>`:''}${v.ipa?` <span class="ipa mute">[${esc(v.ipa)}]</span>`:''}</dd>`:''}
   ${v.g?`<dt>Grammatik</dt><dd>${esc(disp(v.g))}</dd>`:''}
  </dl>`:''}
  ${hasUsage?`<div class="usage"><h3>Gebrauch &amp; Tipps</h3>
   ${v.reg?`<p class="reg"><span class="regLabel">Register</span> ${esc(v.reg)}</p>`:''}
   ${v.col&&v.col.length?`<p class="col"><span class="regLabel">Passt zu</span> ${v.col.map(c=>esc(disp(c))).join(' · ')}</p>`:''}
   ${v.tip?`<div class="tip">${esc(disp(v.tip))}</div>`:''}
  </div>`:''}
  <h3 class="exh">So benutzt man es</h3>
  ${exHTML(v)||'<p class="mute">Noch kein Beispiel.</p>'}`;
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-say],[data-shadow],[data-sayw]');if(!b)return;
  if(b.dataset.sayw){const v=byId(b.dataset.sayw);if(v)say(v.w.replace(/^(etw\.|jemandem|jemanden|sich)\s/,'$1 ').replace(/\+.*$/,''),b);return}
  const [id,i]=(b.dataset.say||b.dataset.shadow).split('|');const v=byId(id);if(!v)return;
  const t=v.ex[+i][0];
  if(b.dataset.say)say(t,b);else shadowing(t);
});

/* study */
const S={q:[],cur:null,shown:false,ex:0,done:0,res:null,started:false};
function startSession(){S.q=[...dueList(),...newList()];S.done=0;S.started=true;nextCard()}
function nextCard(){
  S.cur=S.q.shift()||null;S.res=null;
  const v=S.cur&&byId(idOf(S.cur));S.pp=S.pk=null;
  S.shown=!!v&&!C[S.cur]&&!PM();
  if(v){const cands=v.ex.map((e,i)=>[e,i]).filter(([e])=>e[0].includes('[['));S.ex=cands.length?cands[hash(v.id+(C[v.id]?.reps||0))%cands.length][1]:-1}
  renderStudy();
}
function rate(g){
  const id=S.cur;if(!id)return;const now=Date.now(),k=dk(),d=day(k);
  const wasNew=!C[id];
  C[id]=sched(C[id]||{},g,now);d.r=(d.r||0)+1;if(wasNew){if(id.startsWith('p_'))d.np=(d.np||0)+1;else{d.n=(d.n||0)+1;P.prio=(P.prio||[]).filter(x=>x!==id);saveP()}}
  store.saveC(id);store.saveD(k);
  if(g===1)S.q.splice(Math.min(3,S.q.length),0,id);
  S.done++;nextCard();
}
const norm=s=>plain(s).toLowerCase().replace(/ß/g,'ss').replace(/[.,!?;:«»"'()–-]/g,' ').replace(/\s+/g,' ').trim();
function lev(a,b){const m=a.length,n=b.length;const d=Array.from({length:m+1},(_,i)=>[i]);for(let j=1;j<=n;j++)d[0][j]=j;for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[m][n]}
function check(){
  const v=byId(idOf(S.cur));const e=v.ex[S.ex][0];const ans=[...e.matchAll(/\[\[(.+?)\]\]/g)].map(m=>m[1]).join(' ');
  const typed=($('#ans')?.value||'');const a=norm(typed),b=norm(ans);
  S.res=a===b?['ok','Richtig! ']:lev(a,b)<=2&&a?['ok','Fast richtig – achte auf die Schreibweise: ']:['bad','Lösung: '];
  S.res.push(disp(ans));S.typed=typed;S.shown=true;renderStudy();
}

function filterBar(){
  const ths=['all',...new Set(V.map(v=>v.th))];
  return `<div class="row" style="margin-bottom:14px;justify-content:space-between">
   <div class="seg" role="group" aria-label="Übungsart">${[['rec','Bedeutung & Gebrauch'],['cloze','Lückentext'],['prep','Präpositionen']].map(([k,t])=>`<button data-mode="${k}" aria-pressed="${P.mode===k}">${t}</button>`).join('')}</div>
   <div class="row"><select id="fLv" aria-label="Niveau" style="width:auto">${[['all','Alle Niveaus'],['B2','B2'],['C1','C1'],['Eigene','Eigene']].map(([k,t])=>`<option value="${k}" ${P.lv===k?'selected':''}>${t}</option>`).join('')}</select>
   <select id="fTh" aria-label="Thema" style="width:auto">${ths.map(t=>`<option value="${esc(t)}" ${P.th===t?'selected':''}>${t==='all'?'Alle Themen':esc(t)}</option>`).join('')}</select></div></div>`;
}
function renderStudy(){
  if(route()!=='lernen')return;
  const app=$('#app');
  if(!S.started){
    app.innerHTML=filterBar()+`<div class="box hero" style="text-align:center;padding:36px 18px"><h2 style="font-size:30px">Bereit?</h2><p class="mute">${PM()?'Präpositionen-Training: ':''}${dueList().length} Wiederholungen fällig · ${newList().length} neue ${PM()?'Verbindungen':'Wörter'} für heute</p>${PM()?'<p style="max-width:560px;margin:0 auto 14px">Du siehst ein Verb, Nomen oder Adjektiv und wählst die passende Präposition und den Kasus. Danach siehst du Beispiele aus dem Alltag.</p>':''}<button class="cta" id="go">Lernen starten</button><p class="mute" style="font-size:14px;margin-top:14px">Tasten: Leertaste = aufdecken · 1–4 = bewerten</p></div>`;
    bindFilters();$('#go').onclick=startSession;return;
  }
  const v=S.cur&&byId(idOf(S.cur));
  if(!v){
    app.innerHTML=filterBar()+`<div class="box hero" style="text-align:center;padding:36px 18px"><h2 style="font-size:30px">Fertig für jetzt!</h2><p>${S.done} Karten in dieser Runde. Morgen kommen die nächsten Wiederholungen – genau zum richtigen Zeitpunkt.</p><div class="row" style="justify-content:center"><button class="cta" id="more">10 weitere neue Wörter</button><a href="#heute"><button>Zur Übersicht</button></a></div></div>`;
    bindFilters();$('#more').onclick=()=>{const d=day(dk());d.b=(d.b||0)+10;store.saveD(dk());startSession()};return;
  }
  const isNew=!C[S.cur],cloze=P.mode==='cloze'&&S.ex>=0&&!isNew;
  const iv=ivls(C[S.cur],Date.now());
  let front;
  if(PM()){
    const[b,p,k]=v.pr;const cls=(o,c)=>S.shown?(o===c?'right':(S.pp===o||S.pk===o)?'wrong':''):'';
    front=`<p class="mute" style="margin:0 0 6px">Welche Präposition – und welcher Kasus?</p><p class="word">${esc(disp(b))} <span class="gap" style="min-width:70px">${S.shown?esc(p):'?'}</span></p><p class="mute">${esc(v.en)}</p>
    <div class="choices" role="group" aria-label="Präposition">${prepOpts(v).map(o=>`<button data-pp="${esc(o)}" aria-pressed="${S.pp===o}" class="${cls(o,p)}" ${S.shown?'disabled':''}>${esc(o)}</button>`).join('')}</div>
    <div class="choices" role="group" aria-label="Kasus">${['Akk','Dat'].map(o=>`<button data-pk="${o}" aria-pressed="${S.pk===o}" class="${cls(o,k)}" ${S.shown?'disabled':''}>+ ${CASE[o]}</button>`).join('')}</div>`;
  }else if(cloze){
    const e=v.ex[S.ex];
    const sent=S.shown?marked(e[0]):esc(disp(e[0])).replace(/\[\[(.+?)\]\]/g,'<span class="gap">&nbsp;</span>');
    front=`<div class="cloze">${sent}</div><p class="mute">${esc(e[1])}</p>${S.shown?'':`<div class="row" style="max-width:520px;margin:10px auto 0"><input id="ans" placeholder="Fehlende Wörter eingeben" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1"><button id="chk" class="cta" style="font-size:16px">Prüfen</button></div><p class="mute" style="font-size:14px">Hinweis: ${esc(disp(v.w))}</p>`}`;
  }else{
    front=`<p class="word">${esc(disp(v.w))}</p><button class="say" data-sayw="${esc(v.id)}">Wort anhören</button>`;
  }
  app.innerHTML=filterBar()+`<p class="mute" style="font-size:15px">Noch ${S.q.length+1} in dieser Runde · ${S.done} erledigt</p>
  <div class="card"><div class="top"><span class="tag lv">${esc(v.lv)}</span><span class="tag">${esc(v.t)}</span><span class="tag">${esc(v.th)}</span>${isNew&&!PM()?'<span class="tag new">Neu – lies die Beispiele laut</span>':''}${v.pr?pill(v.pr[1],v.pr[2]).replace('class="pp"','class="pp" style="'+(PM()&&!S.shown?'display:none':'')+'"'):''}<span style="flex:1"></span><button class="say" id="known">Kenne ich schon</button></div>
   <div class="front">${front}${S.res?`<p class="res ${S.res[0]}">${esc(S.res[1]+S.res[2])}</p>`:''}
   ${!S.shown&&!cloze&&!PM()?`<button class="cta" id="show" style="margin-top:16px">Aufdecken</button>`:''}</div>
   ${S.shown?`<div class="back">${cloze||PM()?`<p class="word" style="font-size:26px;margin-top:14px">${esc(disp(v.w))}</p>`:''}${detailHTML(v)}</div>
   <div class="rate">${[['r1','Nochmal'],['r2','Schwer'],['r3','Gut'],['r4','Leicht']].map(([c,t],i)=>`<button class="${c}" data-g="${i+1}">${t}<small>${fmtI(iv[i])}</small></button>`).join('')}</div>`:''}
  </div>`;
  bindFilters();
  $('#show')&&($('#show').onclick=()=>{S.shown=true;renderStudy()});
  $('#chk')&&($('#chk').onclick=check);
  $('#ans')&&($('#ans').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();check()}},$('#ans').focus());
  app.querySelectorAll('[data-pp]').forEach(b=>b.onclick=()=>{S.pp=b.dataset.pp;evalPrep(v)});
  app.querySelectorAll('[data-pk]').forEach(b=>b.onclick=()=>{S.pk=b.dataset.pk;evalPrep(v)});
  $('#known').onclick=()=>{const k=S.cur;C[k]={st:'known',last:Date.now(),due:9e15};store.saveC(k);toast('Als bekannt markiert. Du findest es in der Wörterliste.');nextCard()};
  app.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>rate(+b.dataset.g));
}
function evalPrep(v){
  if(!S.pp||!S.pk){renderStudy();return}
  const[b,p,k]=v.pr;const ok=S.pp===p&&S.pk===k;
  S.res=[ok?'ok':'bad',ok?'Richtig! ':(S.pp===p?'Präposition stimmt, Kasus nicht: ':'Richtig ist: '),disp(b)+' '+p+' + '+CASE[k]];S.shown=true;renderStudy();
}
function bindFilters(){
  document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{const was=PM();P.mode=b.dataset.mode;saveP();if(S.started&&was!==PM())startSession();else renderStudy()});
  const re=()=>{saveP();if(S.started)startSession();else renderStudy()};
  $('#fLv')&&($('#fLv').onchange=e=>{P.lv=e.target.value;re()});
  $('#fTh')&&($('#fTh').onchange=e=>{P.th=e.target.value;re()});
}
document.addEventListener('keydown',e=>{
  if(route()!=='lernen'||!S.cur||e.target.matches('input,textarea,select'))return;
  if(e.key===' '&&!S.shown&&!PM()){e.preventDefault();if(P.mode!=='cloze'||S.ex<0||!C[S.cur]){S.shown=true;renderStudy()}}
  else if(S.shown&&/^[1-4]$/.test(e.key))rate(+e.key);
});

/* views */
const TASKS=[['vok','Wortschatz-Wiederholung','Alle fälligen Karten + neue Wörter hier in der App'],['input','45 Min. Lesen oder Hören','Echte Texte: Zeitung, Podcast, Nachrichten. Sammle 10–15 nützliche Sätze.'],['aus','15 Min. Aussprache','Nachsprechen (Shadowing): einen kurzen Clip, Betonung und Melodie kopieren.'],['schr','Schreiben (2× pro Woche)','Eine Prüfungsaufgabe mit Zeitlimit, danach Fehler ins Fehlerprotokoll.'],['spr','Sprechen (1–2× pro Woche)','Tandem oder Tutor: 5-Minuten-Vortrag, dann Diskussion.']];
const XT=[['lesen','Lesen'],['hoeren','Hören'],['schreiben','Schreiben'],['sprechen','Sprechen']];
function viewHeute(){
  const k=dk(),d=day(k),due=dueCount(),nl=newLeft();
  const CW=Object.entries(C).filter(([k])=>!k.startsWith('p_')).map(([,c])=>c);const learned=CW.filter(c=>c&&(c.st==='rev'||c.st==='learn')).length;
  const sure=CW.filter(c=>c&&(c.s||0)>=21&&c.st!=='known').length;
  const total=Object.keys(D).reduce((a,x)=>a+mins(x),0);
  let w7=0;for(let i=0;i<7;i++){const x=new Date();x.setDate(x.getDate()-i);w7+=mins(dk(x))}
  const ed=examDays();
  const now=new Date(),mon=new Date(now);mon.setDate(now.getDate()-((now.getDay()+6)%7));
  const wk=[...Array(7)].map((_,i)=>{const x=new Date(mon);x.setDate(mon.getDate()+i);return[x,mins(dk(x))]});
  const mx=Math.max(P.goal*1.3,...wk.map(w=>w[1]));
  const metW=wk.filter(w=>w[1]>=P.goal).length;
  const start=new Date(mon);start.setDate(mon.getDate()-15*7);
  let heat='';for(let i=0;i<16*7;i++){const x=new Date(start);x.setDate(start.getDate()+i);const m=mins(dk(x));const l=x>now?'':m<=0?'':m<P.goal/2?'l1':m<P.goal?'l2':'l3';heat+=`<i class="${l} ${dk(x)===k?'today':''}" title="${dk(x)}: ${Math.round(m)} Min."></i>`}
  $('#app').innerHTML=`
  ${store.kind==='local'?'<div class="notice">Dein Fortschritt wird in diesem Browser gespeichert. Für einen anderen Computer: unter <a href="#ziel">Mein Ziel</a> eine Sicherung herunterladen und dort wieder laden.</div>':''}
  <div class="grid g2">
    <div class="box hero">
      <h2 style="font-size:28px">${due+nl>0?'Heute warten '+(due+nl)+' Karten':'Alles erledigt für heute'}</h2>
      <p>${due} Wiederholungen fällig · ${nl} neue Wörter</p>
      <a href="#lernen"><button class="cta">${due+nl>0?'Jetzt lernen':'Trotzdem üben'}</button></a>
      <p class="mute" style="font-size:15px;margin-bottom:0">Die Uhr oben läuft automatisch, solange du hier aktiv bist. Zeit ausserhalb der App kannst du unten nachtragen.</p>
    </div>
    <div class="box"><h2>Tagesplan</h2>
      ${TASKS.map(([id,t,s])=>`<label class="task" style="margin:0;font-weight:400"><input type="checkbox" data-task="${id}" ${d.t&&d.t[id]?'checked':''}><span><b>${t}</b><small>${s}</small></span></label>`).join('')}
    </div>
  </div>
  <div class="grid g4" style="margin-top:16px">
    <div class="box tile stat"><span>Serie</span><div class="big">${streak()}</div><span>Tage mit Tagesziel</span></div>
    <div class="box tile stat"><span>Wörter am Lernen</span><div class="big">${learned}</div><span>davon sicher: ${sure}</span></div>
    <div class="box tile stat"><span>Lernzeit gesamt</span><div class="big">${(total/60).toFixed(1)} h</div><span>Ø ${Math.round(w7/7)} Min./Tag (7 Tage)</span></div>
    <div class="box tile stat"><span>Prüfung</span><div class="big">${ed!==null&&ed>=0?ed:'–'}</div><span>${ed!==null&&ed>=0?'Tage bis '+esc(P.exam):'<a href="#ziel">Datum festlegen</a>'}</span></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="box"><h2>Diese Woche</h2><p class="mute" style="margin:0">${metW} von ${P.days} Zieltagen geschafft · Ziel ${P.goal} Min./Tag</p>
      <div class="week">${wk.map(([x,m])=>`<div><i class="${m>=P.goal?'met':''}" style="height:${Math.max(2,m/mx*82)}%"></i>${['Mo','Di','Mi','Do','Fr','Sa','So'][(x.getDay()+6)%7]}<br>${Math.round(m)}</div>`).join('')}</div>
    </div>
    <div class="box"><h2>Zeit nachtragen</h2><p class="mute" style="margin-top:0">Für Lernen ausserhalb der App – Buch, Podcast, Tandem.</p>
      <div class="row"><select id="xt" style="width:auto">${XT.map(([a,b])=>`<option value="${a}">${b}</option>`).join('')}</select>${[10,15,30,45].map(n=>`<button data-add="${n}">+${n} Min.</button>`).join('')}</div>
      <p class="mute" style="font-size:15px">Heute: App ${Math.round((d.s||0)/60)} Min.${XT.filter(([a])=>d.x&&d.x[a]).map(([a,b])=>' · '+b+' '+d.x[a]+' Min.').join('')}${Object.values(d.x||{}).some(Boolean)?' <button class="say" id="undoX">Nachtrag zurücksetzen</button>':''}</p>
    </div>
  </div>
  <div class="box" style="margin-top:16px"><h2>Die letzten 16 Wochen</h2><div class="heat">${heat}</div>
   <div class="legend">weniger <i style="background:var(--line)"></i><i style="background:var(--heat1)"></i><i style="background:var(--heat2)"></i><i style="background:var(--red)"></i> Ziel erreicht</div></div>`;
  document.querySelectorAll('[data-task]').forEach(c=>c.onchange=()=>{const d=day(k);d.t={...(d.t||{}),[c.dataset.task]:c.checked};store.saveD(k)});
  document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{const d=day(k),t=$('#xt').value;d.x={...(d.x||{}),[t]:(d.x?.[t]||0)+ +b.dataset.add};store.saveD(k);toast(b.dataset.add+' Min. '+XT.find(x=>x[0]===t)[1]+' eingetragen.');viewHeute()});
  $('#undoX')&&($('#undoX').onclick=()=>{const d=day(k);d.x={};store.saveD(k);viewHeute()});
}

let LF={q:'',lv:'all',t:'all',st:'all',pr:false,conn:false,view:'list'};
function viewWoerter(){
  const types=['all',...new Set(V.map(v=>v.t))];
  $('#app').innerHTML=`<h2 style="font-size:30px;margin-bottom:12px">Wörterliste</h2>
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));margin-bottom:14px">
   <input id="lq" placeholder="Suchen: Deutsch oder Englisch" value="${esc(LF.q)}">
   <select id="llv">${[['all','Alle Niveaus'],['B2','B2'],['C1','C1'],['Eigene','Eigene']].map(([k,t])=>`<option value="${k}" ${LF.lv===k?'selected':''}>${t}</option>`).join('')}</select>
   <select id="lt">${types.map(t=>`<option value="${esc(t)}" ${LF.t===t?'selected':''}>${t==='all'?'Alle Wortarten':esc(t)}</option>`).join('')}</select>
   <select id="lst">${[['all','Jeder Status'],['n','Neu'],['l','Am Lernen'],['s','Sicher'],['k','Bekannt']].map(([k,t])=>`<option value="${k}" ${LF.st===k?'selected':''}>${t}</option>`).join('')}</select>
  </div>
  <div class="row" style="justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:10px">
   <div class="row" style="flex-wrap:wrap;gap:14px">
    <label class="task" style="margin:0;border:0;padding:0"><input type="checkbox" id="lpr" ${LF.pr?'checked':''}><span><b>Nur mit fester Präposition</b></span></label>
    <label class="task" style="margin:0;border:0;padding:0"><input type="checkbox" id="lconn" ${LF.conn?'checked':''}><span><b>Nur Konnektoren &amp; Redewendungen</b></span></label>
   </div>
   <div class="seg" role="group" aria-label="Ansicht">${[['list','Liste'],['group','Nach Präposition']].map(([k,t])=>`<button data-view="${k}" aria-pressed="${LF.view===k}">${t}</button>`).join('')}</div></div>
  <p class="mute" id="lcount"></p><div class="list" id="list"></div>`;
  const draw=()=>{
    const q=LF.q.toLowerCase();
    const r=V.filter(v=>(LF.lv==='all'||v.lv===LF.lv)&&(LF.t==='all'||v.t===LF.t)&&(LF.st==='all'||status(v.id)[0]===LF.st)&&(!LF.conn||CONN_TYPES.includes(v.t))&&(!q||(v.w+' '+v.en+' '+v.ex.map(e=>e[0]).join(' ')).toLowerCase().includes(q)));
    const rr=(LF.pr||LF.view==='group')?r.filter(v=>v.pr):r;
    $('#lcount').textContent=rr.length+' Einträge';
    if(LF.view==='group'){
      const g={};for(const v of rr){const key=v.pr[1]+'|'+v.pr[2];(g[key]=g[key]||[]).push(v)}
      const order=Object.keys(g).sort((a,b)=>a.localeCompare(b,'de'));
      $('#list').innerHTML=order.map(key=>{const[p,k]=key.split('|');return`<div class="group"><div>${pill(p,k)} <span class="mute" style="font-size:14px">${g[key].length}</span></div><div class="row">${g[key].map(v=>`<button class="say" data-open="${esc(v.id)}">${esc(disp(v.pr[0]))}</button>`).join('')}</div></div>`}).join('')||'<p class="mute">Keine Treffer.</p>';
      return;
    }
    $('#list').innerHTML=rr.map(v=>{const[s,l]=status(v.id);return`<button class="item" data-open="${esc(v.id)}"><span><b>${esc(disp(v.w))}</b> ${v.pr?pill(v.pr[1],v.pr[2]):''}<span class="mute">${esc(v.en)} · ${esc(v.lv)} · ${esc(v.t)}</span></span><span class="st ${s}">${l}</span></button>`}).join('');
  };
  draw();
  $('#lq').oninput=e=>{LF.q=e.target.value;draw()};
  $('#llv').onchange=e=>{LF.lv=e.target.value;draw()};
  $('#lt').onchange=e=>{LF.t=e.target.value;draw()};
  $('#lst').onchange=e=>{LF.st=e.target.value;draw()};
  $('#lpr').onchange=e=>{LF.pr=e.target.checked;draw()};
  $('#lconn').onchange=e=>{LF.conn=e.target.checked;draw()};
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{LF.view=b.dataset.view;viewWoerter()});
  $('#list').onclick=e=>{const b=e.target.closest('[data-open]');if(b)openDetail(b.dataset.open)};
}
function openDetail(id){
  const v=byId(id);if(!v)return;const[s,l]=status(id);const c=C[id];
  $('#ovBody').innerHTML=`<div class="card"><div class="top"><span class="tag lv">${esc(v.lv)}</span><span class="tag">${esc(v.t)}</span><span class="st ${s}">${l}</span>${c&&c.due&&c.st!=='known'?`<span class="mute" style="font-size:14px">nächste Wiederholung: ${new Date(c.due).toLocaleDateString('de-CH')}</span>`:''}<span style="flex:1"></span><button id="ovX" aria-label="Schliessen">Schliessen</button></div>
  <div class="front" style="padding-bottom:6px"><p class="word">${esc(disp(v.w))}</p><button class="say" data-sayw="${esc(v.id)}">Wort anhören</button></div>
  <div class="back">${detailHTML(v)}<div class="row" style="margin-top:16px">
   ${!c?`<button id="prio" class="cta" style="font-size:16px">Als Nächstes lernen</button>`:''}
   ${c&&c.st==='known'?`<button id="unk">Doch wieder lernen</button>`:`<button id="kn">Kenne ich schon</button>`}
   ${v.own?`<button id="del" style="background:var(--soft);color:var(--redk)">Eigenen Eintrag löschen</button>`:''}</div></div></div>`;
  $('#ov').classList.add('show');
  const close=()=>{$('#ov').classList.remove('show');if(route()==='woerter')viewWoerter();if(route()==='eigene')viewEigene()};
  $('#ovX').onclick=close;$('#ovX').focus();
  $('#prio')&&($('#prio').onclick=()=>{P.prio=[id,...(P.prio||[]).filter(x=>x!==id)];saveP();toast('Kommt als nächstes neues Wort dran.');close()});
  $('#kn')&&($('#kn').onclick=()=>{C[id]={st:'known',last:Date.now(),due:9e15};store.saveC(id);close()});
  $('#unk')&&($('#unk').onclick=()=>{C[id]={st:'learn',s:0.5,d:6,reps:0,last:Date.now(),due:Date.now(),ivl:0};store.saveC(id);toast('Ist jetzt wieder in deinen Wiederholungen.');close()});
  $('#del')&&($('#del').onclick=()=>{delete U[id];store.delU(id);buildV();close()});
}
$('#ov').addEventListener('click',e=>{if(e.target.id==='ov')$('#ov').classList.remove('show')});
addEventListener('keydown',e=>{if(e.key==='Escape')$('#ov').classList.remove('show')});

function viewEigene(){
  const mine=V.filter(v=>v.own);
  $('#app').innerHTML=`<div class="grid g2">
  <div class="box"><h2>Satz sammeln</h2><p class="mute" style="margin-top:0">Wenn du beim Lesen oder Hören einen nützlichen Ausdruck findest, speichere den ganzen Satz. Eigene Wörter kommen beim Lernen zuerst dran.</p>
   <form id="fm">
    <label for="uw">Wort oder Ausdruck *</label><input id="uw" required placeholder="z. B. etw. in Kauf nehmen">
    <label for="uen">Bedeutung *</label><input id="uen" required placeholder="z. B. to accept (a disadvantage)">
    <label for="uex">Originalsatz</label><textarea id="uex" rows="2" placeholder="z. B. Für die schöne Aussicht nehmen wir den langen Weg in Kauf."></textarea>
    <label for="uexen">Übersetzung des Satzes</label><input id="uexen">
    <label for="usrc">Quelle</label><input id="usrc" placeholder="z. B. NZZ, SRF-Podcast, Gespräch im Büro">
    <label for="ug">Grammatik / Notiz</label><input id="ug" placeholder="z. B. nimmt in Kauf – nahm – hat in Kauf genommen">
    <p class="mute" style="font-size:14px">Für den Lückentext: markiere die Lücke mit [[ ]], z. B. «… [[nehmen]] wir den langen Weg [[in Kauf]].» Ohne Markierung wird der Ausdruck automatisch gesucht.</p>
    <button class="cta" type="submit">Speichern</button>
   </form></div>
  <div class="box"><h2>Meine Sammlung (${mine.length})</h2>
   ${mine.length?`<div class="list">${mine.slice().reverse().map(v=>{const[s,l]=status(v.id);return`<button class="item" data-open="${esc(v.id)}"><span><b>${esc(v.w)}</b><span class="mute">${esc(v.en)}</span></span><span class="st ${s}">${l}</span></button>`}).join('')}</div>`:'<p class="mute">Noch leer. Ziel: jeden Tag 3–5 Sätze aus echten Texten sammeln.</p>'}
  </div></div>`;
  $('#app').querySelector('.list')&&($('#app').querySelector('.list').onclick=e=>{const b=e.target.closest('[data-open]');if(b)openDetail(b.dataset.open)});
  $('#fm').onsubmit=e=>{
    e.preventDefault();
    const w=$('#uw').value.trim(),en=$('#uen').value.trim();if(!w||!en)return;
    let ex=$('#uex').value.trim();
    if(ex&&!ex.includes('[[')){const core=w.replace(/^(etw\.|jemandem|jemanden|sich)\s+/i,'').replace(/\s*\+.*$/,'').trim();const i=ex.toLowerCase().indexOf(core.toLowerCase());if(core&&i>=0)ex=ex.slice(0,i)+'[['+ex.slice(i,i+core.length)+']]'+ex.slice(i+core.length)}
    const id='u'+Date.now().toString(36);
    U[id]={id,w,en,ex,exen:$('#uexen').value.trim(),src:$('#usrc').value.trim(),g:$('#ug').value.trim(),at:Date.now()};
    store.saveU(id);buildV();toast('Gespeichert – kommt in deiner nächsten Lernrunde.');viewEigene();
  };
}

function viewZiel(){
  const ed=examDays();
  $('#app').innerHTML=`<div class="grid g2">
  <div class="box"><h2>Meine Verpflichtung</h2>
   <div class="pledge">Ich${P.name?', <b>'+esc(P.name)+'</b>,':''} verpflichte mich, an <b>${P.days} Tagen pro Woche</b> mindestens <b>${P.goal} Minuten</b> Deutsch zu lernen${P.exam?` – bis zur C1-Prüfung am <b>${esc(new Date(P.exam+'T12:00').toLocaleDateString('de-CH'))}</b>`:''}.</div>
   <p class="mute">${P.signed?'Unterschrieben am '+esc(new Date(P.signed).toLocaleDateString('de-CH'))+'. ':'Noch nicht unterschrieben. '}${ed!==null&&ed>=0?'Noch '+ed+' Tage – bei deinem Ziel sind das etwa '+Math.round(ed/7*P.days*P.goal/60)+' Lernstunden.':''}</p>
   <button class="cta" id="sign">${P.signed?'Neu unterschreiben':'Verpflichtung unterschreiben'}</button>
   <h3 style="margin-top:22px;font-size:18px">Warum das funktioniert</h3>
   <p style="font-size:16px">Ein festes, sichtbares Ziel und eine Serie machen es leichter, dranzubleiben. Für den Schritt von B2 zu C1 rechnet man mit einigen hundert Stunden – bei 10–12 Stunden pro Woche sind das etwa 6 bis 12 Monate.</p>
  </div>
  <div class="box"><h2>Einstellungen</h2>
   <label for="pn">Dein Name (für die Verpflichtung)</label><input id="pn" value="${esc(P.name)}">
   <label for="pg">Tagesziel: <span id="pgv">${P.goal}</span> Minuten</label><input id="pg" type="range" min="10" max="120" step="5" value="${P.goal}" style="padding:0">
   <label for="pd">Lerntage pro Woche</label><select id="pd">${[3,4,5,6,7].map(n=>`<option ${P.days===n?'selected':''}>${n}</option>`).join('')}</select>
   <label for="pnp">Neue Wörter pro Tag</label><select id="pnp">${[5,10,15,20,30].map(n=>`<option ${P.newPer===n?'selected':''}>${n}</option>`).join('')}</select>
   <label for="pe">Prüfungsdatum</label><input id="pe" type="date" value="${esc(P.exam)}">
   <label for="pa">Aussprache-Modell</label><select id="pa"><option value="de" ${P.accent==='de'?'selected':''}>Deutschland (Bundesdeutsch)</option><option value="ch" ${P.accent==='ch'?'selected':''}>Schweiz (Schweizer Hochdeutsch)</option></select>
   <p class="mute" style="font-size:14px;margin:4px 0">Beide sind korrekt. Wähle eins und bleib dabei. Das Modell gilt für die Browser-Stimme.</p>
   <label for="pr">Sprechtempo: <span id="prv">${P.rate}</span></label><input id="pr" type="range" min="0.7" max="1.2" step="0.05" value="${P.rate}" style="padding:0">
   <label class="task" style="margin-top:14px"><input type="checkbox" id="pss" ${P.ss?'checked':''}><span><b>Schweizer Schreibweise</b><small>ss statt ß anzeigen (Massnahme, äussern)</small></span></label>
   <button id="test" style="margin-top:8px">Stimme testen</button>
  </div></div>
  <div class="box" style="margin-top:16px"><h2>Fortschritt sichern und übertragen</h2>
   <p style="margin-top:0">Dein Fortschritt liegt nur in diesem Browser. Lade regelmässig eine Sicherung herunter (z. B. einmal pro Woche). Auf einem anderen Computer öffnest du die App und lädst die Datei mit «Sicherung laden».</p>
   <div class="row"><button class="cta" id="exp" style="font-size:16px">Sicherung herunterladen</button><button id="impb">Sicherung laden</button><input type="file" id="imp" accept=".json,application/json" hidden></div>
   <p class="mute" style="font-size:14px">Achtung: Beim Laden wird der Fortschritt in diesem Browser durch die Sicherung ersetzt.</p>
  </div>`;
  const up=(k,v)=>{P[k]=v;saveP();renderHead()};
  $('#pn').onchange=e=>{up('name',e.target.value.trim().slice(0,60));viewZiel()};
  $('#pg').oninput=e=>{$('#pgv').textContent=e.target.value;up('goal',+e.target.value)};
  $('#pd').onchange=e=>{up('days',+e.target.value);viewZiel()};
  $('#pnp').onchange=e=>up('newPer',+e.target.value);
  $('#pe').onchange=e=>{up('exam',e.target.value);viewZiel()};
  $('#pa').onchange=e=>{up('accent',e.target.value);viewZiel()};
  $('#pr').oninput=e=>{$('#prv').textContent=e.target.value;up('rate',+e.target.value)};
  $('#pss').onchange=e=>up('ss',e.target.checked);
  $('#test').onclick=e=>say('Für Rückfragen stehe ich Ihnen gerne zur Verfügung.',e.target);
  $('#exp').onclick=()=>{flush();const data=JSON.stringify({app:'wortschatz',v:1,at:Date.now(),P,C,D,U});const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download='wortschatz-sicherung-'+dk()+'.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);toast('Sicherung heruntergeladen.')};
  $('#impb').onclick=()=>$('#imp').click();
  $('#imp').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(d.app!=='wortschatz'||!d.C||!d.D)throw 0;if(!confirm('Fortschritt in diesem Browser durch die Sicherung vom '+new Date(d.at).toLocaleDateString('de-CH')+' ersetzen?'))return;P={...DEF,...d.P};C=d.C;D=d.D;U=d.U||{};store.saveP();store.saveC();store.saveD();store.saveU();buildV();toast('Sicherung geladen.');render()}catch{toast('Diese Datei ist keine gültige Sicherung.')}e.target.value=''};
  $('#sign').onclick=()=>{up('signed',Date.now());toast('Unterschrieben. Viel Erfolg – jeden Tag ein Stück!');viewZiel()};
}

/* routing */
const ROUTES=['heute','lernen','woerter','eigene','ziel'];
const route=()=>{const h=location.hash.slice(1);return ROUTES.includes(h)?h:'heute'};
function render(){
  if(!ready)return;
  const r=route();
  document.querySelectorAll('nav a').forEach(a=>a.setAttribute('aria-current',a.hash==='#'+r?'page':'false'));
  if(r==='heute')viewHeute();else if(r==='lernen')renderStudy();else if(r==='woerter')viewWoerter();else if(r==='eigene')viewEigene();else viewZiel();
  renderHead();
}
addEventListener('hashchange',()=>{$('#ov').classList.remove('show');render();scrollTo(0,0)});

/* PWA */
if('serviceWorker' in navigator){
  addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').catch(()=>{})});
}

/* boot */
(async()=>{
  try{
    const res=await fetch('vocab.json');BASE=await res.json();
  }catch(e){$('#app').innerHTML='<div class="notice">Der Wortschatz konnte nicht geladen werden. Bitte Seite neu laden.</div>';return}
  $('#app').innerHTML='<p class="mute">Verbinde mit deinem Konto …</p>';
  await initStore();
  try{
    const data=await Promise.race([store.load(),timeout(15000,'t')]);
    if(data==='t')throw new Error('timeout');
    P={...DEF,...(data.P||{})};C=data.C||{};D=data.D||{};U=data.U||{};
  }catch(e){
    console.warn(e);
    $('#app').innerHTML='<div class="notice">Dein Fortschritt konnte gerade nicht geladen werden. Damit nichts überschrieben wird, ist die App pausiert.</div><button class="cta" onclick="location.reload()">Erneut versuchen</button>';
    return;
  }
  buildV();ready=true;render();
})();
}
