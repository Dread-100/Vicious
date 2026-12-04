(async()=>{
'use strict';
const APP='https://dread-100.github.io/Vicious/',KNOWN_KEY='vicious.bookmarklet.known.v2';
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),text=e=>(e?.textContent||'').replace(/\s+/g,' ').trim(),num=s=>{const m=String(s||'').replace(/,/g,'').match(/-?\d+(?:\.\d+)?/);return m?Number(m[0]):null},sec=(a,b,c)=>Number(a)*60+Number(b)+Number(c)/100;
const load=(k,f)=>{try{return JSON.parse(localStorage.getItem(k)||JSON.stringify(f))}catch{return f}},save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const machineKey=s=>{const m=String(s||'').match(/\/images\/([0-9a-f]{24,})\.(?:png|jpe?g|webp)/i);return m?m[1]:null};
const b64url=bytes=>{let bin='';for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const encodeText=s=>b64url(new TextEncoder().encode(s));
const gzipText=async s=>{if(typeof CompressionStream==='undefined')return null;const stream=new Blob([new TextEncoder().encode(s)]).stream().pipeThrough(new CompressionStream('gzip'));return b64url(new Uint8Array(await new Response(stream).arrayBuffer()))};
const copy=async s=>{try{await navigator.clipboard.writeText(s);return true}catch{}try{const ta=document.createElement('textarea');ta.value=s;ta.style='position:fixed;left:-9999px;top:0';document.body.appendChild(ta);ta.select();const ok=document.execCommand('copy');ta.remove();return ok}catch{return false}};
if(document.getElementById('vicious-sync-overlay'))return;
const dayLinksFrom=(d,u)=>{const out=new Map();for(const a of d.querySelectorAll('a[href*="daily_detail"]')){try{const x=new URL(a.getAttribute('href'),u);x.searchParams.delete('page');const ts=x.searchParams.get('ts'),param=x.searchParams.get('param')||'';if(!ts)continue;out.set(ts+'|'+param,x.href)}catch{}}return [...out.values()]};
let dayUrls=[];
if(location.pathname.includes('/results/classmatch/fight/daily_detail')){const x=new URL(location.href);x.searchParams.delete('page');dayUrls=[x.href]}else dayUrls=dayLinksFrom(document,location.href);
if(!dayUrls.length){alert('各日付を選ぶ戦績画面、または日別戦績一覧でVicious同期を実行してください。');return}
const overlay=document.createElement('div');overlay.id='vicious-sync-overlay';overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(7,10,15,.97);color:#fff;font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:22px;box-sizing:border-box;overflow:auto';overlay.innerHTML=`<div style="max-width:560px;margin:7vh auto 0"><div style="font-size:12px;letter-spacing:.16em;color:#8ea0b5">VICIOUS SYNC v0.7.2</div><div style="font-size:28px;font-weight:850;margin:5px 0 12px">まとめて同期</div><div id="vs-status" style="font-size:15px;line-height:1.65;color:#d7dee8">準備中…</div><div style="height:9px;background:#202733;border-radius:99px;overflow:hidden;margin-top:18px"><div id="vs-bar" style="height:100%;width:2%;background:#fff;transition:width .18s"></div></div><div id="vs-result" style="margin-top:22px"></div><div id="vs-actions" style="display:flex;flex-wrap:wrap;gap:10px;margin-top:18px"></div></div>`;document.body.appendChild(overlay);
const status=overlay.querySelector('#vs-status'),bar=overlay.querySelector('#vs-bar'),result=overlay.querySelector('#vs-result'),actions=overlay.querySelector('#vs-actions');
const setStatus=(s,p)=>{status.textContent=s;if(p!=null)bar.style.width=Math.max(2,Math.min(100,p))+'%'};
const button=(label,primary,fn)=>{const b=document.createElement('button');b.textContent=label;b.style.cssText=`flex:1;padding:14px 12px;border-radius:12px;border:${primary?'0':'1px solid #536070'};font-size:16px;font-weight:750;background:${primary?'#fff':'transparent'};color:${primary?'#0a0e14':'#fff'}`;b.onclick=fn;actions.appendChild(b);return b};
const fetchDoc=async u=>{const r=await fetch(u,{credentials:'include',cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const h=await r.text(),d=new DOMParser().parseFromString(h,'text/html');if(/login/i.test(r.url))throw new Error('ログイン状態を確認してください');return[h,d]};
const PARTNER_KEY = 'vicious.bookmarklet.partner.v2';
const BADGE_KEY = 'vicious.bookmarklet.recruit-image.v1';
let badgeRef=load(BADGE_KEY,null);
const CAL_KEY = 'vicious.mode-icons.v1';
const labels = {shuffle:'シャッフル',fixed:'固定'};
const emptyMode = () => ({mode:'unknown',confidence:'unverified'});
function explicitMode(row) {
  const words = new Map([['shuffle','shuffle'],['solo','shuffle'],['ソロ','shuffle'],['シャッフル','shuffle'],['fixed','fixed'],['team','fixed'],['チーム','fixed'],['固定','fixed']]);
  const found=new Set();
  for(const el of [row,...row.querySelectorAll('[data-mode],[data-sortie-mode],img[alt],[aria-label]')]){
    for(const attr of ['data-mode','data-sortie-mode','alt','aria-label']){
      const raw=(el.getAttribute(attr)||'').trim().toLowerCase();
      if((attr==='alt'||attr==='aria-label') && !/出撃|シャッフル|固定/.test(raw))continue;
      const label=raw.replace(/^出撃形式[：:\s]*/,'').replace(/出撃(?:形式)?$/,'');
      if(words.has(label)) found.add(words.get(label));
    }
  }
  return found;
}
function markerPath(row,element) {
  const path=[];
  for(let e=element;e!==row;e=e.parentElement){
    if(!e?.parentElement)return null;
    path.unshift([e.localName,Array.from(e.parentElement.children).indexOf(e)]);
  }
  return path.length?path:null;
}
function atPath(row,path){
  let el=row;
  for(const [tag,idx] of path){el=el.children[idx];if(el?.localName!==tag)return null}
  return el;
}
function markerSignature(el,u){
  if(!el || el.childElementCount>8 || el.querySelectorAll('*').length>20) return '';
  function resource(src){try{const url=new URL(src,u);return /^https?:$/.test(url.protocol)?url.origin+url.pathname+url.search+url.hash:src}catch{return src}}
  function shape(node){
    const parts=[node.localName];
    const attrs=['class','data-original','src','href','xlink:href','d','points','viewBox','cx','cy','r','x','y','width','height','transform','style'];
    for(const key of attrs){let val=node.getAttribute(key);if(val){if(['src','href','xlink:href','data-original'].includes(key))val=resource(val);parts.push([key,val])}}
    if(!node.children.length && /^[\uE000-\uF8FF👤👥]{1,4}$/u.test(node.textContent.trim())) parts.push(node.textContent.trim());
    for(const pseudo of [null,'::before','::after']){
      const cs=getComputedStyle(node,pseudo);
      if(pseudo && (cs.content==='none'||cs.content==='normal'))continue;
      parts.push([cs.backgroundImage,cs.backgroundPosition,cs.maskImage||cs.webkitMaskImage||'',cs.maskPosition||'',pseudo?cs.content:'']);
    }
    for(const child of node.children)parts.push(shape(child));
    return parts;
  }
  const data=JSON.stringify(shape(el));
  let repeat=1;
  for(const sib of el.parentElement.children){if(sib!==el && sib.localName===el.localName && sib.querySelectorAll('*').length<=20 && JSON.stringify(shape(sib))===data)repeat++}
  return data.length>6500?'':JSON.stringify([data,repeat]);
}
function rowMode(row,u,rules) {
  const found=explicitMode(row);
  if(rules && rules.shuffle!==rules.fixed){
    for(const mode of Object.keys(labels)){
      const el=atPath(row,rules.paths?.[mode]||rules.path),sig=markerSignature(el,u);
      if(sig&&sig===rules[mode])found.add(mode);
    }
  }
  return found.size===1?{mode:[...found][0],confidence:'verified-row'}:found.size>1?{mode:'unknown',confidence:'verified-conflict'}:emptyMode();
}
function chooseSample(mode){
  return new Promise(resolve=>{
    overlay.hidden=true;overlay.style.display='none';
    const banner=document.createElement('div');
    banner.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:2147483647;background:#10212b;color:white;padding:14px;font:15px/1.5 sans-serif';
    banner.append(document.createTextNode(mode==='badge'?'左チームの名前の下にある「パートナー急募」の画像をタップ ':labels[mode]+'の試合で、クラス横の人マーク本体をタップ（'+(mode==='fixed'?'2人。分かれていれば左側':'1人')+'） '));
    const cancel=document.createElement('button');cancel.textContent='中止';banner.append(cancel);document.body.append(banner);
    function finish(value){document.removeEventListener('click',choose,true);banner.remove();overlay.hidden=false;overlay.style.display='block';resolve(value)}
    function choose(e){
      if(banner.contains(e.target)){if(e.target===cancel)finish(null);return}
      const row=e.target.closest('a.vs-detail[href*="match_detail"]');if(!row)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(mode==='badge'){
        const asset=[e.target,...e.target.querySelectorAll('img,svg use')].map(imageRef).find(Boolean);
        if(!asset){finish(null);return}
        finish(asset);return;
      }
      const element=e.target.closest('svg')||e.target, selected=markerPath(row,element);
      if(!selected){alert('クラスの横にある人マークを直接タップしてください。');return}
      
      const sig=markerSignature(element,location.href);if(!sig){alert('この要素からアイコンを識別できません。');return}
      finish({path:selected,sig,id:new URL(row.href).searchParams.get('ts')});
    }
    document.addEventListener('click',choose,true);
  });
}
async function chooseRun(){
  const current=load(CAL_KEY,{});
  const onDay=document.querySelector('a.vs-detail[href*="match_detail"]');
  return new Promise(resolve=>{
    const start=(rules)=>{actions.replaceChildren();result.replaceChildren();resolve(rules)};
    const message=()=>{status.textContent=current.pair?'登録した人マークで照合します。':'初回は日別一覧で人マークを登録できます。形式が分からない試合は未判定で取り込みます。'};
    message();
    button('同期を始める',true,()=>start(current.pair));
    if(onDay)button('人マーク登録',false,async()=>{
      const one=await chooseSample('shuffle');
      if(!one){message();return}
      current.one=one;save(CAL_KEY,current);
      const two=await chooseSample('fixed');
      if(!two){status.textContent='1人マークを保存しました。固定がある日別一覧で「2人目を登録」を選べます。';return}
      finishPair(one,two);
    });
    if(onDay)button('急募の画像を登録',false,async()=>{
      const ref=await chooseSample('badge');
      if(!ref){status.textContent='文字のラベルは自動で読み取ります。画像の場合はラベル本体をタップしてください。';return}
      badgeRef=ref;save(BADGE_KEY,ref);status.textContent='急募の画像を登録しました。「同期を始める」で反映します。';
    });
    function finishPair(one,two){
      if(!two || one.id===two.id || one.sig===two.sig){status.textContent='異なる2試合で人マークを区別できませんでした。試合別に手動修正できます。';return}
      current.pair={paths:{shuffle:one.path,fixed:two.path},shuffle:one.sig,fixed:two.sig};delete current.one;save(CAL_KEY,current);
      start(current.pair);
    }
    if(onDay && current.one)button('2人目を登録',false,async()=>{const two=await chooseSample('fixed');if(two)finishPair(current.one,two)});
    button('閉じる',false,()=>{overlay.remove();resolve(false)});
    if(current.pair)button('登録解除',false,()=>{delete current.pair;delete current.one;save(CAL_KEY,current);start(null)});
  });
}
const isRecruitLabel=value=>/^(?:出撃形式:?)?[【(\[〔「]?パートナー急募[】)\]〕」]?(?:で出撃|出撃)?$/.test(
  (value||'').normalize('NFKC').replace(/\s+/g,''));
const nameSelector='.name,.player-name,p.fz-xs.fw-b';
function rangeRect(node){
  const range=node.ownerDocument.createRange();
  if(node.nodeType===3)range.selectNode(node);
  else range.selectNodeContents(node);
  return range.getBoundingClientRect();
}
function sideOf(rect,mid){
  if(!rect.width || !rect.height)return null;
  if(rect.right<=mid)return 'own';
  if(rect.left>=mid)return 'opponent';
  return null;
}
function imageRef(el){
  if(el.matches('img'))return el.getAttribute('data-original')||el.getAttribute('src');
  if(el.matches('svg use'))return el.getAttribute('href')||el.getAttribute('xlink:href');
  const css=el.ownerDocument.defaultView?.getComputedStyle(el);
  return css?.backgroundImage?.includes('url(')?css.backgroundImage+' '+css.backgroundPosition:null;
}
function listPartner(row,ref){
  const bounds=row.getBoundingClientRect(),mid=bounds.left+bounds.width/2;
  if(!bounds.width || !bounds.height)return null;
  const walkers=row.ownerDocument.createTreeWalker(row,NodeFilter.SHOW_TEXT);
  const names={own:[],opponent:[]}, badges=[];
  for(let n=walkers.nextNode();n;n=walkers.nextNode()){
    const value=n.nodeValue.trim(),el=n.parentElement;
    if(!value || el.closest('script,style,[hidden]'))continue;
    const rect=rangeRect(n),side=sideOf(rect,mid);
    if(isRecruitLabel(value)){
      if(!el.matches(nameSelector))badges.push(rect);
    }else if(side && rect.top>=bounds.top+bounds.height*.49 && !/^(?:[0-9]+\s*WINS?|WIN|LOSE|VS|クラス|\d+:\d+)$/i.test(value)){
      // Use the visible names to locate the two columns, including names separated with <br>.
      let insideLabel=false;
      for(let parent=el;parent && parent!==row && !insideLabel;parent=parent.parentElement)insideLabel=isRecruitLabel(parent.textContent);
      if(!insideLabel)names[side].push(rect);
    }
  }
  const unknownImages=[];
  for(const el of row.querySelectorAll('*')){
    if(el.closest('[hidden]') || el.matches(nameSelector))continue;
    if(el.childElementCount && isRecruitLabel(el.textContent) && !el.querySelector(nameSelector)){
      badges.push(rangeRect(el));
    }
    const rect=el.getBoundingClientRect();
    if(!rect.width || !rect.height)continue;
    const labelled=['alt','aria-label','title'].some(k=>isRecruitLabel(el.getAttribute(k)));
    if(labelled)badges.push(rect);
    else if(!el.childElementCount && rect.top>bounds.top+bounds.height*.5){
      const view=el.ownerDocument.defaultView;
      const labelInCSS=['::before','::after'].some(p=>isRecruitLabel(view.getComputedStyle(el,p).content.replace(/^["']|["']$/g,'')));
      if(labelInCSS){badges.push(rect);continue}
      const asset=imageRef(el);
      if(asset && ref && asset===ref)badges.push(rect);
      else if(asset && !el.textContent.trim())unknownImages.push(rect);
    }
  }
  if(!names.own.length || !names.opponent.length)return null;
  // A teammate may have the literal badge text as their nickname. The badge is on the line below both names.
  function nameLines(rects){
    const ordered=rects.sort((a,b)=>a.top-b.top),first=ordered[0];
    const second=ordered.find(r=>r.top>=first.top+first.height*.65);
    return second ? [first,second] : [first];
  }
  const own=nameLines(names.own),opponent=nameLines(names.opponent);
  const bottom=own.length===2 ? own[1].bottom : own[0].bottom+(opponent.at(-1).top-opponent[0].top);
  const belowName=r=>r.height>0 && r.top>=bottom-2;
  if(badges.some(r=>sideOf(r,mid)==='own' && belowName(r)))return 'recruit';
  if(badges.some(r=>r.width && !sideOf(r,mid) && r.top>=own[0].top))return null;
  if(unknownImages.some(r=>sideOf(r,mid)==='own' && belowName(r)))return null;
  return 'other';
}
function isMatchDetail(d){
  return !!(d.querySelector('#panel1 .name,#panel1 img.item-icon-img') && d.querySelector('#panel3 li.item'));
}
function detailPartner(d,name){
  const panel=d.querySelector('#panel1'),players=[...panel.querySelectorAll('.name')];
  if(players.length!==4 || !name)return null;
  const self=players.findIndex(p=>text(p)===name);
  if(self<0 || players.filter(p=>text(p)===name).length!==1)return null;
  let opponent=false;
  for(const el of panel.querySelectorAll('*')){
    if(el.closest('.name,.player-name,a[href]') || el.querySelector('.name,.player-name'))continue;
    if(![el.textContent,el.getAttribute('alt'),el.getAttribute('title'),el.getAttribute('aria-label')].some(isRecruitLabel))continue;
    for(let group=el.parentElement;group && group!==panel;group=group.parentElement){
      const owners=players.map((p,i)=>group.contains(p)?Math.floor(i/2):null).filter(i=>i!==null);
      if(!owners.length)continue;
      if(owners.every(i=>i===Math.floor(self/2)))return 'recruit';
      if(owners.every(i=>i!==Math.floor(self/2)))opponent=true;
      break;
    }
  }
  return opponent?'other':null;
}
function daily(d,u,rules){
  const box=d.querySelector('.content > .box')||d;
  const day=text(box.querySelector('h3 .datetime'))||text(d.querySelector('h3 .datetime'));
  const venue=text(box.querySelector('h3 .col-stand'))||text(d.querySelector('h3 .col-stand'));
  const rows=[];
  for(const a of d.querySelectorAll('a.vs-detail[href*="match_detail"]')){
    const url=new URL(a.getAttribute('href'),u),ts=url.searchParams.get('ts');
    if(!ts)continue;
    const name=text(a.querySelector('p.fz-xs.fw-b'));
    const mode=rowMode(a,u,rules);
    rows.push({href:url.href,ts,time:text(a.querySelector('.datetime')),
      result:a.classList.contains('win')?'win':a.classList.contains('lose')?'lose':null,
      name:/^\d+WINS$/i.test(name)?'':name,mode:mode.mode,modeConfidence:mode.confidence,
      partnerType:listPartner(a,badgeRef)});
  }
  const pages=[...d.querySelectorAll('.page-send a[href*="daily_detail"]')].map(a=>new URL(a.getAttribute('href'),u).href);
  return {day,venue,rows,pages};
}
async function readDaily(d,u,rules) {
  if(d===document) return daily(d,u,rules);
  const frame=document.createElement('iframe');
  frame.setAttribute('sandbox','allow-same-origin');
  frame.setAttribute('aria-hidden','true');
  frame.style.cssText='position:fixed;left:-200vw;top:0;width:'+document.documentElement.clientWidth+'px;height:700px;pointer-events:none;border:0';
  const view=d.cloneNode(true);
  for(const node of view.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv],link:not([rel="stylesheet"])'))node.remove();
  const base=view.createElement('base');base.href=u;view.head.prepend(base);
  const ready=new Promise(resolve=>{frame.onload=()=>resolve(true);setTimeout(()=>resolve(false),4000)});
  frame.srcdoc='<!doctype html>'+view.documentElement.outerHTML;
  document.body.append(frame);
  try{return await ready && frame.contentDocument?.documentElement ? await daily(frame.contentDocument,u,rules) : await daily(d,u,null)}
  finally{frame.remove()}
}
const score=li=>{const o={};for(const dl of li.querySelectorAll('dl')){const k=text(dl.querySelector('dt')).replace(/\s+/g,''),v=num(text(dl.querySelector('dd')));if(k.includes('スコア'))o.score=v;else if(k==='撃墜')o.kills=v;else if(k==='被撃墜')o.deaths=v;else if(k.includes('EXバーストダメージ'))o.burstDamage=v;else if(k.includes('与ダメージ'))o.damageDealt=v;else if(k.includes('被ダメージ'))o.damageTaken=v}const c=[...li.classList].find(x=>/^rank-band\d+$/.test(x));o.rank=c?Number(c.replace('rank-band','')):null;return o};
const timeline=h=>{const d=new DOMParser().parseFromString(h,'text/html'),s=[...d.scripts].map(x=>x.textContent||'').find(x=>x.includes('var dataset')&&x.includes('vis.DataSet'))||'',out=[],re=/var start_time = new Date\(0,\s*0,\s*0,\s*(\d+),\s*(\d+),\s*(\d+)\);\s*(?:var end_time = new Date\(0,\s*0,\s*0,\s*(\d+),\s*(\d+),\s*(\d+)\);\s*)?dataset\.push\(\{\s*id:\s*\d+,\s*group:\s*["']([^"']+)["'],\s*start:\s*start_time(?:,\s*end:\s*end_time)?(?:,\s*className:\s*["']([^"']+)["'])?(?:,\s*type:\s*["']([^"']+)["'])?\s*\}\);/g;let m;while((m=re.exec(s)))out.push({g:m[7],a:sec(m[1],m[2],m[3]),b:m[4]!=null?sec(m[4],m[5],m[6]):null,c:m[8]||null,t:m[9]||null});return out};
const parseDetail=(h,d,meta)=>{const names=[...d.querySelectorAll('#panel1 .name')].map(text).filter(Boolean);let i=meta.name?names.indexOf(meta.name):-1;if(i<0)i=0;const imgs=[...d.querySelectorAll('#panel1 img.item-icon-img')].map(img=>img.getAttribute('data-original')||img.getAttribute('src')||''),keys=imgs.map(machineKey),rows=[...d.querySelectorAll('#panel3 li.item')].map(score),self={...(rows[i]||{}),machineKey:keys[i]||null},groups=['team1-1','team1-2','team2-1','team2-2'],selfGroup=groups[i],allyIndex=i<2?(i===0?1:0):(i===2?3:2),allyGroup=groups[allyIndex],enemyGroups=i<2?groups.slice(2):groups.slice(0,2),allEv=timeline(h),ev=allEv.filter(x=>x.g===selfGroup),de=ev.filter(x=>x.t==='point').map(x=>x.a),allyDe=allEv.filter(x=>x.g===allyGroup&&x.t==='point').map(x=>x.a),enemyDe=allEv.filter(x=>enemyGroups.includes(x.g)&&x.t==='point').map(x=>x.a),bu=ev.filter(x=>/^exbst-(f|s|e)$/.test(x.c||'')),rd=ev.filter(x=>x.c==='ex'),fd=de[0]??null,fb=bu[0]?.a??null,held=de.filter(x=>rd.some(y=>y.a<=x&&(y.b==null||x<=y.b+.001))),allyBefore=fd==null?0:allyDe.filter(x=>x<fd).length,lateRoute=fd!=null&&allyBefore>=2,postDeathBurst=fd!=null?bu.some(x=>x.a>fd):false;return{selfName:meta.name||names[i]||null,self,deathsSec:de,allyDeathsSec:allyDe,enemyDeathsSec:enemyDe,machineKeys:keys,selfIndex:i,burst:{count:bu.length,types:bu.map(x=>x.c.slice(-1).toUpperCase()),activationsSec:bu.map(x=>x.a),firstBeforeDeath:fb!=null&&(fd==null||fb<fd),heldDeathCount:held.length},route:{known:true,allyDeathsBeforeFirstSelfDeath:fd==null?null:allyBefore,lateRoute:fd==null?null:lateRoute,postDeathBurst:fd==null?null:postDeathBurst}}};
try{
const rules=await chooseRun();if(rules===false)return;
const known=load(KNOWN_KEY,{}),partnerCache=load(PARTNER_KEY,{}),matches=[],failed=[],matchModePatches=[];let inspected=0;
const saveProgress=()=>{save(KNOWN_KEY,known);save(PARTNER_KEY,partnerCache)};
for(let di=0;di<dayUrls.length;di++){
  const dayUrl=dayUrls[di],root=new URL(dayUrl);root.searchParams.delete('page');setStatus(`日付を確認中… ${di+1}/${dayUrls.length}`,4+26*(di/dayUrls.length));
  const queue=[root.href],seen=new Set(),byId=new Map();let day='',venue='';
  while(queue.length){
    const u=queue.shift();if(seen.has(u))continue;seen.add(u);
    const d=u===location.href?document:(await fetchDoc(u))[1],p=await readDaily(d,u,rules);day=day||p.day;venue=venue||p.venue;
    p.rows.forEach(r=>byId.set(r.ts,r));
    p.pages.forEach(x=>{const y=new URL(x);if(y.searchParams.get('ts')===root.searchParams.get('ts')&&!seen.has(y.href))queue.push(y.href)});
    await sleep(70)
  }
  if(!byId.size)continue;inspected++;

  const key=(root.searchParams.get('ts')||day)+'|'+(root.searchParams.get('param')||'')+'|'+venue;
  const done=new Set(known[key]||[]);
  for(const [k,v] of Object.entries(known)){
    if(k.startsWith(key+'|')&&Array.isArray(v))for(const id of v)done.add(String(id));
  }
  let i=0;
  for(const m of byId.values()){
    const id=String(m.ts),fresh=!done.has(id);
    let partnerType=m.partnerType || partnerCache[id] || null;
    let detail=null;
    i++;
    if(fresh || (!partnerType && m.mode!=='shuffle')){
      setStatus(`${day||'日付'}：戦績を確認中 ${i}/${byId.size}　全体 +${matches.length}`,30+60*((di+i/byId.size)/dayUrls.length));
      try{
        const [html,d]=await fetchDoc(m.href);
        if(!isMatchDetail(d))throw new Error('試合詳細を確認できません');
        if(!partnerType)partnerType=detailPartner(d,m.name);
        if(fresh && (m.result==='win'||m.result==='lose'))detail=parseDetail(html,d,m);
      }catch(e){failed.push({ts:id,day,error:String(e.message||e)})}
      await sleep(110);
    }
    if(partnerType)partnerCache[id]=partnerType;
    const mode=partnerType==='recruit'? 'fixed':m.mode;
    const modeConfidence=partnerType==='recruit'?'verified-row':m.modeConfidence;
    const fields={matchId:id,mode,modeConfidence,partnerType,partnerSource:'team-check'};
    matchModePatches.push(fields);
    if(detail){
      matches.push({...fields,matchTs:Number(m.ts),day,venue,time:m.time,result:m.result,...detail});
      done.add(id);
    }
  }
  known[key]=[...done].slice(-1800)
}
const dedupPatches=[...new Map(matchModePatches.map(p=>[String(p.matchId),p])).values()];
const wins=matches.filter(x=>x.result==='win').length,payload={schemaVersion:12,source:'GUNDAM VS. MOBILE / EXVS2IB',incremental:true,batch:true,daysInspected:inspected,matchModePatches:dedupPatches,matches},json=JSON.stringify(payload);
let handoff=null;try{const gz=await gzipText(json);if(gz&&gz.length<60000)handoff=APP+'#gz='+gz}catch{}if(!handoff){const enc=encodeText(json);if(enc.length<28000)handoff=APP+'#import='+enc}
setStatus('同期完了',100);result.innerHTML=`<div style="font-size:28px;font-weight:850">+${matches.length}試合</div><div style="margin-top:7px;color:#b9c4d1">${inspected}日分を確認 ・ ${wins}勝 ${matches.length-wins}敗<br>出撃形式 ${dedupPatches.filter(p=>p.mode!=='unknown').length}試合を判定 ・ パートナー急募 ${dedupPatches.filter(p=>p.partnerType==='recruit').length}試合${failed.length?` ・ 取得失敗 ${failed.length}試合（次回再試行）`:''}</div>`;button('閉じる',false,()=>overlay.remove());button(matches.length||dedupPatches.length?'Viciousへ送る':'Viciousを開く',true,async()=>{if(matches.length||dedupPatches.length){if(handoff){saveProgress();location.assign(handoff);return}if(await copy(json)){saveProgress();location.assign(APP+'#sync')}else{const ta=document.createElement('textarea');ta.value=json;result.replaceChildren(ta);ta.select();setStatus('JSONをコピーしてViciousの＋から読み込んでください',100)}}else location.assign(APP)})
}catch(e){setStatus('エラー',100);result.innerHTML=`<div style="font-size:18px;font-weight:750;color:#ffb7b7">${String(e.message||e)}</div><div style="margin-top:8px;color:#b9c4d1">ページを再読み込みして、もう一度実行してください。</div>`;button('閉じる',true,()=>overlay.remove())}
})();