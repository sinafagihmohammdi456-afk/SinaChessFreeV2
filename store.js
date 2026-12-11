// Storage without a server: Telegram CloudStorage (synced to your Telegram account),
// with a localStorage fallback when the page is opened outside Telegram.
const tg=window.Telegram?.WebApp;
const cs=tg?.CloudStorage && tg.isVersionAtLeast?.("6.9") ? tg.CloudStorage : null;
let cloudOn=Boolean(cs), probed=!cs;
export const storageMode=()=>cloudOn?"telegram":"browser";
const CHUNK=2500, LEVELS=5;
const timeout=(p,ms)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error("ذخیره‌سازی تلگرام پاسخ نداد. اتصال و VPN را بررسی کن.")),ms))]);
const call=(method,...args)=>timeout(new Promise((res,rej)=>cs[method](...args,(e,v)=>e?rej(new Error("خطای ذخیره‌سازی: "+e)):res(v))),method==="getItems"&&!probed?8000:20000);
// First call decides: if Telegram CloudStorage does not answer, fall back to this device only.
async function probe(){
  if(probed)return;
  try{await call("getItems",["meta"]);}catch{cloudOn=false;}
  probed=true;
}
async function getMany(keys){
  if(cloudOn)return call("getItems",keys);
  const out={};for(const k of keys)out[k]=localStorage.getItem("chess_"+k)||"";return out;
}
async function setOne(key,value){
  if(cloudOn)return call("setItem",key,value);
  localStorage.setItem("chess_"+key,value);
}
async function removeMany(keys){
  if(!keys.length)return;
  if(cloudOn)return call("removeItems",keys);
  for(const k of keys)localStorage.removeItem("chess_"+k);
}
const conflict=()=>new Error("وضعیت بازی تغییر کرده است. همگام‌سازی را بزن.");
const grade=loss=>loss<=50?"درست":loss<100?"کم‌دقت":loss<250?"اشتباه":"خطای بزرگ";
const chunkKeys=(parity,n)=>Array.from({length:n},(_,i)=>"g"+parity+"_"+i);
async function readMeta(){
  const {meta}=await getMany(["meta"]);
  return meta?JSON.parse(meta):null;
}
async function readGame(meta){
  if(!meta)return null;
  const keys=chunkKeys(meta.version%2,meta.n), data=await getMany(keys);
  const text=keys.map(k=>data[k]).join("");
  if(keys.some(k=>!data[k]))throw new Error("داده‌های ذخیره‌شدهٔ بازی ناقص است. همگام‌سازی را دوباره بزن.");
  return {id:meta.id,version:meta.version,raw:JSON.parse(text)};
}
async function writeGame(id,version,raw){
  const text=JSON.stringify(raw), parts=[];
  for(let i=0;i<text.length;i+=CHUNK)parts.push(text.slice(i,i+CHUNK));
  const parity=version%2, keys=chunkKeys(parity,parts.length);
  for(let i=0;i<parts.length;i++)await setOne(keys[i],parts[i]);
  const old=await readMeta();
  await setOne("meta",JSON.stringify({id,version,level:raw.level,result:raw.result,n:parts.length}));
  // remove stale chunks of the same parity left from an older, longer game
  const stale=[];for(let i=parts.length;i<parts.length+40;i++)stale.push("g"+parity+"_"+i);
  removeMany(stale).catch(()=>{});
  return old;
}
async function readStats(){
  const {stats}=await getMany(["stats"]);
  const s=stats?JSON.parse(stats):{};
  return {last:s.last??null,l:Array.from({length:LEVELS},(_,i)=>s.l?.[i]||[0,0,0,0,0,0])};
}
async function addStats(id,raw){
  const s=await readStats();
  if(s.last===id)return;
  let correct=0,wrong=0;
  for(const r of raw.rounds){if(r.loss<=50)correct++;if(r.loss>=100)wrong++;}
  const row=s.l[raw.level];
  row[0]+=raw.result==="1-0";row[1]+=raw.result==="0-1";row[2]+=raw.result==="1/2-1/2";
  row[3]+=raw.rounds.length;row[4]+=correct;row[5]+=wrong;
  await setOne("stats",JSON.stringify({last:id,l:s.l}));
}
export async function cloud(route,body){
  await probe();
  if(route==="state")return readGame(await readMeta());
  if(route==="stats"){
    const s=await readStats();
    return s.l.map(([wins,losses,draws,total,correct,wrong])=>({wins,losses,draws,total,correct,wrong}));
  }
  if(route==="new"){
    const level=body?.level, prev=await readMeta();
    if(!Number.isInteger(level)||level<0||level>=LEVELS)throw conflict();
    if((prev?.id??null)!==(body.previous??null)||prev?.result==="*")throw conflict();
    const raw={level,rounds:[],result:"*",reason:"",hint:null,hints:0,undos:0,seen:[]};
    const id=(prev?.id??0)+1, version=0;
    await writeGame(id,version,raw);
    return {id,version,raw};
  }
  if(route==="save"){
    const {id,version,raw}=body||{}, prev=await readMeta();
    if(!prev||prev.id!==id||prev.result!=="*"||prev.version!==version||!raw||prev.level!==raw.level)throw conflict();
    if(!Array.isArray(raw.rounds)||!["*","1-0","0-1","1/2-1/2"].includes(raw.result))throw conflict();
    for(const r of raw.rounds)if(!Number.isFinite(r.loss)||r.loss<0||grade(r.loss)!==r.grade)throw conflict();
    if(raw.result!=="*")await addStats(id,raw);
    // new version goes to the other chunk set; the meta write is the commit
    await writeGame(id,version+1,raw);
    return {version:version+1};
  }
  throw new Error("مسیر نامعتبر");
}
