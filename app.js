const APP_VERSION = "0.8.0";
const STORAGE_KEY = "vicious.matches.v2";
const BACKUP_KEY = "vicious.matches.backup.v2";
const LEGACY_KEY = "vicious.datasets.v1";
const MISSION_KEY = "vicious.mission.v2";
let currentView = "practice";
let modeFilter = "all";
let fixedFilter = "all";
const fixedLabels = {all:"総合",recruit:"パートナー急募",other:"それ以外"};
function partnerInfo(raw) {
  const valid = raw?.partnerType === "recruit" || raw?.partnerType === "other";
  const source=raw?.partnerSource;
  return {partnerType:valid ? raw.partnerType : null,
    partnerSource:source==="team-check" ? source : valid ? (source==="manual" ? source : "sync") : null};
}
function mergePartner(current,incoming){
  const old=partnerInfo(current), next=partnerInfo(incoming);
  if(old.partnerSource==="manual" || next.partnerSource==="manual")return old.partnerSource==="manual"?old:next;
  if(next.partnerSource==="team-check")return next.partnerType || old.partnerSource!=="team-check"?next:old;
  if(old.partnerSource==="team-check" || old.partnerType==="recruit" || !next.partnerType)return old;
  return next;
}

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const pct=(v,d=1)=>v==null||!Number.isFinite(v)?"—":(v*100).toFixed(d)+"%";
const fmt=(v,d=0)=>v==null||!Number.isFinite(v)?"—":Number(v).toFixed(d);
const avg=a=>{a=a.filter(Number.isFinite);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
const ratio=(a,p)=>a.length?a.filter(p).length/a.length:null;

function tsFromMatch(m){
  if(Number.isFinite(m.matchTs)) return m.matchTs;
  if(m.matchId&&/^\d+$/.test(String(m.matchId))) return Number(m.matchId);
  return null;
}
function normalizeMode(v){
  const s=String(v||"").toLowerCase();
  if(["shuffle","solo","ソロ","シャッフル"].includes(s)) return "shuffle";
  if(["fixed","team","チーム","固定"].includes(s)) return "fixed";
  return "unknown";
}
const modeLabels={shuffle:"シャッフル",fixed:"固定",unknown:"未判定"};
function modeEvidence(mode,confidence){
  const value=normalizeMode(mode);
  return value!=="unknown" && ["manual-match","verified-row"].includes(confidence)
    ? {mode:value,modeConfidence:confidence}
    : {mode:"unknown",modeConfidence:null};
}
function preferredMode(current,next){
  if(current?.modeConfidence==="manual-match" || !next || next.mode==="unknown")return modeEvidence(current?.mode,current?.modeConfidence);
  return modeEvidence(next.mode,next.modeConfidence);
}

function modeWithPartner(mode,partner){
  if(partner.partnerType==="recruit" && mode.modeConfidence!=="manual-match")return modeEvidence("fixed","verified-row");
  return mode;
}

function mergedMode(old,incoming,partner){
  if(old.modeConfidence==="manual-match")return modeEvidence(old.mode,old.modeConfidence);
  const next=modeEvidence(incoming.mode,incoming.modeConfidence);
  if(incoming.modeConfidence==="manual-match")return next;
  if(old.partnerSource==="team-check" && incoming.partnerSource!=="team-check" && incoming.partnerType==="recruit" && partner.partnerType!=="recruit"){
    return modeEvidence(old.mode,old.modeConfidence);
  }
  const replacingLegacy=old.partnerType==="recruit" && old.partnerSource==="sync" && partner.partnerSource==="team-check" && partner.partnerType!=="recruit";
  const mode=replacingLegacy || incoming.modeConfidence==="verified-conflict" ? next : preferredMode(old,next);
  return modeWithPartner(mode,partner);
}

function normalizeMatch(m,dataset={}){
  const matchTs=tsFromMatch(m);
  const route=m.route||{};
  const burst=m.burst||{};
  const partner=partnerInfo(m);
  const evidence=modeWithPartner(modeEvidence(m.mode,m.modeConfidence),partner);
  return {
    matchId:String(m.matchId||(matchTs||`${dataset.day||m.day||""}-${m.time||""}-${Math.random()}`)),
    matchTs,
    day:m.day||dataset.day||null,
    venue:m.venue||dataset.venue||null,
    ...evidence,
    ...partner,
    time:m.time||null,
    result:m.result||null,
    selfName:(m.selfName&&!/^\d+WINS$/i.test(m.selfName))?m.selfName:null,
    self:m.self||m.selfStats||null,
    deathsSec:Array.isArray(m.deathsSec)?m.deathsSec:Array.isArray(m.timeline?.deathTimes)?m.timeline.deathTimes:[],
    allyDeathsSec:Array.isArray(m.allyDeathsSec)?m.allyDeathsSec:[],
    enemyDeathsSec:Array.isArray(m.enemyDeathsSec)?m.enemyDeathsSec:[],
    machineKeys:Array.isArray(m.machineKeys)?m.machineKeys:[],
    selfIndex:Number.isInteger(m.selfIndex)?m.selfIndex:null,
    burst:{
      count:Number.isFinite(burst.count)?burst.count:Number.isFinite(m.timeline?.burstCount)?m.timeline.burstCount:0,
      types:Array.isArray(burst.types)?burst.types:Array.isArray(m.timeline?.burstTypes)?m.timeline.burstTypes:[],
      activationsSec:Array.isArray(burst.activationsSec)?burst.activationsSec:Array.isArray(m.timeline?.burstTimes)?m.timeline.burstTimes:[],
      firstBeforeDeath:typeof burst.firstBeforeDeath==="boolean"?burst.firstBeforeDeath:(typeof m.timeline?.firstLifeBurst==="boolean"?m.timeline.firstLifeBurst:null),
      heldDeathCount:Number.isFinite(burst.heldDeathCount)?burst.heldDeathCount:(Number.isFinite(m.timeline?.burstHoldDeathCount)?m.timeline.burstHoldDeathCount:0)
    },
    route:{
      known:typeof route.known==="boolean"?route.known:Array.isArray(m.allyDeathsSec),
      allyDeathsBeforeFirstSelfDeath:Number.isFinite(route.allyDeathsBeforeFirstSelfDeath)?route.allyDeathsBeforeFirstSelfDeath:null,
      lateRoute:typeof route.lateRoute==="boolean"?route.lateRoute:null,
      postDeathBurst:typeof route.postDeathBurst==="boolean"?route.postDeathBurst:null
    }
  };
}

function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key)||JSON.stringify(fallback))}catch{return fallback}}
function loadMatches(){return readJSON(STORAGE_KEY,[]).map(x=>normalizeMatch(x,x))}
function saveMatches(matches){
  const previous=localStorage.getItem(STORAGE_KEY);
  const data=JSON.stringify(matches);
  try{localStorage.setItem(STORAGE_KEY,data)}
  catch(e){
    const older=localStorage.getItem(BACKUP_KEY);
    if(e.name!=="QuotaExceededError" || older===null)throw e;
    localStorage.removeItem(BACKUP_KEY);
    try{localStorage.setItem(STORAGE_KEY,data)}
    catch(err){localStorage.setItem(BACKUP_KEY,older);throw err}
  }
  if(previous)try{localStorage.setItem(BACKUP_KEY,previous)}catch{}
}
function migrateLegacy(force=false){
  const legacy=readJSON(LEGACY_KEY,[]);
  if(!Array.isArray(legacy)||!legacy.length) return 0;
  const current=force?loadMatches():loadMatches();
  const map=new Map(current.map(m=>[String(m.matchId),m]));
  let added=0;
  for(const d of legacy){
    for(const raw of d.matches||[]){
      const n=normalizeMatch(raw,d),k=String(n.matchId);
      if(!map.has(k)){map.set(k,n);added++}
      
    }
  }
  if(added) saveMatches([...map.values()]);
  return added;
}
function allMatches(){
  return loadMatches().sort((a,b)=>(a.matchTs??0)-(b.matchTs??0)||String(a.time||"").localeCompare(String(b.time||"")));
}
function checkedMission(m){
  if(m==null)return null;
  if(!["normalFirst","lateBurst","zeroBurst","twoPlus","heldDeath"].includes(m.id) ||
     !["all","fixed","shuffle","unknown"].includes(m.mode) ||
     !Number.isFinite(m.baselineTs) || !Number.isFinite(m.target) ||
     typeof m.title!=="string" || typeof m.desc!=="string")throw Error("10戦ミッションの形式を確認してください。");
  return {id:m.id,mode:m.mode,fixedFilter:Object.hasOwn(fixedLabels,m.fixedFilter)?m.fixedFilter:"all",
    title:m.title,desc:m.desc,target:m.target,baselineTs:m.baselineTs,startedAt:m.startedAt};
}
function restoreBackup(obj){
  if(!Array.isArray(obj.matches) || obj.matches.some(m=>!m || (!m.matchId&&!Number.isFinite(m.matchTs))))throw Error("戦績の形式を確認してください。");
  const coach=obj.coach==null?null:Coach.clean(obj.coach),mission=checkedMission(obj.mission);
  const existing=allMatches(),map=new Map(existing.map(m=>[m.matchId,m]));
  let updated=0;
  for(const raw of obj.matches){
    const n=normalizeMatch(raw,obj),old=map.get(n.matchId);
    if(!old){map.set(n.matchId,n);continue}
    // Fill an unknown classification from the backup while preserving this device's existing record.
    const refreshClassification=old.partnerSource==="sync" && n.partnerSource==="team-check";
    const useBackupType=!old.partnerType || n.partnerSource==="manual" || refreshClassification;
    const partner=useBackupType?mergePartner(old,n):partnerInfo(old);
    const useBackupMode=old.mode==="unknown" || n.modeConfidence==="manual-match" || refreshClassification;
    const evidence=useBackupMode?mergedMode(old,n,partner):modeWithPartner(modeEvidence(old.mode,old.modeConfidence),partner);
    if(old.mode!==evidence.mode || old.modeConfidence!==evidence.modeConfidence || old.partnerType!==partner.partnerType || old.partnerSource!==partner.partnerSource){
      map.set(n.matchId,{...old,...evidence,...partner});updated++;
    }
  }
  const writes=new Map();
  if(map.size!==existing.length || updated)writes.set(STORAGE_KEY,JSON.stringify([...map.values()]));
  if(coach)writes.set(Coach.key,JSON.stringify(Coach.mergedBackup(coach)));
  if(mission && !loadMission())writes.set(MISSION_KEY,JSON.stringify(mission));
  const rollback=new Map();
  try{
    for(const [key,value] of writes){
      const old=localStorage.getItem(key);if(old===value)continue;
      localStorage.setItem(key,value);rollback.set(key,old);
    }
  }catch(e){
    for(const [key,old] of [...rollback].reverse()){if(old===null)localStorage.removeItem(key);else localStorage.setItem(key,old)}
    throw e;
  }
  return {added:map.size-existing.length,updated,patched:0,total:map.size};
}

