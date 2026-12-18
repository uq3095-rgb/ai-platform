const $ = (id) => document.getElementById(id);
const state = { mode:"chat", models:[], messages:[], providers:{} };
const labels = { chat:"كل النماذج. مساحة واحدة.", image:"حوّل وصفك إلى صورة.", video:"أنشئ مشهداً متحركاً.", audio:"ولّد الصوت أو عالجه.", app:"حوّل فكرتك إلى تطبيق." };
const providerNames = {openrouter:"OpenRouter",openai:"OpenAI",anthropic:"Anthropic",google:"Google Gemini",compatible:"OpenAI Compatible",replicate:"Replicate",fal:"fal.ai",huggingface:"Hugging Face"};

function notice(message, error=false){ $("notice").textContent=message; $("notice").classList.toggle("error",error); }
function addMessage(role, content){ const item=document.createElement("article"); item.className="message "+role; const tag=document.createElement("small"); tag.textContent=role==="user"?"أنت":"OMNIMIND"; const body=document.createElement("p"); body.textContent=content; item.append(tag,body); $("chatLog").append(item); item.scrollIntoView({block:"nearest"}); }
function setBusy(busy){ $("sendButton").disabled=busy; $("sendButton").querySelector("span").textContent=busy?"جارٍ التنفيذ…":"إرسال الطلب"; }
function renderProviders(){ const root=$("providerList"); root.replaceChildren(); for(const [key,ready] of Object.entries(state.providers)){ const row=document.createElement("div"); row.className="provider-row"; const dot=document.createElement("i"); dot.className=ready?"ready":""; const name=document.createElement("span"); name.textContent=providerNames[key]||key; const status=document.createElement("small"); status.textContent=ready?"متصل":"غير مربوط"; row.append(dot,name,status); root.append(row); } }
function renderModels(){ const select=$("modelSelect"); select.replaceChildren(); const provider=$("providerSelect").value; const models=state.models.filter(m=>m.provider===provider); if(!models.length){ const o=document.createElement("option"); o.value="";o.textContent="لا توجد نماذج مكتشفة لهذا المزود";select.append(o); $("customModelWrap").classList.remove("hidden"); } else { $("customModelWrap").classList.add("hidden"); for(const m of models){const o=document.createElement("option");o.value=m.id;o.textContent=m.name+" · "+m.id;select.append(o);} } $("modelCount").textContent=state.models.length.toLocaleString("en")+" نموذج/سجل في الكتالوج"; }
async function refresh(){ try{ const [p,m]=await Promise.all([fetch("/api/providers"),fetch("/api/models")]); if(!p.ok||!m.ok)throw new Error("تعذّر جلب بيانات المنصة"); state.providers=(await p.json()).providers; state.models=(await m.json()).models||[]; renderProviders();renderModels(); const active=Object.values(state.providers).filter(Boolean).length; $("connectionState").textContent=active?active+" مزود متصل":"لا توجد مفاتيح مزودين"; notice("تم تحديث حالة المزودين وكتالوج النماذج."); }catch(e){$("connectionState").textContent="تعذّر الاتصال بالخادم";notice(e.message,true);} }
function setMode(mode){ state.mode=mode; document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode)); $("pageTitle").textContent=labels[mode]; $("intro").classList.toggle("hidden",state.messages.length>0); $("mediaPanel").classList.toggle("hidden",mode==="chat"); $("providerSelect").value=mode==="chat"||mode==="app"?"openrouter":"openrouter"; $("prompt").placeholder=mode==="chat"?"اكتب سؤالك أو ابدأ حواراً…":mode==="app"?"صف التطبيق الذي تريد بناءه بالتفصيل…":"اكتب وصف المخرجات التي تريد توليدها…"; }
async function submit(event){ event.preventDefault(); const prompt=$("prompt").value.trim(); if(!prompt)return; const provider=$("providerSelect").value; const model=$("customModel").value.trim()||$("modelSelect").value; addMessage("user",prompt); state.messages.push({role:"user",content:prompt}); $("prompt").value="";setBusy(true);notice("يتم إرسال الطلب إلى المزود…");
 try{
  if(state.mode==="chat"||state.mode==="app"){
   const r=await fetch("/api/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({provider,model,messages:state.messages,temperature:0.7,max_tokens:3000})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||"فشل الطلب");addMessage("assistant",data.text||"أعاد المزود استجابة فارغة.");state.messages.push({role:"assistant",content:data.text||""});notice("اكتمل الطلب عبر "+(providerNames[provider]||provider)+".");
  }else{
   const replicateModel=$("replicateModel").value.trim();if(!replicateModel)throw new Error("أدخل معرّف نموذج Replicate أولاً.");
   const r=await fetch("/api/generate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({provider:"replicate",model:replicateModel,input:{prompt}})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||"فشل إنشاء المهمة");addMessage("assistant","تم إرسال مهمة التوليد. المعرّف: "+data.id+" · الحالة: "+data.status);notice("قُبلت المهمة لدى Replicate. تتطلب متابعة الحالة استعلاماً لاحقاً.");
  }
 }catch(e){addMessage("assistant","تعذّر إكمال الطلب: "+e.message);notice(e.message,true);}finally{setBusy(false);$("intro").classList.add("hidden");}}
$("promptForm").addEventListener("submit",submit);
$("providerSelect").addEventListener("change",renderModels);
$("refreshModels").addEventListener("click",refresh);
$("newChat").addEventListener("click",()=>{state.messages=[];$("chatLog").replaceChildren();$("intro").classList.remove("hidden");notice("بدأت محادثة جديدة.");});
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
refresh();