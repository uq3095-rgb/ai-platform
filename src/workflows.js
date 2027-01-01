import { chat, freeOnlyMode } from "./providers.js";
import { saveAgentRun, saveApp } from "./platform.js";

const parseJson = text => { const cleaned=String(text||"").replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,""); const start=cleaned.indexOf("{"); const end=cleaned.lastIndexOf("}"); if(start<0||end<start)throw new Error("The model did not return valid JSON"); return JSON.parse(cleaned.slice(start,end+1)); };
export async function buildApplication({user,provider=freeOnlyMode()?"openrouter-free":"openrouter",model,prompt}){
 if(typeof prompt!=="string"||prompt.trim().length<20||prompt.length>12000)throw Object.assign(new Error("Describe the app in at least 20 characters (maximum 12,000)"),{status:400});
 const system=`You are a senior product architect and full-stack engineer. Return ONLY valid JSON with keys name, summary, stack (array), routes (array of {path,purpose}), entities (array of {name,fields}), features (array), files (object mapping relative file paths to complete source strings), setup (array), risks (array). Generate a runnable, secure, minimal Vite + React + TypeScript starter. Include package.json, index.html, src/main.tsx, src/App.tsx, src/styles.css, README.md. Do not include secrets. Keep file content concise but functional. Never claim it is deployed or tested.`;
 const response=await chat({provider,model,messages:[{role:"system",content:system},{role:"user",content:prompt}],temperature:0.2,max_tokens:12000});
 const spec=parseJson(response.text); if(!spec.files||typeof spec.files!=="object"||!spec.files["package.json"]||!spec.files["src/App.tsx"])throw new Error("Generated project is missing required starter files");
 const project=await saveApp(user.id,{name:String(spec.name||"Generated application").slice(0,120),prompt,spec,files:spec.files});
 return {project,spec,files:spec.files,provider:response.provider,model:response.model};
}
const roles=[
 {id:"planner",title:"المخطط",instruction:"حلّل الهدف إلى خطة تنفيذ ومخرجات قابلة للتحقق."},
 {id:"researcher",title:"الباحث",instruction:"حدّد المعلومات والافتراضات والمخاطر التقنية التي يجب التحقق منها."},
 {id:"architect",title:"المهندس",instruction:"اقترح بنية تقنية وتدفق بيانات وواجهات واضحة."},
 {id:"critic",title:"المراجع",instruction:"راجع الخطة والبنية، واكشف الثغرات والتعارضات الأمنية."},
 {id:"integrator",title:"المنسّق",instruction:"ادمج المخرجات في خطة نهائية مرتبة حسب الأولوية."}
];
export async function runAgentTeam({user,provider=freeOnlyMode()?"openrouter-free":"openrouter",model,goal}){
 if(typeof goal!=="string"||goal.trim().length<10||goal.length>10000)throw Object.assign(new Error("Goal must contain 10–10,000 characters"),{status:400});
 const steps=[]; let context="";
 for(const role of roles){
  const result=await chat({provider,model,messages:[{role:"system",content:`You are the ${role.title} specialist in a cooperative multi-agent team. ${role.instruction} Be concrete and concise. Return structured Markdown.`},{role:"user",content:`Shared goal: ${goal}\nPrevious team findings:\n${context||"None yet"}\nProduce your specialist contribution.`}],temperature:0.25,max_tokens:1800});
  const step={agent:role.id,title:role.title,output:result.text}; steps.push(step); context+=`\n\n## ${role.title}\n${result.text}`;
 }
 const result={goal,plan:steps.at(-1).output,steps}; const run=await saveAgentRun(user.id,goal,steps,result); return {run,...result};
}
