import {api,storageMode} from "./session.js";
"use strict";
const $ = id => document.getElementById(id);
const tg = window.Telegram?.WebApp;
const fa = new Intl.NumberFormat("fa-IR", {maximumFractionDigits:1});
const num = value => value == null ? "—" : fa.format(value);
const pct = value => value == null ? "—" : num(value) + "٪";
const files = "abcdefgh";
const names = {p:"پیاده",n:"اسب",b:"فیل",r:"رخ",q:"وزیر",k:"شاه"};
let game, levels = [], page = "", selected = "", busy = false, drag = null;
function el(tag, value, cls) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (cls) node.className = cls;
  return node;
}
function table(head, rows) {
  const wrap = el("div",undefined,"overflow"), t = el("table",undefined,"moves-table");
  const tr = t.createTHead().insertRow();
  head.forEach(s => tr.append(el("th",s)));
  const body = t.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    row.forEach(v => line.insertCell().append(el("bdi",v)));
  }
  wrap.append(t); return wrap;
}
function pieceUrl(p){return new URL("../pieces/"+(p===p.toUpperCase()?"w":"b")+p.toLowerCase()+".svg",import.meta.url).href;}
function show(id) {
  page = id;
  ["lobby","play","stats"].forEach(key => $(key).hidden = key !== id);
  $("nav").hidden = false;
  $("nav").textContent = id === "stats" ? "برگشت به بازی" : "آمار من";
}
function lock(flag) {
  busy = flag;
  document.body.classList.toggle("busy",flag);
  document.querySelectorAll("button:not(.sq)").forEach(b => b.disabled = flag);
  if (!flag && game) $("undo").disabled = !game.history.length;
}
async function run(work, message="") {
  if (busy) return;
  lock(true); $("status").textContent = message; $("sync").hidden = true;
  try { await work(); }
  catch (e) { $("status").textContent = e.message; $("sync").hidden = false; }
  finally { lock(false); }
}
function lobby() {
  show("lobby");
  $("levels").replaceChildren(...levels.map((l,i) => {
    const b = el("button",undefined,"level");
    b.append(el("strong",l.name),el("bdi",l.label));
    b.onclick = () => run(async () => {
      game = await api("new",{level:i,previous:game?.id ?? null}); render();
    },"در حال چیدن مهره‌ها…"); return b;
  }));
  $("status").textContent = "";
}
function renderBoard(position=game) {
  const dest = new Set(position.legal.filter(m => m.startsWith(selected) && selected).map(m => m.slice(2,4)));
  const squares = [];
  for (let rank=8;rank>=1;rank--) for (let f=0;f<8;f++) {
    const s=files[f]+rank, p=position.pieces[s], b=el("button",undefined,"sq "+((f+rank)%2===0?"light":"dark"));
    b.dataset.s=s;
    b.setAttribute("aria-label",s+" "+(p? names[p.toLowerCase()]+" "+(p===p.toUpperCase()?"سفید":"سیاه"):"خالی"));
    if (position.last.slice(0,2)===s || position.last.slice(2,4)===s) b.classList.add("last");
    if (s===selected) b.classList.add("sel");
    if (dest.has(s)) b.classList.add("target");
    if ([position.hint?.uci.slice(0,2),position.hint?.uci.slice(2,4)].includes(s)) b.classList.add("tip");
    if (f===0) b.append(el("i",rank)); if (rank===1) b.append(el("em",files[f]));
    if (p) {const img=el("img");img.src=pieceUrl(p);img.alt="";img.draggable=false;b.append(img);}
    squares.push(b);
  }
  $("board").replaceChildren(...squares);
}
function render() {
  if (!game) {lobby();return;}
  selected="";show("play");renderBoard();
  const l=levels[game.level];
  $("opponent").replaceChildren(el("strong",l.name+" · "),el("bdi",l.label));
  $("turn").textContent=game.result || (game.check?"نوبت تو · کیش":"نوبت تو · سفید");
  $("status").textContent="";
  const h=game.hint, t=$("teaching");
  t.hidden=!h; t.replaceChildren();
  if(h) {
    const a=el("a",h.book);a.href=h.url;a.target="_blank";a.rel="noopener noreferrer";
    t.append(el("h3","پیشنهاد موتور"),el("bdi",h.san+" · "+h.uci.slice(0,2)+" → "+h.uci.slice(2,4)),el("p",h.idea),a);
  }
  ["undo","hint","resign"].forEach(k => $(k).hidden=Boolean(game.result));
  $("another").hidden=!game.result;
  $("history").replaceChildren(game.history.length ? table(["نوبت","سفید","سیاه","پاسخ حریف"],game.history.map((r,i)=>[num(i+1),r.white,r.black,r.source])) : el("p","هنوز حرکتی ثبت نشده است."));
  const a=$("analysis"), r=game.report;a.hidden=!r;a.replaceChildren();
  if(r) {
    a.append(el("h2",game.result+" · "+game.reason),el("div",pct(r.pct)+" حرکت درست","score"),
      el("p","از "+num(r.total)+" حرکت تو، "+num(r.counts["درست"])+" درست، "+num(r.counts["کم‌دقت"])+" کم‌دقت، "+num(r.counts["اشتباه"])+" اشتباه و "+num(r.counts["خطای بزرگ"])+" خطای بزرگ ثبت شد."),
      el("p","مجموع حرکت‌های غلط: "+num(r.wrong)+" · راهنما: "+num(game.hints)+" · برگشت: "+num(game.undos)),
      el("p","دقت مستقل: "+pct(r.solo)+" از "+num(r.independent)+" حرکت بدون راهنما. "+r.assessment));
    const w=game.rounds[r.worst];
    if(w && w.loss>0) a.append(el("p","بیشترین افت در حرکت "+num(r.worst+1)+" بود. انتخاب تو "+w.san+" و پیشنهاد موتور "+w.best+" بود."));
    if(game.rounds.length) a.append(table(["نوبت","تو","پیشنهاد","افت¹","ارزیابی","راهنما"],game.rounds.map((m,i)=>[num(i+1),m.san,m.best,num(m.loss),m.grade,m.assisted?"بله":"—"])),el("small","¹ صدم پیاده، با امتیاز قراردادی برای مات."));
  }
}
async function change(action,extra={}) {
  return run(async()=>{
    if(action==="move") {
      const from=extra.uci.slice(0,2), to=extra.uci.slice(2,4), pieces={...game.pieces};
      const piece=pieces[from];
      if(piece==="P" && from[0]!==to[0] && !pieces[to]) delete pieces[to[0]+from[1]];
      if(piece==="K" && from==="e1" && (to==="g1" || to==="c1")) {
        const short=to==="g1"; delete pieces[short?"h1":"a1"]; pieces[short?"f1":"d1"]="R";
      }
      delete pieces[from];pieces[to]=extra.uci[4]?.toUpperCase() || piece;
      selected="";renderBoard({...game,pieces,legal:[],hint:null,last:extra.uci});
      $("turn").textContent="نوبت حریف";
    }
    try {game=await api("turn/"+action,{id:game.id,version:game.version,...extra});}
    finally {render();}
  },
    action==="move"?"در حال بررسی حرکت و انتخاب پاسخ حریف…":"در حال بررسی…");
}
function pick(from,to) {
  const candidates=game.legal.filter(m=>m.startsWith(from+to));
  if(!candidates.length) return false;
  if(candidates.length===1) change("move",{uci:candidates[0]});
  else {
    $("choices").replaceChildren(...candidates.map(m=>{
      const b=el("button");b.setAttribute("aria-label",names[m[4]]);
      const img=el("img");img.src=pieceUrl(m[4].toUpperCase());img.alt=names[m[4]];b.append(img);
      b.onclick=()=>{$("promotion").close();change("move",{uci:m});};return b;
    }));$("promotion").showModal();
  }
  return true;
}
function tap(s) {
  if(!s||busy||game.result) return;
  if(selected && pick(selected,s)) return;
  selected=(selected!==s && game.legal.some(m=>m.startsWith(s)))?s:"";
  renderBoard();
}
const board=$("board");
board.onpointerdown=e=>{
  if(busy||!e.isPrimary||e.button!==0||game.result)return;
  const s=e.target.closest(".sq")?.dataset.s;if(!s)return;
  board.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,s,x:e.clientX,y:e.clientY,ghost:null};
};
function release(){if(drag?.ghost)drag.ghost.remove();drag=null;}
board.onpointercancel=release;
board.onlostpointercapture=release;
board.onpointermove=e=>{
  if(drag?.id!==e.pointerId || !game.legal.some(m=>m.startsWith(drag.s)))return;
  if(!drag.ghost && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7) {
    selected=drag.s;renderBoard();const img=el("img",undefined,"ghost");img.src=pieceUrl(game.pieces[drag.s]);
    img.style.width=board.clientWidth/8+"px";document.body.append(img);drag.ghost=img;
  }
  if(drag.ghost){drag.ghost.style.left=e.clientX+"px";drag.ghost.style.top=e.clientY+"px";}
};
board.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return;
  const s=document.elementFromPoint(e.clientX,e.clientY)?.closest(".sq")?.dataset.s;
  const {s:from,ghost}=drag;release();
  if(ghost){if(s!==from && s)pick(from,s);}else if(s===from)tap(s);
};
board.onclick=e=>{if(e.detail===0)tap(e.target.closest(".sq")?.dataset.s);};
async function stats() {
  const rows=await api("stats");show("stats");$("status").textContent="";
  $("records").replaceChildren(...rows.map((r,i)=>{
    const card=el("article",undefined,"stat-card"),title=el("div",undefined,"stat-head");
    title.append(el("strong",levels[i].name),el("bdi",levels[i].label));card.append(title,
      el("p","برد "+num(r.wins)+"　 باخت "+num(r.losses)+"　 مساوی "+num(r.draws)),
      el("small","حرکت غلط "+num(r.wrong)+"　 |　 حرکت درست "+pct(r.total?100*r.correct/r.total:null)));
    return card;
  }));
}
async function load(wantStats=false) {
  const state=await api("state");levels=state.levels;game=state.game;$("note").hidden=storageMode()==="telegram";
  if(wantStats)await stats();else render();
}
$("sync").onclick=()=>run(()=>load(page==="stats"));
$("nav").onclick=()=>run(()=>page==="stats"?load():stats());
$("undo").onclick=()=>change("undo");$("hint").onclick=()=>change("hint");
$("resign").onclick=()=>$("confirm").showModal();
$("yes").onclick=()=>{$("confirm").close();change("resign");};
$("no").onclick=()=>$("confirm").close();$("cancel").onclick=()=>$("promotion").close();
$("another").onclick=lobby;
tg?.ready();tg?.expand();tg?.setHeaderColor?.("#142a20");
run(()=>load(new URLSearchParams(location.search).get("view")==="stats"));
