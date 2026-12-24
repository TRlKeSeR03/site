
(()=>{
const base="https://squad-admin.ayazinlikocer.workers.dev/api/edits";
const $=id=>document.getElementById(id);
const token=()=>localStorage.getItem("squad_score_admin_password")||"";
let admin=false, editing=null;
const headers=()=>({"X-Admin-Password":token()});
const status=(id,msg)=>$(id).textContent=msg;
async function api(path="",opts={}){
 const r=await fetch(base+path,{...opts,headers:{...headers(),...opts.headers}});
 const d=await r.json(); if(!r.ok)throw Error(d.error||"İşlem başarısız."); return d;
}
function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;return b;}
function render(videos,host,state){
 host.replaceChildren();
 if(!videos.length){host.textContent="Henüz video yok.";return;}
 for(const v of videos){
  const card=document.createElement("article");card.className="panel";
  const video=document.createElement("video");video.controls=true;video.preload="metadata";video.src=base+"/"+state+"/"+v.id;
  video.style.width="100%";video.style.maxHeight="420px";
  const title=document.createElement("h3");title.textContent=v.title;
  const desc=document.createElement("p");desc.textContent=v.description;
  const link=document.createElement("a");link.href=video.src+"?download=1";link.textContent="İndir";
  card.append(video,title,desc,link);
  if(admin){
   card.append(button("Düzenle",()=>{editing={v,state};$("editTitle").value=v.title;$("editDesc").value=v.description;$("editFile").required=false;$("editFileLabel").hidden=true;$("editForm").hidden=false;}));
   if(state==="pending")card.append(button("Onayla",()=>act(state,v.id,"POST","/approve")));
   card.append(button(state==="pending"?"Reddet":"Sil",()=>{if(confirm("Bu video silinsin mi?"))act(state,v.id,"DELETE");}));
  }
  host.append(card);
 }
}
async function act(state,id,method,suffix=""){
 try{await api("/"+state+"/"+id+suffix,{method});await load();}catch(e){alert(e.message);}
}
async function load(){
 try{
  const d=await api();admin=d.admin;
  render(d.videos,$("editGrid"),"public");
  $("pendingArea").hidden=!admin;
  if(admin){const p=await api("/pending");render(p.videos,$("pendingGrid"),"pending");}
  status("galleryStatus","");
 }catch(e){status("galleryStatus",e.message);}
}
function reset(){editing=null;$("editForm").reset();$("editFile").required=true;$("editFileLabel").hidden=false;$("editForm").hidden=true;status("editStatus","");}
$("editAddToggle").onclick=()=>{reset();$("editForm").hidden=false;};
$("editCancel").onclick=reset;
$("editForm").onsubmit=async e=>{
 e.preventDefault(); const submit=$("editForm").querySelector('[type=submit]');submit.disabled=true;
 try{
  if(editing){await api("/"+editing.state+"/"+editing.v.id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:$("editTitle").value,description:$("editDesc").value})});reset();status("galleryStatus","Video güncellendi.");}
  else {const f=new FormData();f.append("title",$("editTitle").value);f.append("description",$("editDesc").value);f.append("video",$("editFile").files[0]);const d=await api("",{method:"POST",body:f});reset();status("galleryStatus",d.pending?"Gönderildi; yönetici onayı bekleniyor.":"Video yayınlandı.");}
  const msg=$("galleryStatus").textContent;await load();status("galleryStatus",msg);
 }catch(err){status("editStatus",err.message);}finally{submit.disabled=false;}
};
document.getElementById("connect").addEventListener("click",()=>setTimeout(load,0));
document.getElementById("disconnect").addEventListener("click",()=>setTimeout(load,0));
load();
})();
