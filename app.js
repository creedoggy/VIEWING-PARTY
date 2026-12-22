const $ = (id) => document.getElementById(id);
const state = { videos: [], channels: [], view: "home", filter: "all", query: "", current: null, recFilter: "all" };
const STORAGE_CHANNELS = "bt_registered_channels_v2";
const STORAGE_MANUAL_VIDEOS = "bt_manual_videos_v1";
const readSet = key => { try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); } };
const favorites = readSet("bt_favorites"), history = readSet("bt_history");
const saveSet = (key, set) => localStorage.setItem(key, JSON.stringify([...set]));
const getRegistered = () => { try { return JSON.parse(localStorage.getItem(STORAGE_CHANNELS)||"[]"); } catch { return []; } };
const saveRegistered = list => localStorage.setItem(STORAGE_CHANNELS, JSON.stringify(list));

function exportChannels(){
 const channels=getRegistered().map(ch=>({channel_id:ch.channel_id,name:ch.name||ch.channel_id,category:ch.category||"기타"}));
 if(!channels.length){toast("내보낼 채널이 없습니다.");return;}
 const payload={app:"BaseballTube",type:"channel-list",version:1,exported_at:new Date().toISOString(),channels};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob);const a=document.createElement("a");
 a.href=url;a.download=`baseballtube-channels-${new Date().toISOString().slice(0,10)}.json`;
 document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
 toast(`${channels.length}개 채널 목록을 내보냈습니다.`);
}
async function importChannels(file){
 if(!file)return;
 try{
  if(file.size>1024*1024)throw new Error("파일 크기가 너무 큽니다.");
  const data=JSON.parse(await file.text());
  if(data?.type!=="channel-list"||!Array.isArray(data.channels))throw new Error("BaseballTube 채널 목록 파일이 아닙니다.");
  const valid=data.channels.filter(ch=>ch&&/^UC[\w-]{22}$/.test(String(ch.channel_id||""))).map(ch=>({channel_id:String(ch.channel_id),name:String(ch.name||ch.channel_id).slice(0,150),category:["음악","스포츠","게임","과학","역사","예능","뉴스","기타"].includes(ch.category)?ch.category:"기타",source:"registered"}));
  if(!valid.length)throw new Error("가져올 수 있는 유효한 채널이 없습니다.");
  const current=getRegistered(),known=new Set(current.map(ch=>ch.channel_id));
  const added=valid.filter(ch=>!known.has(ch.channel_id));
  if(!added.length){toast("가져올 새 채널이 없습니다. 이미 모두 등록되어 있어요.");return;}
  saveRegistered([...current,...added]);
  toast(`${added.length}개 채널을 가져왔습니다. 영상을 불러옵니다.`);
  await loadAllRegistered();
 }catch(err){toast(`가져오기에 실패했습니다: ${err.message}`);}
 finally{$("importChannelsFile").value="";}
}
const escapeHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const duration = n => { n = Number(n)||0; const h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60; return h ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${m}:${String(s).padStart(2,'0')}`; };
const dateText = d => { if(!d) return ""; const date=new Date(d); return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("ko-KR",{year:"numeric",month:"short",day:"numeric"}); };
function getManualVideos(){ try { return JSON.parse(localStorage.getItem(STORAGE_MANUAL_VIDEOS)||"[]"); } catch { return []; } }
function saveManualVideos(list){ localStorage.setItem(STORAGE_MANUAL_VIDEOS, JSON.stringify(list)); }
function allVideos(){
 const channelVideos = state.channels.flatMap(ch => (ch.videos||[]).map(v => ({...v,channel_id:v.channel_id||ch.channel_id,channel_name:v.channel_name||ch.channel_name||"YouTube 채널",category:v.category||ch.category||"기타"})));
 const ids = new Set(channelVideos.map(v => v.video_id));
 return [...channelVideos, ...getManualVideos().filter(v => !ids.has(v.video_id))];
}
function getVisible(){
 let list=[...state.videos];
 if(state.view==="favorites") list=list.filter(v=>favorites.has(v.channel_id));
 if(state.view==="history") list=list.filter(v=>history.has(v.video_id));
 if(state.view==="latest") list.sort((a,b)=>new Date(b.published_at||b.added_at||0)-new Date(a.published_at||a.added_at||0));
 if(state.view==="category") list=list.filter(v=>v.category===state.category);
 if(state.filter==="baseball") list=list.filter(v=>v.category==="스포츠" || v.is_baseball);
 if(state.filter==="shorts") list=list.filter(v=>v.is_short || (Number(v.duration_sec)>0 && Number(v.duration_sec)<=60));
 if(state.query) { const q=state.query.toLowerCase(); list=list.filter(v=>(v.title+" "+v.channel_name).toLowerCase().includes(q)); }
 return list;
}
function card(v){return `<article class="video-card" data-id="${escapeHtml(v.video_id)}"><div class="thumb-wrap"><img class="thumb" loading="lazy" src="${escapeHtml(v.thumbnail||`https://i.ytimg.com/vi/${v.video_id}/hqdefault.jpg`)}" alt="">${Number(v.duration_sec)>0?`<span class="duration">${duration(v.duration_sec)}</span>`:""}${v.is_short?'<span class="short-badge">SHORTS</span>':''}</div><div class="card-info"><div class="channel-avatar">${escapeHtml((v.channel_name||"야").slice(0,1))}</div><div class="card-text"><div class="card-title">${escapeHtml(v.title)}</div><div class="card-sub">${escapeHtml(v.channel_name)} · ${escapeHtml(v.category||"기타")} · ${dateText(v.published_at)}</div></div></div></article>`;}
function render(){
 const list=getVisible();
 $("videoGrid").innerHTML=list.map(card).join("");
 $("resultCount").textContent=`${list.length}개 영상`;
 $("emptyState").classList.toggle("hidden",list.length>0 || state.view==="channels");
 $("channelManager").classList.toggle("hidden",state.view!=="channels");
 $("videoGrid").classList.toggle("hidden",state.view==="channels");
 $("filters").classList.toggle("hidden",state.view==="channels");
 document.querySelectorAll(".nav-item").forEach(el=>el.classList.toggle("active",el.dataset.view===state.view));
 document.querySelectorAll("#filters .chip").forEach(el=>el.classList.toggle("selected",el.dataset.filter===state.filter));
 document.querySelectorAll(".video-card").forEach(el=>el.addEventListener("click",()=>openVideo(state.videos.find(v=>v.video_id===el.dataset.id))));
 if(state.view==="channels")renderRegistered();
}
function renderRegistered(){
 const list=getRegistered();$("channelCount").textContent=`${list.length}개`;
 $("registeredChannels").innerHTML=list.map(ch=>`<div class="registered-channel"><div class="channel-avatar">${escapeHtml((ch.name||"채").slice(0,1))}</div><div class="registered-channel-info"><strong>${escapeHtml(ch.name)}</strong><small>${escapeHtml(ch.category)} · ${escapeHtml(ch.channel_id)}</small></div><button data-refresh="${escapeHtml(ch.channel_id)}">갱신</button><button class="remove" data-remove="${escapeHtml(ch.channel_id)}">삭제</button></div>`).join("") || '<div class="manager-empty">아직 등록된 채널이 없습니다. 위에 채널 주소를 붙여넣어 추가해 보세요.</div>';
 $("registeredChannels").querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{saveRegistered(getRegistered().filter(ch=>ch.channel_id!==b.dataset.remove));loadAllRegistered();});
 $("registeredChannels").querySelectorAll("[data-refresh]").forEach(b=>b.onclick=()=>refreshOne(b.dataset.refresh));
 const manual=getManualVideos();
 $("manualVideoCount").textContent=`${manual.length}개`;
 $("manualVideos").innerHTML=manual.map(v=>`<div class="registered-channel"><div class="channel-avatar">▶</div><div class="registered-channel-info"><strong>${escapeHtml(v.title)}</strong><small>${escapeHtml(v.channel_name)} · ${escapeHtml(v.video_id)}</small></div><button class="remove" data-delete-video="${escapeHtml(v.video_id)}">삭제</button></div>`).join("") || '<div class="manager-empty">직접 등록한 영상이 없습니다.</div>';
 $("manualVideos").querySelectorAll("[data-delete-video]").forEach(b=>b.onclick=()=>{saveManualVideos(getManualVideos().filter(v=>v.video_id!==b.dataset.deleteVideo));state.videos=allVideos();render();renderRegistered();toast("직접 등록한 영상을 삭제했습니다.");});
}

function extractVideoId(input){
 const raw=input.trim();
 if(/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
 try{
  const u=new URL(raw); const host=u.hostname.replace(/^www\./,"");
  if(host==="youtu.be") return u.pathname.split("/").filter(Boolean)[0]||"";
  if(["youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com"].includes(host)){
   const v=u.searchParams.get("v"); if(v) return v;
   const parts=u.pathname.split("/").filter(Boolean);
   if(["shorts","embed","live","v"].includes(parts[0])) return parts[1]||"";
  }
 }catch{}
 return "";
}
async function addManualVideo(e){
 e.preventDefault();
 const url=$("manualVideoUrl").value.trim(), title=$("manualVideoTitle").value.trim();
 const channelName=$("manualVideoChannel").value.trim()||"직접 등록";
 const category=$("manualVideoCategory").value;
 const videoId=extractVideoId(url);
 if(!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)){toast("올바른 YouTube 영상 주소를 입력해 주세요.");return;}
 if(!title){toast("영상 제목을 입력해 주세요.");$("manualVideoTitle").focus();return;}
 if(state.videos.some(v=>v.video_id===videoId)){toast("이미 목록에 있는 영상입니다.");return;}
 const item={video_id:videoId,title,channel_id:`manual:${channelName}`,channel_name:channelName,category,published_at:"",added_at:new Date().toISOString(),duration_sec:0,is_short:false,thumbnail:`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,source:"manual"};
 const list=getManualVideos();list.unshift(item);saveManualVideos(list);
 state.videos=allVideos();$("manualVideoForm").reset();render();renderRegistered();toast("영상을 추가했습니다. 재생 시간을 확인하고 있어요.");
 try{
  const result=await api("",{action:"duration",video_id:videoId});
  if(Number(result.duration_sec)>0){
   const updated=getManualVideos().map(v=>v.video_id===videoId?{...v,duration_sec:Number(result.duration_sec),is_short:Number(result.duration_sec)<=60}:v);
   saveManualVideos(updated);state.videos=allVideos();render();
  } else { toast("영상은 추가됐지만 재생 시간을 가져오지 못했습니다."); }
 }catch(_){toast("영상은 추가됐지만 재생 시간 조회에 실패했습니다.");}
}