function mergePayload(obj){
  if(!obj) throw new Error("データが空です");
  if(obj.exportType==="vicious-backup")return restoreBackup(obj);
  const incoming=Array.isArray(obj.matches)?obj.matches:[];
  const patches=Array.isArray(obj.modePatches)?obj.modePatches:[];
  const matchPatches=Array.isArray(obj.matchModePatches)?obj.matchModePatches:[];
  if(!incoming.length&&!patches.length&&!matchPatches.length) throw new Error("matches / mode patches が見つかりません");
  const map=new Map(allMatches().map(m=>[String(m.matchId),m]));
  let added=0,updated=0,patched=0;
  for(const raw of incoming.filter(Boolean)){
    const n=normalizeMatch(raw,obj),k=String(n.matchId),old=map.get(k);
    if(!old){map.set(k,n);added++;continue}
    const partner=mergePartner(old,n);
    const merged={...old,...n,
      day:n.day||old.day,venue:n.venue||old.venue,
      ...mergedMode(old,n,partner),
      ...partner,
      self:{...(old.self||{}),...(n.self||{})},
      burst:{...(old.burst||{}),...(n.burst||{})},
      route:{...(old.route||{}),...(n.route||{})},
      machineKeys:n.machineKeys?.length?n.machineKeys:old.machineKeys,
      allyDeathsSec:n.allyDeathsSec?.length?n.allyDeathsSec:old.allyDeathsSec,
      enemyDeathsSec:n.enemyDeathsSec?.length?n.enemyDeathsSec:old.enemyDeathsSec
    };
    map.set(k,merged);updated++;
  }
  for(const p of matchPatches.filter(Boolean)){
    const id=String(p.matchId||""),old=map.get(id);
    if(!old)continue;
    const partner=mergePartner(old,p);
    const next=mergedMode(old,p,partner);
    if(old.mode!==next.mode || old.modeConfidence!==next.modeConfidence || old.partnerType!==partner.partnerType || old.partnerSource!==partner.partnerSource){
      map.set(id,{...old,...next,...partner});patched++;
    }
  }
  if(added||updated||patched)saveMatches([...map.values()]);
  return {added,updated,patched,total:map.size};
}
function importDataset(raw){
  const obj=JSON.parse(raw);
  if(Array.isArray(obj)){
    let r={added:0,updated:0,patched:0,total:allMatches().length};
    for(const x of obj){const q=mergePayload(x);r.added+=q.added;r.updated+=q.updated;r.patched+=q.patched;r.total=q.total}
    return r;
  }
  return mergePayload(obj);
}
function exportBackup(){return JSON.stringify({schemaVersion:13,coach:Coach.load(),mission:loadMission(),exportType:"vicious-backup",exportedAt:new Date().toISOString(),matches:allMatches()})}

