import {Chess} from "../vendor/chess.js";
import {search} from "./engine.js";
import {cloud,storageMode} from "./store.js";
export {storageMode};
const levels=[
  {key:"Gukesh",label:"Easy",name:"گوکش دوماراجو",skill:0,nodes:1200},
  {key:"Erigaisi",label:"Club",name:"آرجون اریگایسی",skill:4,nodes:4500},
  {key:"Nakamura",label:"Advanced",name:"هیکارو ناکامورا",skill:9,nodes:12000},
  {key:"Caruana",label:"Master",name:"فابیانو کاروانا",skill:15,nodes:40000},
  {key:"Carlsen",label:"GrandMaster",name:"مگنوس کارلسن",skill:20,nodes:100000}
];
const results={"1-0":"برد","0-1":"باخت","1/2-1/2":"مساوی","*":""};
let record,book;
const uci=m=>m.from+m.to+(m.promotion||"");
const decode=s=>({from:s.slice(0,2),to:s.slice(2,4),promotion:s[4]});
const moves=g=>g.rounds.flatMap(r=>r.reply?[r.uci,r.reply]:[r.uci]);
function board(g){const b=new Chess();for(const s of moves(g))b.move(decode(s));return b;}
const pick=xs=>xs[Math.floor(Math.random()*xs.length)];
function finish(g,b){
  if(b.isCheckmate()){g.result=b.turn()==="b"?"1-0":"0-1";g.reason="کیش‌ومات";}
  else if(b.isDraw()){
    g.result="1/2-1/2";g.reason=b.isStalemate()?"پات":b.isThreefoldRepetition()?"تکرار سه‌باره":b.isInsufficientMaterial()?"مهرهٔ ناکافی":"قانون پنجاه حرکت";
  }
  return g.result!=="*";
}
function lesson(b,m){
  const capa=(sec,idea)=>({book:"مبانی شطرنج · کاپابلانکا · بخش "+sec,url:"https://www.gutenberg.org/ebooks/33870",idea});
  if(m.promotion)return capa("۲","پیاده در آستانهٔ ارتقاست. کیش‌های فوری و ارزش مهرهٔ جدید را حساب کن.");
  if(b.isCheck())return capa("۴","شاه در کیش است. گرفتن مهاجم، بستن مسیر کیش و جابه‌جایی شاه را مقایسه کن.");
  if(m.piece==="r" && !b.board().flat().some(p=>p?.type==="p" && p.square[0]===m.to[0])){
    return {book:"سیستم من · نیمزوویچ · فصل ۲",url:"https://lichess.org/study/T5T0MhwR",idea:"رخ به ستونی بدون پیاده می‌رود. خانه‌های نفوذ در این ستون را پیدا کن."};
  }
  if(m.san.includes("+")||m.san.includes("#"))return capa("۲۰","کیش حریف را مجبور به پاسخ می‌کند. پاسخ‌های قانونی او را بررسی کن.");
  if(m.captured)return capa("۵","پس از گرفتن، زنجیرهٔ پس‌گرفتن‌ها را حساب و ارزش مهره‌های باقی‌مانده را مقایسه کن.");
  if(b.moveNumber()<=12)return ["d4","e4","d5","e5"].includes(m.to)?capa("۷","این حرکت مرکز را اشغال می‌کند. ببین کدام مهره‌ها از خانهٔ مقصد پشتیبانی می‌کنند."):capa("۶","بعد از حرکت پیشنهادی، آزادی اسب‌ها و فیل‌ها و آمادگی برای قلعه را مقایسه کن.");
  return capa("۲۰","قوی‌ترین پاسخ حریف را پیدا کن. این حرکت چه تهدیدی ایجاد یا خنثی می‌کند؟");
}
function summary(g){
  const counts={"درست":0,"کم‌دقت":0,"اشتباه":0,"خطای بزرگ":0};
  for(const r of g.rounds)counts[r.grade]++;
  const n=g.rounds.length, solo=g.rounds.filter(r=>!r.assisted);
  const percent=(x,len)=>len?Math.round(1000*x/len)/10:null;
  const independent=percent(solo.filter(r=>r.grade==="درست").length,solo.length);
  return {counts,wrong:counts["اشتباه"]+counts["خطای بزرگ"],total:n,pct:percent(counts["درست"],n),solo:independent,independent:solo.length,
    assessment:solo.length<8?"برای ارزیابی مستقل به ۸ حرکت بدون راهنما نیاز است.":independent>=80?"در این بازی بیشتر تصمیم‌های مستقلت به انتخاب موتور نزدیک بودند.":independent>=50?"دقت تصمیم‌های مستقل در این بازی متوسط بود. حرکت دارای بیشترین افت را مرور کن.":"دقت مستقل پایین بود. پیش از حرکت، کیش‌ها و گرفتن‌های حریف را بررسی کن.",
    worst:n?g.rounds.reduce((k,r,i,a)=>r.loss>a[k].loss?i:k,0):null};
}
function view(rec){
  if(!rec)return null;
  const g=rec.raw,b=board(g),over=g.result!=="*";
  const pieces={};for(const p of b.board().flat())if(p)pieces[p.square]=p.color==="w"?p.type.toUpperCase():p.type;
  return {...g,id:rec.id,version:rec.version,result:results[g.result],pieces,legal:over?[]:b.moves({verbose:true}).map(uci),last:moves(g).at(-1)||"",
    check:b.isCheck(),report:over?summary(g):null,history:g.rounds.map(r=>({white:r.san,black:r.black||"",source:r.source||""}))};
}
async function reply(g,b){
  const l=levels[g.level],path=moves(g);
  if(!book){const r=await fetch(new URL("./openings.json",import.meta.url));if(!r.ok)throw new Error("فهرست شروع‌بازی بارگیری نشد.");book=await r.json();}
  const matches=book[l.key].filter(x=>x.line.length>path.length && path.every((m,i)=>x.line[i]===m));
  if(matches.length){const row=pick(matches);return [row.line[path.length],"نروژ ۲۰۲۵ · دور "+row.round];}
  if(g.level===0 && Math.random()<.4)return [uci(pick(b.moves({verbose:true}))),"تمرین آسان"];
  return [(await search(path,l)).move,"Stockfish"];
}
async function edit(g,action,data){
  const b=board(g), path=moves(g), key=b.fen().split(" ").slice(0,4).join(" ");
  if(action==="undo"){
    if(!g.rounds.length)throw new Error("حرکتی برای برگشت نیست.");
    g.rounds.pop();g.undos++;g.hint=null;return;
  }
  if(action==="resign"){g.result="0-1";g.reason="تسلیم";g.hint=null;return;}
  if(action==="hint" && g.hint)return;
  const legal=b.moves({verbose:true});
  const best=await search(path), suggestion=legal.find(m=>uci(m)===best.move);
  if(!suggestion)throw new Error("پیشنهاد موتور معتبر نیست.");
  if(action==="hint"){
    g.hint={san:suggestion.san,uci:best.move,...lesson(b,suggestion)};g.hints++;
    if(!g.seen.includes(key))g.seen.push(key);return;
  }
  const m=legal.find(m=>uci(m)===data.uci);
  if(!m||action!=="move")throw new Error("حرکت قانونی نیست.");
  const actual=data.uci===best.move?best.score:(await search(path,{only:data.uci})).score;
  const loss=Math.max(0,best.score-actual);
  const row={san:m.san,uci:data.uci,best:suggestion.san,loss,grade:loss<=50?"درست":loss<100?"کم‌دقت":loss<250?"اشتباه":"خطای بزرگ",assisted:g.seen.includes(key)};
  g.rounds.push(row);b.move(decode(row.uci));g.hint=null;
  if(!finish(g,b)){
    const [move,source]=await reply(g,b);
    const black=b.move(decode(move));Object.assign(row,{reply:move,black:black.san,source});finish(g,b);
  }
}
export async function api(route,data){
  if(route==="state"){record=await cloud("state");return {game:view(record),levels};}
  if(route==="stats")return cloud("stats");
  if(route==="new"){record=await cloud("new",data);return view(record);}
  if(!record||record.id!==data.id||record.version!==data.version||record.raw.result!=="*")throw new Error("ابتدا همگام‌سازی کن.");
  const raw=JSON.parse(JSON.stringify(record.raw));
  await edit(raw,route.split("/")[1],data);
  const saved=await cloud("save",{id:record.id,version:record.version,raw});
  record={...record,version:saved.version,raw};return view(record);
}
