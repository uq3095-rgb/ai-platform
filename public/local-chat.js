const el=id=>document.getElementById(id);
const panel=el("localChatPanel");
const select=el("localModel");
const status=el("localStatus");
const progress=el("localProgress");
const load=el("localLoad");
const stop=el("localStop");
const send=el("localSend");
const clear=el("localClear");
const prompt=el("localPrompt");
const log=el("localLog");
let worker=null,ready=false,busy=false,loadedKey=null,history=[],timer=null;
function controls(){
 load.disabled=busy;
 stop.disabled=!worker;
 send.disabled=busy||!ready;
 select.disabled=busy;
 clear.disabled=busy;
 load.textContent=ready?"النموذج جاهز":"تحميل النموذج وتشغيله";
}
function setStatus(text){status.textContent=text;}
function stopWorker(message="تم إيقاف النموذج المحلي."){
 clearTimeout(timer);timer=null;worker?.terminate();worker=null;
 ready=false;busy=false;loadedKey=null;progress.classList.add("hidden");
 controls();setStatus(message);
}
function add(role,text){
 const item=document.createElement("article");item.className="message "+role;
 const name=document.createElement("small");name.textContent=role==="user"?"أنت":"النموذج المحلي";
 const body=document.createElement("p");body.textContent=text;
 item.append(name,body);log.append(item);item.scrollIntoView({block:"nearest"});
}
function timeout(){
 clearTimeout(timer);timer=setTimeout(()=>stopWorker("انتهت مهلة التشغيل. قد يكون الجهاز أو الاتصال بطيئاً؛ جرّب النموذج الأصغر أو حاول مجدداً."),300000);
}
function fail(message){
 if(history.at(-1)?.role==="user")history.pop();
 stopWorker("لم يكتمل التشغيل المحلي: "+message);
}
function createWorker(){
 if(!window.Worker||!window.WebAssembly)throw new Error("هذا المتصفح لا يدعم محركات النماذج المحلية.");
 const w=new Worker(new URL("./local-worker.js",import.meta.url),{type:"module"});
 w.onmessage=event=>{
  if(w!==worker)return;
  const data=event.data||{};
  if(data.type==="progress"){
   timeout();
   const label=data.file||"ملفات المحرك";
   setStatus("جارٍ تحميل "+label+"…");
   if(Number.isFinite(data.progress)){progress.value=Math.min(100,Math.max(0,data.progress));progress.classList.remove("hidden");}
  }else if(data.type==="ready"){
   clearTimeout(timer);ready=true;busy=false;progress.classList.add("hidden");
   setStatus("جاهز للمحادثة: "+data.model);controls();prompt.focus();
  }else if(data.type==="reply"){
   clearTimeout(timer);busy=false;history.push({role:"assistant",content:data.text});add("assistant",data.text);
   setStatus("تم توليد الرد على جهازك.");controls();prompt.focus();
  }else if(data.type==="error")fail(data.message);
 };
 w.onerror=()=>{if(w===worker)fail("تعذر تحميل محرك WebAssembly. تحقق من توافق المتصفح والاتصال.");};
 return w;
}
load.addEventListener("click",()=>{
 if(busy||ready&&loadedKey===select.value)return;
 if(worker)stopWorker();
 try{
  worker=createWorker();loadedKey=select.value;busy=true;ready=false;progress.value=0;
  setStatus("جارٍ بدء التحميل لأول مرة؛ قد يستغرق عدة دقائق.");
  controls();timeout();worker.postMessage({type:"load",model:loadedKey});
 }catch(error){fail(error.message);}
});
stop.addEventListener("click",()=>{if(history.at(-1)?.role==="user")history.pop();stopWorker();});
select.addEventListener("change",()=>{if(worker)stopWorker("اضغط تحميل لتشغيل النموذج المحدد.");clear.click();});
clear.addEventListener("click",()=>{history=[];log.replaceChildren();setStatus(ready?"جاهز لمحادثة جديدة":"اختر نموذجاً ثم حمّله.");});
el("localForm").addEventListener("submit",event=>{
 event.preventDefault();
 const content=prompt.value.trim();if(!content||!ready||busy||!worker)return;
 history.push({role:"user",content});add("user",content);prompt.value="";
 busy=true;controls();setStatus("النموذج يولّد الرد على الجهاز…");timeout();
 worker.postMessage({type:"generate",messages:history.slice(-8)});
});
controls();
if(!window.Worker||!window.WebAssembly){load.disabled=true;setStatus("هذا المتصفح لا يدعم تشغيل WebAssembly محلياً.");}