function inScope(m,mode="all",kind="all"){
  if(mode==="all") return true;
  return m.mode===mode && (mode!=="fixed" || kind==="all" || m.partnerType===kind);
}
function visibleMatches(){return allMatches().filter(m=>inScope(m,modeFilter,fixedFilter))}
function splitRecent(ms,n=20){return ms.length<=n?{recent:ms,older:[]}:{recent:ms.slice(-n),older:ms.slice(0,-n)}}
function isNormalEligible(m){return m.route?.known===true&&m.deathsSec.length>0&&m.route.lateRoute===false&&typeof m.burst.firstBeforeDeath==="boolean"}
function isLateEligible(m){return m.route?.known===true&&m.deathsSec.length>0&&m.route.lateRoute===true&&typeof m.route.postDeathBurst==="boolean"}
function stats(ms){
  const wins=ms.filter(m=>m.result==="win"),losses=ms.filter(m=>m.result==="lose");
  const normal=ms.filter(isNormalEligible),late=ms.filter(isLateEligible),death=ms.filter(m=>m.deathsSec.length>0);
  return {n:ms.length,wins:wins.length,losses:losses.length,winRate:ms.length?wins.length/ms.length:null,
    avgDealt:avg(ms.map(m=>m.self?.damageDealt)),avgTaken:avg(ms.map(m=>m.self?.damageTaken)),avgBurst:avg(ms.map(m=>m.burst.count)),
    zeroBurst:ratio(ms,m=>m.burst.count===0),twoPlus:ratio(ms,m=>m.burst.count>=2),
    normalFirstBefore:normal.length?ratio(normal,m=>m.burst.firstBeforeDeath===true):null,normalEligible:normal.length,
    latePostBurst:late.length?ratio(late,m=>m.route.postDeathBurst===true):null,lateEligible:late.length,
    heldDeath:death.length?ratio(death,m=>m.burst.heldDeathCount>0):null,
    avgKills:avg(ms.map(m=>m.self?.kills)),avgDeaths:avg(ms.map(m=>m.self?.deaths)),avgBurstDamage:avg(ms.map(m=>m.self?.burstDamage))};
}
function deltaText(now,old,mode="num",good=1){
  if(now==null||old==null)return{text:"比較データ不足",cls:"neutral"};
  const d=now-old,text=mode==="pct"?(d>=0?"+":"")+(d*100).toFixed(1)+"pt":(d>=0?"+":"")+d.toFixed(2),s=d*good;
  return{text,cls:Math.abs(d)<1e-9?"neutral":s>0?"up":"down"};
}
function makeTrend(label,now,old,mode="num",good=1,format=x=>fmt(x,2)){
  const d=deltaText(now,old,mode,good);return `<div class="trend"><div><strong>${label}</strong><div class="muted">直近 ${format(now)} / 以前 ${format(old)}</div></div><div class="delta ${d.cls}">${d.text}</div></div>`;
}