async function api(url, body){
 const res=await fetch("/.netlify/functions/channel",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await res.json().catch(()=>({error:"서버 응답을 읽을 수 없습니다."}));
 if(!res.ok)throw new Error(data.error||`요청 실패 (${res.status})`);
 return data;
}
async function addChannel(e){
 e.preventDefault();const input=$("channelUrl"),category=$("channelCategory"),btn=$("addChannelBtn");
 const url=input.value.trim();if(!url)return;
 btn.disabled=true;btn.textContent="조회 중…";
 try{
  const result=await api("",{action:"add",url,category:category.value});
  const current=getRegistered();if(current.some(ch=>ch.channel_id===result.channel.channel_id))throw new Error("이미 등록된 채널입니다.");
  current.push(result.channel);saveRegistered(current);toast(`${result.channel.name} 채널을 등록했습니다.`);
  input.value="";await loadAllRegistered();
 }catch(err){toast(err.message);}
 finally{btn.disabled=false;btn.textContent="채널 추가";}
}
async function loadAllRegistered(){
 const registered=getRegistered();const base=state.channels.filter(ch=>ch.source!=="registered");
 const loaded=[];
 for(const ch of registered){
  try{const data=await api("",{action:"feed",channel_id:ch.channel_id,category:ch.category});loaded.push(data.channel);}
  catch(err){loaded.push({...ch,videos:[],load_error:err.message});}
 }
 state.channels=[...base,...loaded];state.videos=allVideos();render();
}
async function refreshOne(id){toast("채널 영상을 갱신하고 있어요.");await loadAllRegistered();toast("채널 목록을 갱신했습니다.");}
function openVideo(v){
 if(!v)return;state.current=v;state.recFilter="all";history.delete(v.video_id);history.add(v.video_id);saveSet("bt_history",history);
 $("watchTitle").textContent=v.title;$("watchSubline").textContent=`${v.channel_name} · ${dateText(v.published_at)}`;
 $("player").innerHTML=`<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.video_id)}?autoplay=1&playsinline=1" title="${escapeHtml(v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><button class="player-fullscreen-btn" id="playerFullscreenBtn" type="button" title="전체 화면" aria-label="전체 화면">⛶</button>`;
 $("playerFullscreenBtn").onclick=togglePlayerFullscreen;
 $("openYoutube").href=`https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}`;$("watchFavorite").textContent=favorites.has(v.channel_id)?"★":"☆";
 $("watchOverlay").classList.remove("hidden");renderRecommendations();render();
}
async function togglePlayerFullscreen(){
 const player=$("player");
 try{
  if(document.fullscreenElement){await document.exitFullscreen();}
  else if(player.requestFullscreen){await player.requestFullscreen();}
  else toast("이 브라우저에서는 전체 화면을 지원하지 않습니다.");
 }catch(err){toast("전체 화면 전환을 완료하지 못했습니다.");}
}
document.addEventListener("fullscreenchange",()=>{
 const btn=$("playerFullscreenBtn");
 if(btn){const active=document.fullscreenElement===$("player");btn.textContent=active?"⤢":"⛶";btn.title=active?"전체 화면 해제":"전체 화면";btn.setAttribute("aria-label",btn.title);}
});
function closeVideo(){$("player").innerHTML="";$("watchOverlay").classList.add("hidden");state.current=null;}
function recommendations(){
 const cur=state.current;if(!cur)return [];
 const same=state.videos.filter(v=>v.video_id!==cur.video_id&&v.channel_id===cur.channel_id);
 const sameCategory=state.videos.filter(v=>v.video_id!==cur.video_id&&v.channel_id!==cur.channel_id&&v.category===cur.category);
 return state.recFilter==="channel"?same.slice(0,40):[...same.slice(0,8),...sameCategory].slice(0,40);
}
function renderRecommendations(){
 const cur=state.current;if(!cur)return;
 const same=state.videos.some(v=>v.video_id!==cur.video_id&&v.channel_id===cur.channel_id);
 const other=state.videos.some(v=>v.video_id!==cur.video_id&&v.channel_id!==cur.channel_id&&v.category===cur.category);
 const filters=same&&other?["all","channel"]:[];
 $("recommendFilters").innerHTML=filters.map(f=>`<button class="chip ${state.recFilter===f?"selected":""}" data-rf="${f}">${f==="all"?"같은 분야":"같은 채널"}</button>`).join("");
 $("recommendFilters").querySelectorAll("button").forEach(b=>b.onclick=()=>{state.recFilter=b.dataset.rf;renderRecommendations();});
 $("recommendList").innerHTML=recommendations().map(v=>`<div class="recommendation" data-id="${escapeHtml(v.video_id)}"><img loading="lazy" src="${escapeHtml(v.thumbnail||`https://i.ytimg.com/vi/${v.video_id}/hqdefault.jpg`)}" alt=""><div><div class="recommendation-title">${escapeHtml(v.title)}</div><div class="recommendation-sub">${escapeHtml(v.channel_name)}<br>${dateText(v.published_at)}</div></div></div>`).join("")||'<p class="side-note">추천 영상이 없습니다.</p>';
 $("recommendList").querySelectorAll(".recommendation").forEach(el=>el.onclick=()=>openVideo(state.videos.find(v=>v.video_id===el.dataset.id)));
}
document.querySelectorAll(".nav-item").forEach(el=>el.onclick=()=>{state.view=el.dataset.view;state.query="";$("searchInput").value="";render();$("sidebar").classList.remove("open");});
document.querySelectorAll("#filters .chip").forEach(el=>el.onclick=()=>{state.filter=el.dataset.filter;render();});
$("searchForm").onsubmit=e=>{e.preventDefault();state.query=$("searchInput").value.trim();state.view="home";render();};
$("searchInput").oninput=()=>{state.query=$("searchInput").value.trim();state.view="home";render();};
$("closeWatch").onclick=closeVideo;$("watchOverlay").onclick=e=>{if(e.target===$("watchOverlay"))closeVideo();};
$("watchFavorite").onclick=()=>{if(!state.current)return;const id=state.current.channel_id;if(favorites.has(id))favorites.delete(id);else favorites.add(id);saveSet("bt_favorites",favorites);$("watchFavorite").textContent=favorites.has(id)?"★":"☆";render();};
$("copyLink").onclick=async()=>{if(!state.current)return;const url=`https://www.youtube.com/watch?v=${state.current.video_id}`;try{await navigator.clipboard.writeText(url);toast("영상 링크를 복사했습니다.");}catch{toast(url);}};
$("refreshBtn").onclick=async()=>{await loadAllRegistered();toast("영상 목록을 갱신했습니다.");};
$("homeBrand").onclick=e=>{e.preventDefault();state.view="home";state.filter="all";state.query="";$("searchInput").value="";render();};
$("menuBtn").onclick=()=>$("sidebar").classList.toggle("open");
$("channelForm").onsubmit=addChannel;
$("exportChannelsBtn").onclick=exportChannels;
$("importChannelsBtn").onclick=()=>$("importChannelsFile").click();
$("importChannelsFile").onchange=e=>importChannels(e.target.files?.[0]);
$("manualVideoForm").onsubmit=addManualVideo;
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeVideo();});
let toastTimer;function toast(msg){const el=$("toast");el.textContent=msg;el.classList.remove("hidden");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add("hidden"),3000);}
async function fillMissingManualDurations(){
 const list=getManualVideos();
 const missing=list.filter(v=>!Number(v.duration_sec));
 if(!missing.length)return;
 let changed=false;
 for(let i=0;i<missing.length;i+=3){
  const batch=missing.slice(i,i+3);
  const results=await Promise.all(batch.map(async v=>{
   try{return {video_id:v.video_id,duration_sec:Number((await api("",{action:"duration",video_id:v.video_id})).duration_sec)||0};}
   catch{return {video_id:v.video_id,duration_sec:0};}
  }));
  for(const result of results){
   if(result.duration_sec>0){const target=list.find(v=>v.video_id===result.video_id);if(target){target.duration_sec=result.duration_sec;target.is_short=result.duration_sec<=60;changed=true;}}
  }
 }
 if(changed){saveManualVideos(list);state.videos=allVideos();render();}
}
async function init(){
 try{const res=await fetch("data/feed.json");const data=await res.json();state.channels=(data.channels||[]).map(ch=>({...ch,source:"seed"}));state.videos=allVideos();}
 catch(e){state.channels=[];state.videos=[];}
 render();await loadAllRegistered();await fillMissingManualDurations();
}
init();
