const $ = id => document.getElementById(id);
const state = {mode:"chat",models:[],messages:[],providers:{},token:sessionStorage.getItem("omnimind_token")||"",user:null};
const labels={chat:"كل النماذج. مساحة واحدة.",image:"حوّل وصفك إلى صورة.",video:"أنشئ مشهداً متحركاً.",audio:"ولّد الصوت أو عالجه.",app:"حوّل فكرتك إلى تطبيق.",agents:"فريق وكلاء يعمل معاً."};
const providerNames={openrouter:"OpenRouter","openrouter-free":"OpenRouter · مجاني","cloudflare-free":"Cloudflare Workers AI · حصة مجانية","vercel-free":"Vercel · Nemotron مجاني",openai:"OpenAI",anthropic:"Anthropic",google:"Google Gemini",compatible:"OpenAI Compatible",replicate:"Replicate",fal:"fal.ai",huggingface:"Hugging Face"};
const authHeaders=()=>state.token?{Authorization:"Bearer "+state.token}:{};
async function api(url,options={}){const headers={...(options.headers||{}),...authHeaders()};const response=await fetch(url,{...options,headers});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"تعذّر إكمال الطلب");return data;}
function notice(message,error=false){$("notice").textContent=message;$("notice").classList.toggle("error",error);}
function addMessage(role,content){const item=document.createElement("article");item.className="message "+role;const tag=document.createElement("small");tag.textContent=role==="user"?"أنت":"OMNIMIND";const body=document.createElement("p");body.textContent=content;item.append(tag,body);$("chatLog").append(item);item.scrollIntoView({block:"nearest"});}
function downloadBundle(name,files){const blob=new Blob([JSON.stringify({name,files},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=(String(name||"omnimind-app").replace(/[^a-z0-9-_]+/gi,"-")||"omnimind-app")+".json";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);}
function setBusy(busy){$("sendButton").disabled=busy;$("sendButton").querySelector("span").textContent=busy?"جارٍ التنفيذ…":"إرسال الطلب";}
function renderProviders(){const root=$("providerList");root.replaceChildren();for(const [key,ready] of Object.entries(state.providers)){const row=document.createElement("div");row.className="provider-row";const dot=document.createElement("i");dot.className=ready?"ready":"";const name=document.createElement("span");name.textContent=providerNames[key]||key;const status=document.createElement("small");status.textContent=ready?"متصل":"غير مربوط";row.append(dot,name,status);root.append(row);}}
function renderModels(){const select=$("modelSelect");const prior=select.value;select.replaceChildren();const provider=$("providerSelect").value;$("vercelPrivacyNotice").classList.toggle("hidden",provider!=="vercel-free");const models=state.models.filter(m=>m.provider===provider);if(!models.length){const o=document.createElement("option");o.value="";o.textContent="لا توجد نماذج مكتشفة لهذا المزود";select.append(o);$("customModelWrap").classList.remove("hidden");}else{$("customModelWrap").classList.add("hidden");$("customModel").value="";for(const m of models){const o=document.createElement("option");o.value=m.id;o.textContent=m.name+" · "+m.id;select.append(o);}if(models.some(m=>m.id===prior))select.value=prior;}$("modelCount").textContent=state.models.length.toLocaleString("en")+" نموذج/سجل في الكتالوج";}
async function refresh(){try{const [p,m]=await Promise.all([fetch("/api/providers"),fetch("/api/models")]);if(!p.ok||!m.ok)throw new Error("تعذّر جلب بيانات المنصة");const providerData=await p.json();state.providers=providerData.providers;
if(providerData.freeOnly){
 if(!providerData.providers?.["openrouter-free"]&&!providerData.providers?.["cloudflare-free"]&&!providerData.providers?.["vercel-free"]){$("localChatPanel").open=true;notice("مفتاح الخدمة السحابية غير مهيّأ. استخدم المحادثة المحلية المجانية دون مفتاح.");}
 $("providerSelect").value=providerData.providers?.["cloudflare-free"]?"cloudflare-free":providerData.providers?.["vercel-free"]?"vercel-free":"openrouter-free";
 for(const option of $("providerSelect").options)option.disabled=!["openrouter-free","cloudflare-free","vercel-free"].includes(option.value)||!providerData.providers?.[option.value];
 for(const button of document.querySelectorAll(".nav-item"))if(["image","audio","video"].includes(button.dataset.mode)){button.disabled=true;button.title="استدلال الوسائط المدفوع غير مفعّل في النسخة المجانية";}
 $("upgradeButton").disabled=true;$("stripePrice").disabled=true;
}
state.models=(await m.json()).models||[];refreshCloudModels();renderProviders();renderModels();const active=Object.values(state.providers).filter(Boolean).length;$("connectionState").textContent=active?active+" مزود متصل":"لا توجد مفاتيح مزودين";notice(active?"تم تحديث حالة المزودين وكتالوج النماذج.":"لا يوجد مفتاح مزوّد سحابي. المحادثة المحلية متاحة دون مفتاح.");}catch(e){$("connectionState").textContent="تعذّر الاتصال بالخادم";notice(e.message,true);}}
const catalog = {query:null,cursor:null,busy:false,seen:new Set()};
function syncCatalogFilters(){
 const isHub=$("catalogSource").value==="huggingface";
 $("catalogTask").disabled=!isHub;
 $("catalogLicense").disabled=!isHub;
}
function addCatalogRecord(model){
 if(catalog.seen.has(model.source+":"+model.id))return;
 catalog.seen.add(model.source+":"+model.id);
 const row=document.createElement("div");row.className="provider-row";
 const link=document.createElement("a");link.textContent=model.name||model.id;link.target="_blank";link.rel="noopener noreferrer";
 const origin=model.source==="huggingface"?"https://huggingface.co/":"https://openrouter.ai/";
 link.href=origin+model.id.split("/").map(encodeURIComponent).join("/");
 const metadata=document.createElement("small");metadata.textContent=(model.license?model.license+" · ":"")+(model.task||"")+" · "+(model.access==="free-inference"?"استدلال مجاني":"كتالوج فقط");
 row.append(link,metadata);
 if(model.access==="free-inference"&&model.source==="openrouter"){
  const choose=document.createElement("button");choose.type="button";choose.textContent="اختيار";
  choose.addEventListener("click",()=>{
   const id=model.id,provider="openrouter-free";
   if(!state.models.some(m=>m.id===id&&m.provider===provider))state.models.push({id,name:model.name,provider,modalities:["text"]});
   $("providerSelect").value=provider;renderModels();$("modelSelect").value=id;
   setMode("chat");notice("تم اختيار نموذج مجاني. يلزم مفتاح OpenRouter صالح للتشغيل.");
  });row.append(choose);
 }
 $("catalogResults").append(row);
}
async function loadCatalog(append=false){
 if(catalog.busy||append&&!catalog.cursor)return;
 if(!append){
  catalog.query={source:$("catalogSource").value,search:$("catalogSearch").value.trim(),task:$("catalogTask").value,license:$("catalogLicense").value};
  catalog.cursor=null;catalog.seen.clear();$("catalogResults").replaceChildren();
 }
 catalog.busy=true;$("catalogFind").disabled=true;$("catalogMore").disabled=true;
 $("catalogStatus").textContent="جارٍ استكشاف الكتالوج…";
 try{
  const params=new URLSearchParams(catalog.query);
  if(append)params.set("cursor",catalog.cursor);
  const result=await api("/api/model-catalog?"+params.toString());
  for(const model of result.models||[])addCatalogRecord(model);
  catalog.cursor=result.next_cursor||null;
  $("catalogMore").classList.toggle("hidden",!catalog.cursor);
  $("catalogStatus").textContent=catalog.seen.size?catalog.seen.size+" نموذج معروض":"لم توجد نتائج مطابقة في هذه الصفحة.";
 }catch(e){$("catalogStatus").textContent=e.message;$("catalogMore").classList.toggle("hidden",!catalog.cursor);}
 finally{catalog.busy=false;$("catalogFind").disabled=false;$("catalogMore").disabled=false;}
}
$("catalogSource").addEventListener("change",syncCatalogFilters);
$("catalogForm").addEventListener("submit",e=>{e.preventDefault();loadCatalog();});
$("catalogMore").addEventListener("click",()=>loadCatalog(true));
syncCatalogFilters();
function setMode(mode){state.mode=mode;document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));$("pageTitle").textContent=labels[mode];$("intro").classList.toggle("hidden",state.messages.length>0);$("mediaPanel").classList.toggle("hidden",!["image","video","audio"].includes(mode));$("prompt").placeholder=mode==="chat"?"اكتب سؤالك أو ابدأ حواراً…":mode==="app"?"صف التطبيق الذي تريد بناءه بالتفصيل…":mode==="agents"?"حدّد الهدف الذي تريد من فريق الوكلاء تنفيذه…":"اكتب وصف المخرجات التي تريد توليدها…";}
function setAccount(data){state.token=data.token;state.user=data.user;sessionStorage.setItem("omnimind_token",state.token);$("accountStatus").textContent="مسجل الدخول: "+state.user.email+" · الخطة: "+state.user.plan;$("loginButton").classList.add("hidden");$("registerButton").classList.add("hidden");$("authNameWrap").classList.add("hidden");$("logoutButton").classList.remove("hidden");loadUsage();}
async function loadUsage(){if(!state.token)return;try{const u=await api("/api/usage");$("usageStatus").textContent="الاستهلاك الشهري: "+u.used+" / "+u.limit+" وحدة · "+u.plan;}catch{}}
async function authenticate(register=false){try{const body={email:$("authEmail").value,password:$("authPassword").value};if(register)body.name=$("authName").value;const data=await api(register?"/api/auth/register":"/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});setAccount(data);notice(register?"تم إنشاء الحساب وتسجيل الدخول.":"تم تسجيل الدخول.");}catch(e){notice(e.message,true);}}
async function pollJob(id){for(let i=0;i<25;i++){await new Promise(resolve=>setTimeout(resolve,3000));const job=await api("/api/generate/"+encodeURIComponent(id));if(["succeeded","failed","canceled"].includes(job.status)){addMessage("assistant",job.status==="succeeded"?"اكتمل التوليد. النتيجة: "+JSON.stringify(job.output):"انتهت المهمة بالحالة "+job.status+(job.error?": "+job.error:""));notice("انتهت مهمة الوسائط: "+job.status);return;}}notice("ما زالت المهمة قيد التنفيذ. يمكنك متابعة سجل المهام من /api/generate.");}
async function submit(event){event.preventDefault();const prompt=$("prompt").value.trim();if(!prompt)return;const provider=$("providerSelect").value;
if(["chat","app","agents"].includes(state.mode)&&!state.providers[provider]){
 $("localChatPanel").open=true;notice("المزوّد السحابي غير مهيّأ. شغّل النموذج المحلي للمحادثة إلى أن يتم تفعيل مزوّد الحوسبة السحابية.",true);return;
}
const model=$("customModel").value.trim()||$("modelSelect").value;addMessage("user",prompt);$("prompt").value="";setBusy(true);notice("يتم تنفيذ الطلب…");
try{
 if(state.mode==="chat"){state.messages.push({role:"user",content:prompt});const data=await api("/api/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({provider,model,messages:state.messages,temperature:0.7,max_tokens:3000})});addMessage("assistant",data.text||"أعاد المزود استجابة فارغة.");state.messages.push({role:"assistant",content:data.text||""});notice("اكتمل الطلب عبر "+(providerNames[provider]||provider)+".");}
 else if(state.mode==="app"){const data=await api("/api/apps/generate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({provider,model,prompt})});addMessage("assistant","تم إنشاء مشروع "+data.project.name+" وحفظه. الملفات: "+Object.keys(data.files).join("، ")+"\nمعرّف المشروع: "+data.project.id+"\nالمخطط: "+data.spec.summary);downloadBundle(data.project.name,data.files);notice("تم إنشاء هيكل التطبيق وحفظ ملفات المصدر. لم يتم نشره أو اختباره بعد.");}
 else if(state.mode==="agents"){const data=await api("/api/agents/run",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({provider,model,goal:prompt})});addMessage("assistant","اكتمل تنسيق فريق الوكلاء.\n"+data.steps.map(s=>"\n## "+s.title+"\n"+s.output).join("\n"));notice("اكتمل تشغيل "+data.steps.length+" وكلاء وحُفظ التقرير.");}
 else {const modality=state.mode;const replicateModel=$("replicateModel").value.trim();if(!replicateModel)throw new Error("أدخل معرّف نموذج Replicate أولاً.");const data=await api("/api/generate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({provider:"replicate",model:replicateModel,modality,input:{prompt}})});addMessage("assistant","تم إنشاء مهمة "+modality+". رقم المهمة: "+data.id+" · الحالة: "+data.status);notice("بدأت المهمة. جارٍ متابعة النتيجة…");await pollJob(data.id);}
}catch(e){if(e.message==="Authentication required"||e.message==="Session expired"){state.token="";state.user=null;sessionStorage.removeItem("omnimind_token");$("prompt").value=prompt;$("accountStatus").textContent="انتهت الجلسة أو يلزم تسجيل الدخول.";notice("انتهت جلسة الدخول. سجّل الدخول مجدداً أو أنشئ حساباً؛ احتفظنا بنص طلبك.",true);$("accountPanel").scrollIntoView({behavior:"smooth",block:"center"});$("authEmail").focus({preventScroll:true});}else{addMessage("assistant","تعذّر إكمال الطلب: "+e.message);notice(e.message,true);}}finally{setBusy(false);$("intro").classList.add("hidden");}}
$("promptForm").addEventListener("submit",submit);
$("providerSelect").addEventListener("change",renderModels);
$("refreshModels").addEventListener("click",refresh);
$("newChat").addEventListener("click",()=>{state.messages=[];$("chatLog").replaceChildren();$("intro").classList.remove("hidden");notice("بدأت مساحة عمل جديدة.");});
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
$("loginButton").addEventListener("click",()=>authenticate(false));
$("registerButton").addEventListener("click",()=>{if($("authNameWrap").classList.contains("hidden")){$("authNameWrap").classList.remove("hidden");$("authName").focus();notice("أدخل الاسم ثم اضغط إنشاء حساب مرة أخرى.");}else authenticate(true);});
$("authNameWrap").classList.add("hidden");

$("logoutButton").addEventListener("click",async()=>{try{await api("/api/auth/logout",{method:"POST"});}catch{}state.token="";state.user=null;sessionStorage.removeItem("omnimind_token");$("accountStatus").textContent="تم تسجيل الخروج.";$("logoutButton").classList.add("hidden");$("loginButton").classList.remove("hidden");$("registerButton").classList.remove("hidden");$("usageStatus").textContent="";});
$("upgradeButton").addEventListener("click",async()=>{try{const data=await api("/api/billing/checkout",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({priceId:$("stripePrice").value})});location.href=data.url;}catch(e){notice(e.message,true);}});
if(state.token){api("/api/auth/me").then(data=>{state.user=data.user;$("accountStatus").textContent="مسجل الدخول: "+state.user.email+" · الخطة: "+state.user.plan;$("loginButton").classList.add("hidden");$("registerButton").classList.add("hidden");$("logoutButton").classList.remove("hidden");loadUsage();}).catch(()=>{state.token="";sessionStorage.removeItem("omnimind_token");});}
const cloudTaskState={models:[],busy:false};
const cloudTaskNames={translation:"ترجمة",embedding:"تضمين",image:"صورة",transcription:"تفريغ صوتي"};
function renderCloudModels(){
 const task=$("cloudTask").value,models=cloudTaskState.models.filter(m=>m.task===task);
 $("cloudModel").replaceChildren();
 for(const model of models){const o=document.createElement("option");o.value=model.id;o.textContent=model.name+(model.available?" · متاح":" · غير مفعّل");o.disabled=!model.available;$("cloudModel").append(o);}
 const active=models.find(m=>m.available);if(active)$("cloudModel").value=active.id;
 $("cloudLanguages").classList.toggle("hidden",task!=="translation");
 $("cloudTextWrap").classList.toggle("hidden",task==="transcription");
 $("cloudAudioWrap").classList.toggle("hidden",task!=="transcription");
 $("cloudRun").disabled=cloudTaskState.busy||!active;
 $("cloudStatus").textContent=active?"النموذج متاح. سجّل الدخول قبل إرسال المهمة.":"لم يتم تفعيل واختبار هذا النموذج السحابي بعد.";
}
async function refreshCloudModels(){try{const r=await api("/api/cloud-ai/models");cloudTaskState.models=r.models||[];renderCloudModels();}catch{$("cloudStatus").textContent="تعذّر جلب حالة النماذج السحابية.";}}
$("cloudTask").addEventListener("change",renderCloudModels);
$("cloudForm").addEventListener("submit",async event=>{
 event.preventDefault();
 if(cloudTaskState.busy)return;
 if(!state.token){$("cloudStatus").textContent="سجّل الدخول أولاً لتشغيل المهمة السحابية.";return;}
 const task=$("cloudTask").value,model=$("cloudModel").value;
 if(!cloudTaskState.models.some(m=>m.id===model&&m.task===task&&m.available))return;
 const text=$("cloudText").value.trim(),input=task==="image"?{prompt:text}:{text};
 cloudTaskState.busy=true;$("cloudRun").disabled=true;$("cloudTask").disabled=true;$("cloudModel").disabled=true;$("cloudStatus").textContent="جارٍ التنفيذ على الخادم…";
 try{
  if(task==="translation"){input.source_lang=$("cloudSource").value;input.target_lang=$("cloudTarget").value;}
  if(task==="transcription"){
   const file=$("cloudAudio").files?.[0];if(!file||file.size>1100000)throw new Error("اختر ملفاً صوتياً لا يتجاوز 1.1 MB.");
   input.audio=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file);});delete input.text;
  }
  const result=await api("/api/cloud-ai/run",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({model,task,input})});
  const container=$("cloudResult");container.replaceChildren();
  if(result.image&&result.mimeType==="image/jpeg"){
   const img=document.createElement("img");img.alt="الصورة المولّدة";img.style.maxWidth="100%";img.src="data:image/jpeg;base64,"+result.image;container.append(img);
  }else if(result.vector){
   const p=document.createElement("p");p.textContent="عدد أبعاد التضمين: "+result.dimensions;container.append(p);
   const b=document.createElement("button");b.type="button";b.textContent="تنزيل التضمين JSON";b.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(result)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="embedding.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};container.append(b);
  }else{const p=document.createElement("p");p.textContent=result.text||"لم يعد النموذج نصاً.";container.append(p);}
  $("cloudStatus").textContent="اكتملت مهمة "+cloudTaskNames[task]+".";
 }catch(e){$("cloudStatus").textContent="تعذّر التنفيذ: "+e.message;}finally{cloudTaskState.busy=false;$("cloudTask").disabled=false;$("cloudModel").disabled=false;$("cloudRun").disabled=!cloudTaskState.models.some(m=>m.id===$("cloudModel").value&&m.available);}
});
refresh();