function missionCandidates(ms){
  const s=stats(ms),c=[];
  if(s.normalEligible>=3&&s.normalFirstBefore!=null)c.push({id:"normalFirst",title:"通常展開で1落ち前覚醒",desc:`後落ちルートを除いた対象${s.normalEligible}戦で ${pct(s.normalFirstBefore)}。次の10戦では対象試合で取りこぼしを減らす。`,target:7,eval:m=>isNormalEligible(m)?m.burst.firstBeforeDeath:null,priority:(1-s.normalFirstBefore)*.9});
  if(s.lateEligible>=2&&s.latePostBurst!=null)c.push({id:"lateBurst",title:"後落ちルートの覚醒を通す",desc:`相方が先に2落ちしてから自分が落ちる展開のうち、1落ち後に覚醒できた率は ${pct(s.latePostBurst)}。`,target:8,eval:m=>isLateEligible(m)?m.route.postDeathBurst:null,priority:(1-s.latePostBurst)*.95});
  c.push({id:"zeroBurst",title:"0覚醒の試合をなくす",desc:`0覚醒試合は ${pct(s.zeroBurst)}。次の10戦では全試合で最低1回覚醒を使う。`,target:10,eval:m=>m.burst.count>=1,priority:(s.zeroBurst||0)*1.15});
  c.push({id:"twoPlus",title:"2覚醒を増やす",desc:`2覚醒以上は ${pct(s.twoPlus)}。次の10戦では2回以上覚醒できた試合を6戦以上狙う。`,target:6,eval:m=>m.burst.count>=2,priority:(1-(s.twoPlus||0))*.5});
  if(s.heldDeath!=null)c.push({id:"heldDeath",title:"覚醒抱え落ちを減らす",desc:`被撃墜のある試合のうち ${pct(s.heldDeath)} で覚醒可能状態を抱えて落ちています。`,target:8,eval:m=>m.deathsSec.length?m.burst.heldDeathCount===0:null,priority:(s.heldDeath||0)*1.25});
  return c.sort((a,b)=>b.priority-a.priority);
}
const loadMission=()=>readJSON(MISSION_KEY,null),saveMission=m=>localStorage.setItem(MISSION_KEY,JSON.stringify(m)),clearMission=()=>localStorage.removeItem(MISSION_KEY);
function escapeMission(s){return String(s??"").replace(/[&<>]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[ch]))}
function renderMission(ms){
  const box=$("#missionBody"),badge=$("#missionStatus"),active=loadMission();
  if(active){
    const scoped=allMatches().filter(m=>inScope(m,active.mode,active.fixedFilter));
    const cand=missionCandidates(scoped).find(x=>x.id===active.id);
    const after=cand?scoped.filter(m=>m.matchTs!=null&&m.matchTs>active.baselineTs&&cand.eval(m)!=null).slice(0,10):[];
    const ach=after.filter(m=>cand.eval(m)).length,complete=after.length>=10;
    badge.textContent=complete?"10戦完了":"進行中";
    box.innerHTML=`<div class="mission-main"><h3>${escapeMission(active.title)}</h3><p>${escapeMission(active.desc)}</p><div class="progress"><div style="width:${Math.min(100,after.length*10)}%"></div></div><div class="mission-meta"><span>${after.length}/10戦</span><span>成功 ${ach}/${after.length}（目標 ${Number(active.target)||0}/10）</span></div><div class="mission-actions">${complete?'<button class="primary" id="nextMission">次のミッションへ</button>':''}<button class="secondary" id="cancelMission">終了</button></div></div>`;
    $("#cancelMission").onclick=()=>{clearMission();renderAll()};if($("#nextMission"))$("#nextMission").onclick=()=>{clearMission();renderAll()};return;
  }
  const c=ms.length?missionCandidates(ms)[0]:null;badge.textContent="候補";
  if(!c){box.innerHTML='<p class="muted">分析できる戦績がまだありません。</p>';return}
  box.innerHTML=`<div class="mission-main"><h3>${c.title}</h3><p>${c.desc}</p><div class="mission-actions"><button class="primary" id="startMission">このミッションに挑戦</button></div></div>`;
  $("#startMission").onclick=()=>{saveMission({id:c.id,mode:modeFilter,fixedFilter:modeFilter==="fixed"?fixedFilter:"all",title:c.title,desc:c.desc,target:c.target,baselineTs:Math.max(0,...ms.map(m=>m.matchTs||0)),startedAt:new Date().toISOString()});renderAll()};
}
function renderCompare(ms){
  const w=stats(ms.filter(m=>m.result==="win")),l=stats(ms.filter(m=>m.result==="lose"));
  const rows=[["平均与ダメ",w.avgDealt,l.avgDealt,x=>fmt(x,0)],["平均被ダメ",w.avgTaken,l.avgTaken,x=>fmt(x,0)],["平均覚醒回数",w.avgBurst,l.avgBurst,x=>fmt(x,2)],["通常展開1落ち前",w.normalFirstBefore,l.normalFirstBefore,x=>pct(x)],["後落ち後覚醒",w.latePostBurst,l.latePostBurst,x=>pct(x)],["覚醒抱え落ち",w.heldDeath,l.heldDeath,x=>pct(x)]];
  $("#compareTable").innerHTML=`<div class="stat-row"><div></div><div class="sub">勝ち</div><div class="sub">負け</div></div>${rows.map(([a,b,c,f])=>`<div class="stat-row"><div class="label">${a}</div><div class="v">${f(b)}</div><div class="v">${f(c)}</div></div>`).join("")}`;
}
function renderPlay(ms){
  const s=stats(ms),w=stats(ms.filter(m=>m.result==="win")),l=stats(ms.filter(m=>m.result==="lose"));
  $("#playStats").innerHTML=`<div class="stat-row"><div class="label">平均与ダメ</div><div class="v">${fmt(s.avgDealt,0)}</div><div class="sub">全試合</div></div><div class="stat-row"><div class="label">平均被ダメ</div><div class="v">${fmt(s.avgTaken,0)}</div><div class="sub">全試合</div></div><div class="stat-row"><div class="label">平均撃墜</div><div class="v">${fmt(s.avgKills,2)}</div><div class="sub">全試合</div></div><div class="stat-row"><div class="label">平均被撃墜</div><div class="v">${fmt(s.avgDeaths,2)}</div><div class="sub">全試合</div></div><div class="stat-row"><div class="label">与ダメ（勝/負）</div><div class="v">${fmt(w.avgDealt,0)}</div><div class="v">${fmt(l.avgDealt,0)}</div></div><div class="stat-row"><div class="label">被ダメ（勝/負）</div><div class="v">${fmt(w.avgTaken,0)}</div><div class="v">${fmt(l.avgTaken,0)}</div></div>`;
}
function renderBurst(ms){
  const s=stats(ms),bars=[[`通常展開の1落ち前覚醒 (${s.normalEligible}戦)`,s.normalFirstBefore],[`後落ちルートの1落ち後覚醒 (${s.lateEligible}戦)`,s.latePostBurst],["2覚醒以上",s.twoPlus],["0覚醒を回避",s.zeroBurst==null?null:1-s.zeroBurst],["抱え落ちを回避",s.heldDeath==null?null:1-s.heldDeath]];
  $("#burstStats").innerHTML=`<div class="stat-row"><div class="label">平均覚醒回数</div><div class="v">${fmt(s.avgBurst,2)}</div><div></div></div><div class="stat-row"><div class="label">平均覚醒中与ダメ</div><div class="v">${fmt(s.avgBurstDamage,0)}</div><div></div></div><div style="margin-top:16px">${bars.map(([l,v])=>`<div class="bar-row"><div class="bar-head"><span>${l}</span><strong>${pct(v)}</strong></div><div class="bar"><div style="width:${v==null?0:Math.max(0,Math.min(100,v*100))}%"></div></div></div>`).join("")}</div><div class="hint">「通常展開の1落ち前覚醒」は、相方が先に2落ちして自分が後落ちする展開を対象外にしています。後落ち展開は別項目で評価します。旧同期データは展開判定情報がないため、この2項目の母数には入りません。</div>`;
}
function renderTime(ms){
  const b=new Map();for(const m of ms){const h=Number(String(m.time||"").split(":")[0]);if(!Number.isFinite(h))continue;const k=h<12?"午前":h<17?"12–16時":h<20?"17–19時":h<22?"20–21時":"22時以降";if(!b.has(k))b.set(k,[]);b.get(k).push(m)}
  $("#timeStats").innerHTML=[...b.entries()].map(([k,a])=>{const s=stats(a);return `<div class="stat-row"><div class="label">${k}<div class="muted">${s.n}戦</div></div><div class="v">${pct(s.winRate)}</div><div class="sub">勝率</div></div>`}).join("")||'<p class="muted">時刻データがありません。</p>';
}
function shortKey(k){return k?`…${String(k).slice(-8)}`:"不明"}
function renderMatchup(ms){
  const rows=[];
  for(const m of ms){if(!Array.isArray(m.machineKeys)||m.machineKeys.length<4||!Number.isInteger(m.selfIndex))continue;const si=m.selfIndex,ally=si<2?(si===0?1:0):(si===2?3:2),enemies=si<2?[2,3]:[0,1];rows.push({result:m.result,ally:m.machineKeys[ally],enemies:enemies.map(i=>m.machineKeys[i]).filter(Boolean)})}
  if(!rows.length){$("#matchupStats").innerHTML='<p class="muted">v0.5同期データがまだありません。次回同期から機体IDを保持します。</p>';return}
  const map=new Map();for(const r of rows){const k=r.ally||"unknown";if(!map.has(k))map.set(k,[]);map.get(k).push(r)}
  const top=[...map.entries()].sort((a,b)=>b[1].length-a[1].length).slice(0,8);
  $("#matchupStats").innerHTML=top.map(([k,a])=>{const w=a.filter(x=>x.result==="win").length;return `<div class="stat-row"><div class="label">相方 ${shortKey(k)}<div class="muted">${a.length}戦</div></div><div class="v">${pct(a.length?w/a.length:null)}</div><div class="sub">勝率</div></div>`}).join("")+`<div class="hint">今は機体画像IDで集計しています。機体名マッピングは次段階で追加できます。</div>`;
}
function modeCounts(ms){return {all:ms.length,shuffle:ms.filter(m=>m.mode==="shuffle").length,fixed:ms.filter(m=>m.mode==="fixed").length,unknown:ms.filter(m=>m.mode==="unknown").length}}
function renderModeStrip(){
  const all=allMatches(),c=modeCounts(all);for(const k of Object.keys(c)){const e=$("#count-"+k);if(e)e.textContent=c[k]}
  $$("[data-mode]").forEach(b=>b.classList.toggle("active",b.dataset.mode===modeFilter));
  const fixed=all.filter(m=>m.mode==="fixed");
  $("#fixedBreakdown").hidden=modeFilter!=="fixed";
  for(const b of $$("[data-fixed-filter]")){
    const kind=b.dataset.fixedFilter;
    b.querySelector("span").textContent=kind==="all"?fixed.length:fixed.filter(m=>m.partnerType===kind).length;
    const active=kind===fixedFilter;b.setAttribute("aria-pressed",String(active));b.classList.toggle("active",active);
  }
  const pending=fixed.filter(m=>!m.partnerType).length;
  $("#fixedPending").textContent=pending?"総合には内訳未確認の"+pending+"戦を含みます。対象日を再同期すると内訳を確認できます。":"";
  $("#fixedPending").hidden=!pending;
  $("#unknownNoticeTitle").textContent=c.unknown?("出撃形式が未判定の試合　"+c.unknown+"戦"):"試合ごとの出撃形式";
}
function periodLabel(ms){
  if(!ms.length)return "—";const days=[...new Set(ms.map(m=>m.day).filter(Boolean))];const mode=modeFilter==="all"?"全モード":modeFilter==="shuffle"?"シャッフル":modeFilter==="fixed"?"固定・"+fixedLabels[fixedFilter]:"未判定";
  if(days.length===1)return `${days[0]} ・ ${mode}`;return `${days[0]||"開始"} 〜 ${days.at(-1)||"現在"} ・ ${mode}`;
}
function renderAll(){
  $("#coachCard").hidden=currentView!=="practice";
  $("#statsView").hidden=currentView!=="stats";
  $("#saveView").hidden=currentView!=="save";
  if(currentView==="practice"){Coach.render();return}
  if(currentView==="save"){renderSave();return}
  renderModeStrip();
  const ms=visibleMatches(),empty=allMatches().length===0,tab=$("#analysisType").value;
  $(".analysis-picker").hidden=empty;
  $("#statsFilters").hidden=empty;
  $("#emptyState").classList.toggle("hidden",!empty);
  $("#dashboard").classList.toggle("hidden",empty||tab!=="dashboard");
  for(const id of ["play","burst","matchup","time"])$("#panel-"+id).classList.toggle("hidden",empty||tab!==id);
  if(empty)return;
  const s=stats(ms);$("#periodLabel").textContent=periodLabel(ms);$("#matchCount").textContent=s.n;$("#wins").textContent=s.wins;$("#winRate").textContent=pct(s.winRate);$("#avgDealt").textContent=fmt(s.avgDealt,0);$("#avgTaken").textContent=fmt(s.avgTaken,0);$("#avgBurst").textContent=fmt(s.avgBurst,2);
  renderMission(ms);const{recent,older}=splitRecent(ms,20),r=stats(recent),o=stats(older);$("#trendCards").innerHTML=[makeTrend("勝率",r.winRate,o.winRate,"pct",1,x=>pct(x)),makeTrend("平均与ダメ",r.avgDealt,o.avgDealt,"num",1,x=>fmt(x,0)),makeTrend("平均被ダメ",r.avgTaken,o.avgTaken,"num",-1,x=>fmt(x,0)),makeTrend("平均覚醒回数",r.avgBurst,o.avgBurst,"num",1,x=>fmt(x,2)),makeTrend("通常展開1落ち前",r.normalFirstBefore,o.normalFirstBefore,"pct",1,x=>pct(x)),makeTrend("覚醒抱え落ち率",r.heldDeath,o.heldDeath,"pct",-1,x=>pct(x))].join("");
  renderCompare(ms);renderPlay(ms);renderBurst(ms);renderMatchup(ms);renderTime(ms);
}
function selectView(view){
  currentView=view;
  for(const b of $$("[data-view]")){
    const selected=b.dataset.view===view;b.classList.toggle("active",selected);
    if(selected)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  }
  renderAll();window.scrollTo(0,0);
}
$$("[data-view]").forEach(b=>b.onclick=()=>{feedback("#syncStatus","");selectView(b.dataset.view)});
$("#analysisType").onchange=renderAll;
$$("[data-mode]").forEach(b=>b.onclick=()=>{modeFilter=b.dataset.mode;fixedFilter="all";renderAll()});
$$("[data-fixed-filter]").forEach(b=>b.onclick=()=>{fixedFilter=b.dataset.fixedFilter;renderAll()});
function setupModeEditor(){
  const dialog=$("#modeDialog"), filter=$("#editModeFilter"), date=$("#editModeDay"), list=$("#editModeList");
  let page=0;const pageSize=25;
  function draw(){
    const all=allMatches().reverse(),ms=all.filter(m=>(filter.value==="all"||m.mode===filter.value)&&(!date.value||(m.day||"日付不明")===date.value));
    const pages=Math.max(1,Math.ceil(ms.length/pageSize));page=Math.max(0,Math.min(page,pages-1));
    list.replaceChildren();
    for(const m of ms.slice(page*pageSize,(page+1)*pageSize)){
      const row=document.createElement("div");row.className="mode-row";
      const title=document.createElement("strong");title.textContent=[m.day||"日付不明",m.time||"",m.result==="win"?"勝ち":m.result==="lose"?"負け":"",m.venue||""].filter(Boolean).join("　");
      const meta=document.createElement("small");meta.textContent="試合 "+m.matchId+" ・ "+(m.modeConfidence==="manual-match"?"手動":m.modeConfidence==="verified-row"?"同期で確認":"要確認");
      const select=document.createElement("select");select.setAttribute("aria-label","試合 "+m.matchId+" の出撃形式");
      for(const [value,name] of Object.entries(modeLabels)){const o=document.createElement("option");o.value=value;o.textContent=name;select.append(o)}
      select.value=m.mode;select.onchange=()=>{
        const mode=select.value,all=allMatches();
        const index=all.findIndex(r=>r.matchId===m.matchId);if(index<0)return;
        all[index]={...all[index],...(mode==="fixed"?{}:partnerInfo(null)),mode,modeConfidence:mode==="unknown"?null:"manual-match"};
        try{saveMatches(all);draw();renderAll();$("#modeMessage").textContent="試合 "+m.matchId+" を"+modeLabels[mode]+"にしました。"}catch(e){select.value=m.mode;$("#modeMessage").textContent="保存できませんでした。"+e.message}
      };
      row.append(title,meta,select);
      if(m.mode==="fixed"){
        const kind=document.createElement("select");
        kind.className="partner-select";kind.setAttribute("aria-label","試合 "+m.matchId+" の固定内訳");
        for(const [value,name] of [["","内訳未確認"],["recruit",fixedLabels.recruit],["other",fixedLabels.other]])kind.add(new Option(name,value));
        kind.value=m.partnerType||"";
        kind.onchange=()=>{
          const all=allMatches(),target=all.find(item=>item.matchId===m.matchId);
          if(!target || target.mode!=="fixed")return;
          Object.assign(target,partnerInfo({partnerType:kind.value,partnerSource:"manual"}));
          try{saveMatches(all);draw();renderAll();$("#modeMessage").textContent="固定の内訳を保存しました。";}
          catch(err){kind.value=m.partnerType||"";$("#modeMessage").textContent="保存できませんでした。"+err.message}
        };
        row.append(kind);
      }
      list.append(row);
    }
    $("#modePage").textContent=ms.length?ms.length+"戦 ・ "+(page+1)+"/"+pages:"該当する試合はありません";
    $("#modePrev").disabled=page===0;$("#modeNext").disabled=page+1>=pages;
  }
  $("#fixUnknownBtn").onclick=()=>{
    const all=allMatches(),days=[...new Set(all.map(m=>m.day||"日付不明"))].reverse();date.replaceChildren(new Option("全日付",""));
    days.forEach(d=>date.add(new Option(d,d)));filter.value=all.some(m=>m.mode==="unknown")?"unknown":"all";
    $("#modeMessage").textContent="";page=0;draw();dialog.showModal();
  };
  filter.onchange=date.onchange=()=>{page=0;draw()};$("#modePrev").onclick=()=>{page--;draw()};$("#modeNext").onclick=()=>{page++;draw()};
}

