/* Practice feedback belongs to the selected machine and sortie mode on this device. */
const Coach = (() => {
  const KEY = "vicious.coach.v1";
  const defaults = {
    vicious: [
      ["weapon", "変形する前に危険武装を一つ見る", "開幕に止められたくない武装を一つ決める。その相手に見られている間は、吐いたのを見てから変形する。", "次は開幕の最初の変形だけ。決めた武装がまだあればMSで待つ。"],
      ["lock", "ダブロなら、一度相方側に戻る", "前に入る直前にもう一機の向きを見る。二機ともこちらを見ていたら慣性ジャンプで相方側へ戻る。", "最初に二機の視線が重なった一回だけ、前進を止める。"],
      ["wake", "相方がダウンを取ったら、もう一機を見る", "相方が寝かせたら敵相方を確認。こちらへのカットが届きにくいと判断したら、起き上がる相手を取りに行く。", "最初の相方ダウン一回に絞る。敵相方を見て、カットが間に合わなければ起き攻めに入る。"],
      ["reset", "被弾直後の一手で態勢を戻す", "取り返したくなったら相方と敵二機の位置を確認。次に仕掛ける条件がそろうまで着地と合流を優先する。", "最初の被弾後だけ、追う前に相方の位置を一度見る。"]
    ],
    sazabi: [
      ["charge", "サブ中に格CSの溜めを作る", "サブを出す前に次に使うCSを決め、サブの動作中に格闘ボタンを保持する。", "今日は最初のサブ一回で、格闘を押し始めたか確かめる。"],
      ["land", "特格からの降りを一回通す", "降りると決めた場面で特格から普段使う降り方を出し、着地まで確認する。", "まず安全な距離で一回だけ狙う。"],
      ["shot", "下格から射CSにつなぐ", "射CSを準備してから下格を入力し、狙ったタイミングで離せたか振り返る。", "下格の前にチャージが間に合っていたか、一回だけ確認する。"]
    ]
  };
  const machines = {vicious:"ヴィシャス", sazabi:"サザビー"};
  const modes = {shuffle:"シャッフル", fixed:"固定"};
  const grades = {ok:"できた",miss:"逃した",skip:"機会なし"};
  function blank(){return {version:1,machine:"vicious",mode:"shuffle",custom:[],logs:[],pins:{},paused:{}}}
  function validId(x){return typeof x==="string" && /^[\w-]{1,100}$/.test(x)}
  function validScope(x){return typeof x==="string" && Object.keys(machines).some(m=>Object.keys(modes).some(v=>x===m+"-"+v))}
  function clean(obj){
    if(!obj || obj.version!==1 || !Array.isArray(obj.custom) || !Array.isArray(obj.logs)) throw Error("練習記録の形式を確認してください");
    const out=blank();
    if(Object.hasOwn(machines,obj.machine)) out.machine=obj.machine;
    if(Object.hasOwn(modes,obj.mode)) out.mode=obj.mode;
    out.custom=obj.custom.filter(g=>g && validId(g.id) && validScope(g.scope) && typeof g.title==="string" && g.title.trim() && typeof g.action==="string").map(g=>({...g,title:g.title.slice(0,80),action:g.action.slice(0,300)}));
    out.logs=obj.logs.filter(e=>e && validId(e.id) && validId(e.goal) && validScope(e.scope) && Object.hasOwn(grades,e.grade) && Number.isFinite(e.at) && Number.isFinite(e.updated)).map(e=>({...e,match:e.match==null?null:String(e.match),note:String(e.note||"").slice(0,240),cue:String(e.cue||"").slice(0,100)}));
    for(const [k,v] of Object.entries(obj.pins||{})) if(validScope(k) && validId(v)) out.pins[k]=v;
    for(const [k,ids] of Object.entries(obj.paused||{})){
      if(validScope(k)&&Array.isArray(ids)) out.paused[k]=[...new Set(ids.filter(validId))];
    }
    return out;
  }
  function load(){const raw=localStorage.getItem(KEY);return raw?clean(JSON.parse(raw)):blank()}
  const save=s=>localStorage.setItem(KEY,JSON.stringify(s));
  const scope=s=>s.machine+"-"+s.mode;
  function goals(s){
    const basic=defaults[s.machine].map(([id,title,action,easy])=>({id,title,action,easy}));
    if(s.machine==="vicious"){
      const wake=basic.find(g=>g.id==="wake");
      wake.action=s.mode==="fixed"
        ? "相方のダウン報告を聞いたら、敵相方の位置を確認。カットが遅れるなら起き攻めに行くと伝えて詰める。"
        : "相方の射撃が当たって敵が寝たら、敵相方にロックを替える。こちらを止められない位置なら起き攻めに入る。";
    }
    return basic.concat(s.custom.filter(g=>g.scope===scope(s)));
  }
  function evidence(s,id){
    const logs=s.logs.filter(e=>e.scope===scope(s)&&e.goal===id).sort((a,b)=>b.at-a.at);
    const chances=logs.filter(e=>e.grade!=="skip").slice(0,5);
    const wins=chances.filter(e=>e.grade==="ok").length;
    return {logs,chances,wins,stable:chances.length===5 && wins>=4,easy:chances.length>=2 && chances.slice(0,2).every(e=>e.grade==="miss")};
  }
  function recommend(s){
    const all=goals(s), visible=all.filter(g=>!(s.paused[scope(s)]||[]).includes(g.id));
    const pool=visible.length?visible:all, pin=pool.find(g=>g.id===s.pins[scope(s)]);
    if(pin) return pin;
    const ranked=pool.map(g=>({g,e:evidence(s,g.id)}));
    return (ranked.find(({e})=>!e.stable)||ranked.sort((a,b)=>(a.e.chances[0]?.at||0)-(b.e.chances[0]?.at||0))[0]).g;
  }
  function mergedBackup(incoming){
    const extra=clean(incoming), existing=localStorage.getItem(KEY), local=load();
    if(!existing)return extra;
    const cs=new Map(extra.custom.map(g=>[g.id,g]));local.custom.forEach(g=>cs.set(g.id,g));
    const byId=new Map(),logs=new Map();
    function keepLatest(map,k,e){if(!map.has(k)||map.get(k).updated<=e.updated)map.set(k,e)}
    for(const e of [...extra.logs,...local.logs])keepLatest(byId,e.id,e);
    for(const e of byId.values()){
      const k=e.match?JSON.stringify([e.scope,e.goal,e.match]):e.id;
      keepLatest(logs,k,e);
    }
    return {...local,custom:[...cs.values()],logs:[...logs.values()],pins:{...extra.pins,...local.pins},paused:{...extra.paused,...local.paused}};
  }
  function record(s,g,grade,match,note,editId){
    const route=scope(s);
    const old=editId?s.logs.find(e=>e.id===editId):match?s.logs.find(e=>e.scope===route && e.goal===g.id && e.match===match):null;
    const now=Date.now(), log={id:old?.id||uid(),at:old?.at??now,updated:now,scope:route,goal:g.id,grade,match,note,cue:g.title};
    s.logs=s.logs.filter(e=>e.id!==log.id && !(match && e.match===match && e.goal===g.id && e.scope===route)).concat(log);
    if(evidence(s,g.id).stable && s.pins[route]===g.id) delete s.pins[route];
    save(s);return log;
  }
  function uid(){return typeof crypto.randomUUID==="function"?crypto.randomUUID():Date.now().toString(36)+"-"+Math.random().toString(36).slice(2)}
  function el(tag,value,cls){
    const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n
  }
  function btn(label,fn,cls="secondary compact"){
    const b=el("button",label,cls);b.type="button";b.onclick=()=>{try{fn()}catch(err){alert("保存できませんでした。"+err.message)}};return b
  }
  function select(entries,selected,onChange,label){
    const n=el("select");n.setAttribute("aria-label",label);
    for(const [value,name] of entries){const o=el("option",name);o.value=value;n.append(o)}
    n.value=selected;n.onchange=()=>onChange(n.value);return n
  }
  let receipt=null, editing=null, draftMatch="", draftNote="";
  let acceptGradeAfter=0;
  function resetForm(){receipt=null;editing=null;draftMatch="";draftNote=""}
  function render(){
    const s=load(),route=scope(s),pool=goals(s),old=s.logs.find(x=>x.id===editing&&x.scope===route);
    const g=old?pool.find(g=>g.id===old.goal)||recommend(s):recommend(s),ev=evidence(s,g.id);
    const box=document.querySelector("#coachBody");box.replaceChildren();
    const options=el("div",null,"coach-options");
    for(const [field,set] of [["machine",machines],["mode",modes]]){
      options.append(select(Object.entries(set),s[field],v=>{const st=load();st[field]=v;save(st);resetForm();render()},field==="machine"?"練習機体":"練習する形式"));
    }
    const action=ev.easy&&g.easy?g.easy:g.action;
    box.append(options,el("h3",g.title),el("p",action,"coach-cue"));
    const judged=ev.chances.length;
    const info=el("p",judged?"直近の機会 "+judged+"回中 "+ev.wins+"回できた"+(ev.easy?" ・ 次は場面を一つに絞る":""):"この課題の評価はこれから","muted");
    info.className="coach-evidence";box.append(info);
    function startEdit(id){resetForm();editing=id;const e=load().logs.find(r=>r.id===id);draftMatch=e?.match||"";draftNote=e?.note||""; render()}
    if(receipt && !old){
      const status=el("div",null,"coach-saved");status.setAttribute("role","status");
      status.append(el("span","直前の振り返り「"+grades[receipt.grade]+"」を保存"),btn("訂正",()=>startEdit(receipt.id)));box.append(status);
    }
    {
      const review=el("div",null,"coach-review");review.append(el("strong",old?"振り返りを訂正":"試合後の振り返り"));
      const details=el("details");details.open=!!old;details.append(el("summary","試合を選ぶ・メモを残す"));
      const ms=allMatches().filter(m=>m.mode===s.mode).reverse().slice(0,40);
      const entries=[["","同期前・試合を指定しない"],...ms.map(m=>[m.matchId,[m.day,m.time,m.result==="win"?"勝":m.result==="lose"?"負":"",m.matchId].filter(Boolean).join(" ")])];
      if(draftMatch&&!entries.some(([id])=>id===draftMatch))entries.push([draftMatch,"記録時の試合 "+draftMatch]);
      const matchSelect=select(entries,draftMatch,v=>{draftMatch=v},"振り返る試合");
      if(old && old.match) matchSelect.disabled=true;
      const note=el("input");note.maxLength=240;note.placeholder="どの場面だった？（任意）";note.setAttribute("aria-label","試合のメモ");note.value=draftNote;note.oninput=()=>{draftNote=note.value};
      details.append(matchSelect,note);
      const buttons=el("div",null,"coach-grades");
      for(const [grade,label] of Object.entries(grades))buttons.append(btn(label,()=>{
        if(!old && Date.now()<acceptGradeAfter)return;
        const st=load();if(scope(st)!==route) return render();
        const l=record(st,g,grade,draftMatch||null,draftNote.trim(),old?.id);acceptGradeAfter=Date.now()+650;resetForm();receipt=l;render();
      },grade==="ok"?"primary":"secondary"));
      review.append(buttons,details);if(old)review.append(btn("訂正をやめる",()=>{resetForm();render()}));box.append(review);
    }
    const settings=el("details");settings.append(el("summary","課題を選ぶ・上級者の助言を追加"));
    const paused=s.paused[route]||[];
    const choices=select([["","自動で選ぶ"],...pool.filter(x=>!paused.includes(x.id)).map(x=>[x.id,x.title])],s.pins[route]||"",v=>{const st=load();if(v)st.pins[route]=v;else delete st.pins[route];save(st);resetForm();render()},"取り組む課題");
    const title=el("input");title.maxLength=80;title.placeholder="試合前に思い出す一言";title.setAttribute("aria-label",title.placeholder);
    const detail=el("input");detail.maxLength=300;detail.placeholder="どの場面で何をしたら達成？";detail.setAttribute("aria-label",detail.placeholder);
    settings.append(choices,title,detail,btn("自分の課題にする",()=>{if(!title.value.trim()||!detail.value.trim()){(!title.value.trim()?title:detail).focus();return}
      const st=load(),id=uid();st.custom.push({id,scope:route,title:title.value.trim(),action:detail.value.trim()});st.pins[route]=id;save(st);resetForm();render()}));
    if(pool.filter(x=>!paused.includes(x.id)).length>1) settings.append(btn("この課題を休む",()=>{
      const st=load();st.paused[route]=[...new Set([...(st.paused[route]||[]),g.id])];
      if(st.pins[route]===g.id)delete st.pins[route];save(st);resetForm();render()
    }));
    for(const goal of pool.filter(x=>paused.includes(x.id))) settings.append(btn("再開 ・ "+goal.title,()=>{
      const st=load();st.paused[route]=(st.paused[route]||[]).filter(id=>id!==goal.id);st.pins[route]=goal.id;save(st);resetForm();render()
    }));
    const history=el("details");history.append(el("summary","成長記録と選定理由"));
    history.append(el("p","同じ機体・形式で、機会があった直近5回中4回以上できたら次の課題へ。2回続けて逃したら基本課題の狙いを絞る。機会なしは分母から外す。全課題が安定したら最も長く復習していないものを選ぶ。","muted"));
    for(const item of pool){const e=evidence(s,item.id);history.append(el("div",item.title+"　"+(e.chances.length?e.wins+"/"+e.chances.length:"未評価")+(paused.includes(item.id)?" ・ 休止中":e.stable?" ・ 復習へ":"")+"　機会なし "+e.logs.filter(l=>l.grade==="skip").length,"coach-line"))}
    const logs=s.logs.filter(l=>l.scope===route).sort((a,b)=>b.at-a.at).slice(0,20);
    for(const l of logs){const row=el("div",null,"coach-log");row.append(el("span",new Date(l.at).toLocaleDateString("ja-JP")+"　"+(l.cue||"練習")+" ・ "+grades[l.grade]+(l.note?" ／ "+l.note:"")),btn("訂正",()=>startEdit(l.id)));history.append(row)}
    box.append(settings,history)
  }
  return {key:KEY,render,load,clean,mergedBackup};
})();
