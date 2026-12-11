const src=new URL("../vendor/stockfish-17.1-lite-single-03e3232.js",import.meta.url).href;
let worker, pending, ready;
function stop(error){
  if(worker)worker.terminate();
  worker=null;ready=null;
  if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(error);}
}
function until(command, match){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>stop(new Error("موتور دیر پاسخ داد. دوباره امتحان کن.")),60000);
    pending={resolve,reject,match,timer};worker.postMessage(command);
  });
}
async function boot(){
  worker=new Worker(src);
  worker.onerror=()=>stop(new Error("موتور بارگیری نشد. اتصال و پشتیبانی WebAssembly تلگرام را بررسی کن."));
  worker.onmessage=({data})=>{
    if(!pending || typeof data!=="string")return;
    const answer=pending.match(data);
    if(answer!==undefined){
      const p=pending;pending=null;clearTimeout(p.timer);p.resolve(answer);
    }
  };
  await until("uci",s=>s==="uciok"?true:undefined);
  worker.postMessage("setoption name Hash value 16");
  await until("isready",s=>s==="readyok"?true:undefined);
}
export async function search(moves,{nodes=14000,skill=20,only=""}={}){
  if(!ready)ready=boot();
  await ready;
  worker.postMessage("ucinewgame");
  worker.postMessage("setoption name Skill Level value "+skill);
  worker.postMessage("position startpos"+(moves.length?" moves "+moves.join(" "):""));
  let score=null;
  const answer=await until("go nodes "+nodes+(only?" searchmoves "+only:""),line=>{
    const m=line.match(/\bscore (cp|mate) (-?\d+)/);
    if(m && !line.includes("bound")) {
      const n=Number(m[2]);score=m[1]==="cp"?n:(n>0?10000-n:-10000-n);
    }
    if(line.startsWith("bestmove "))return {move:line.split(" ")[1],score};
  });
  if(!answer.move || (skill===20 && answer.score===null))throw new Error("موتور نتوانست این وضعیت را تحلیل کند.");
  return answer;
}