setupModeEditor();
const dlg=$("#importDialog");
function feedback(target,message){
  const box=$(target);
  box.textContent=message;
  box.hidden=!message;
}
function openImport(){
  feedback("#importMessage","");
  $("#bookmarkHelp").open=!allMatches().length;
  $("#pasteHelp").open=false;
  if(!dlg.open)dlg.showModal();
}
$("#importOpen").onclick=$("#emptyImport").onclick=openImport;

function showImport(raw){
  const r=importDataset(raw);
  $("#jsonInput").value="";
  if(dlg.open)dlg.close();
  modeFilter="all";fixedFilter="all";$("#analysisType").value="dashboard";selectView("stats");
  feedback("#syncStatus",`同期しました。追加 ${r.added}戦 ・ 累計 ${r.total}戦`+(r.patched?` ・ 分類を更新 ${r.patched}戦`:""));
}
$("#pasteBtn").onclick=async()=>{
  let raw;
  try{raw=await navigator.clipboard.readText()}catch{
    $("#jsonInput").focus();feedback("#importMessage","入力欄を長押しして貼り付け、「読み込む」を押してください。");return;
  }
  $("#jsonInput").value=raw;
  try{showImport(raw)}catch{feedback("#importMessage","戦績データを確認できません。入力欄の内容を確認してください。")}
};
$("#importBtn").onclick=()=>{try{showImport($("#jsonInput").value.trim())}catch(e){feedback("#importMessage","読み込みに失敗しました。"+e.message)}};

const EXPORT_TIME="vicious.backup.exportedAt";
function renderSave(){
  const coach=Coach.load(),counts=$("#storedCounts");counts.replaceChildren();
  for(const [label,value] of [["戦績",allMatches().length+"戦"],["振り返り",coach.logs.length+"件"],["自作課題",coach.custom.length+"件"]]){
    const group=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label;dd.textContent=value;group.append(dt,dd);counts.append(group);
  }
  const ts=Number(localStorage.getItem(EXPORT_TIME));
  $("#lastExport").textContent=ts?"前回の書き出し　"+new Date(ts).toLocaleString("ja-JP",{dateStyle:"short",timeStyle:"short"}):"まだファイルに書き出していません";
}
function downloadBackup(file){
  const url=URL.createObjectURL(file),a=document.createElement("a");
  a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
$("#saveFile").onclick=async()=>{
  const btn=$("#saveFile");btn.disabled=true;
  try{
    const now=new Date(),pad=n=>String(n).padStart(2,"0");
    const stamp=`${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const file=new File([exportBackup()],`Vicious-${stamp}.json`,{type:"application/json"});
    let shared=false;
    if(navigator.canShare?.({files:[file]})){
      try{
        await navigator.share({files:[file],title:"Vicious バックアップ"});
        shared=true;
      }catch(e){if(e.name==="AbortError"){feedback("#backupMessage","保存をキャンセルしました。");return}}
    }
    if(!shared)downloadBackup(file);
    try{localStorage.setItem(EXPORT_TIME,String(now.getTime()))}catch{}
    renderSave();feedback("#backupMessage",shared?"ファイルを共有メニューに渡しました。":"ダウンロードを開始しました。 "+file.name);
  }catch(e){feedback("#backupMessage","書き出せませんでした。"+e.message)}
  finally{btn.disabled=false}
};
$("#loadFile").onclick=()=>$("#backupInput").click();
$("#backupInput").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  const button=$("#loadFile");button.disabled=true;
  try{
    const obj=JSON.parse((await file.text()).replace(/^\uFEFF/,""));
    if(obj?.exportType!=="vicious-backup")throw Error("Viciousのバックアップファイルを選んでください。");
    const r=mergePayload(obj);
    renderAll();feedback("#backupMessage",`読み込みました。戦績 ${r.total}戦（新規 ${r.added}戦）・ 振り返り ${Coach.load().logs.length}件。`);
  }catch(err){feedback("#backupMessage","読み込めませんでした。"+err.message)}
  finally{e.target.value="";button.disabled=false}
};
$("#exportBtn").onclick=async()=>{
  try{
    const s=exportBackup();
    try{await navigator.clipboard.writeText(s);feedback("#legacyMessage","全データをコピーしました。")}
    catch{const t=$("#backupText");t.hidden=false;t.value=s;t.select();feedback("#legacyMessage","選択したテキストをコピーしてください。")}
  }catch(e){feedback("#legacyMessage","コピーできませんでした。"+e.message)}
};
$("#restoreBtn").onclick=()=>{try{const n=migrateLegacy(true);renderSave();feedback("#legacyMessage",`旧形式から ${n}戦を読み込みました。`)}catch(e){feedback("#legacyMessage",e.message)}};

async function decodeBase64Url(s){const p=s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4),bin=atob(p),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return a}
async function decodeGzip(s){const bytes=await decodeBase64Url(s),stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));return await new Response(stream).text()}
async function handleHandoff(){
  const h=location.hash||"";if(!h)return;
  try{
    let raw=null;if(h.startsWith("#import=")){const a=await decodeBase64Url(h.slice(8));raw=new TextDecoder().decode(a)}else if(h.startsWith("#gz=")){raw=await decodeGzip(h.slice(4))}
    if(raw!=null){showImport(raw);history.replaceState(null,"",location.pathname+location.search);return}
    if(h==="#sync"){history.replaceState(null,"",location.pathname+location.search);openImport();$("#pasteHelp").open=true;$("#bookmarkHelp").open=false;feedback("#importMessage","「貼り付けて読み込む」で取り込みます。")}
  }catch(e){openImport();$("#pasteHelp").open=true;feedback("#importMessage","直接取り込みに失敗しました。"+e.message)}
}
async function checkUpdate(){
  try{const r=await fetch(`./version.json?t=${Date.now()}`,{cache:"no-store"});if(!r.ok)return;const v=await r.json();if(v.version&&v.version!==APP_VERSION){$("#updateText").textContent=`${APP_VERSION} → ${v.version}`;$("#updateBanner").classList.remove("hidden")}}
  catch{}
}
$("#updateBtn").onclick=async()=>{try{if("serviceWorker" in navigator){const reg=await navigator.serviceWorker.getRegistration();await reg?.update()}}catch{}location.replace(location.pathname+`?v=${Date.now()}`)};

migrateLegacy(false);
if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js?v=0.8.0").then(r=>r.update()).catch(()=>{});
selectView("practice");
handleHandoff();
checkUpdate();
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkUpdate()});
window.addEventListener("storage",e=>{if(currentView!=="practice" && [STORAGE_KEY,MISSION_KEY,Coach.key,EXPORT_TIME,null].includes(e.key))renderAll()});
$("#copyBookmark").onclick=async()=>{
  try{
    const response=await fetch("./vicious_bookmarklet.txt?v=0.8.0");
    if(!response.ok)throw Error("同期URLの取得に失敗しました");
    const src=(await response.text()).trim();
    if(!src.startsWith("javascript:"))throw Error("同期URLを読み込めませんでした");
    try{await navigator.clipboard.writeText(src);feedback("#importMessage","同期URLをコピーしました。")}
    catch{$("#pasteHelp").open=true;$("#jsonInput").value=src;$("#jsonInput").select();feedback("#importMessage","選択した同期URLをコピーしてください。")}
  }catch(err){feedback("#importMessage",err.message)}
};
