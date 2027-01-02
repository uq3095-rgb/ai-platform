import "dotenv/config";
import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { chat, featuredModels, generateWithReplicate, getReplicatePrediction, listModels, providerStatus, freeOnlyMode } from "./src/providers.js";
import { authenticate, register, login, logout, enforceQuota, recordUsage, usageSummary, createCheckout, billingWebhook, saveJob, getJob, updateJobByExternal, listUserApps, listUserJobs, getUserApp, listAgentRuns, migrate, dbReady, query } from "./src/platform.js";
import { buildApplication, runAgentTeam } from "./src/workflows.js";
import { integrationStatus } from "./src/integrations.js";
import { getDifyInfo, runDifyChat, runDifyWorkflow } from "./src/dify.js";
import { searchHubSpotRecords } from "./src/hubspot.js";
import { cloudflareModels, runCloudflareModel } from "./src/cloudflare-ai.js";
import { listOpenCatalog } from "./src/model-catalog.js";

const app = express();
const port = Number(process.env.PORT || 3000);
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy:false }));
const allowedOrigins = (process.env.APP_ORIGIN || "").split(",").map(x => x.trim()).filter(Boolean);
if (allowedOrigins.length) app.use(cors({ origin:allowedOrigins, credentials:true }));
const limiter=rateLimit({windowMs:Number(process.env.RATE_LIMIT_WINDOW_MS||60000),max:Number(process.env.RATE_LIMIT_MAX||60),standardHeaders:true,legacyHeaders:false});
app.use(limiter);

function verifyReplicateWebhook(req){
 const secret=process.env.REPLICATE_WEBHOOK_SIGNING_SECRET;
 if(!secret) return false;
 const id=req.headers["webhook-id"], timestamp=req.headers["webhook-timestamp"], signatures=req.headers["webhook-signature"];
 if(!id||!timestamp||!signatures||!/^\d+$/.test(timestamp)||Math.abs(Date.now()/1000-Number(timestamp))>300)return false;
 const key=Buffer.from(secret.replace(/^whsec_/,""),"base64");
 const signed=`${id}.${timestamp}.${req.body.toString("utf8")}`;
 const expected=createHmac("sha256",key).update(signed).digest("base64");
 return String(signatures).split(" ").some(item=>{const value=item.split(",")[1]||"";const a=Buffer.from(value);const b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);});
}
app.post("/api/webhooks/replicate",express.raw({type:"application/json",limit:"2mb"}),async(req,res,next)=>{
 try{
  if(!verifyReplicateWebhook(req))return res.status(401).json({error:"Invalid Replicate webhook signature"});
  const prediction=JSON.parse(req.body.toString("utf8"));
  if(!prediction.id||!["starting","processing","succeeded","failed","canceled"].includes(prediction.status))return res.status(400).json({error:"Invalid prediction payload"});
  await updateJobByExternal(prediction.id,{status:prediction.status,output:prediction.output,error:prediction.error,logs:prediction.logs});
  res.status(200).json({received:true});
 }catch(e){next(e);}
});
app.post("/api/webhooks/stripe",express.raw({type:"application/json",limit:"1mb"}),async(req,res,next)=>{
 try{const result=await billingWebhook(req.body,req.headers["stripe-signature"]);res.json(result);}catch(e){res.status(400).json({error:e.message});}
});
app.use(express.json({limit:`${Number(process.env.MAX_BODY_MB||2)}mb`}));
app.use(express.static("public"));

app.get("/api/health",async(_req,res)=>res.json({ok:true,service:"omnimind-ai-platform",databaseConfigured:await dbReady(),time:new Date().toISOString()}));
app.get("/api/providers",(_req,res)=>res.json({providers:providerStatus(),freeOnly:freeOnlyMode()}));
app.get("/api/integrations",authenticate,(_req,res)=>res.json({integrations:integrationStatus()}));
app.get("/api/hubspot/search/:objectType",authenticate,enforceQuota,async(req,res,next)=>{
 try{
  const result=await searchHubSpotRecords({objectType:req.params.objectType,query:req.query.q||"",limit:req.query.limit||15});
  await recordUsage(req.user.id,{kind:"hubspot_read",provider:"hubspot",model:req.params.objectType,units:1,metadata:{records:result.results.length}});
  res.json(result);
 }catch(e){next(e);}
});
app.get("/api/dify/info",authenticate,async(req,res,next)=>{
 try {
  const appType=String(req.query.app||"chat");
  const info=await getDifyInfo({app:appType});
  res.json({info});
 } catch(e) { next(e); }
});
app.post("/api/dify/chat",authenticate,enforceQuota,async(req,res,next)=>{
 try {
  const {query,conversationId="",inputs={}}=req.body||{};
  const result=await runDifyChat({query,conversationId,inputs,userId:req.user.id});
  await recordUsage(req.user.id,{kind:"dify_chat",provider:"dify",model:"chat-app",metadata:{conversationId:result.conversation_id,messageId:result.message_id}});
  res.json(result);
 } catch(e) { next(e); }
});
app.post("/api/dify/workflows/run",authenticate,enforceQuota,async(req,res,next)=>{
 try {
  const {inputs={}}=req.body||{};
  const result=await runDifyWorkflow({inputs,userId:req.user.id});
  await recordUsage(req.user.id,{kind:"dify_workflow",provider:"dify",model:"workflow-app",metadata:{workflowRunId:result.workflow_run_id,status:result.status}});
  res.status(200).json(result);
 } catch(e) { next(e); }
});
app.get("/api/model-catalog",async(req,res,next)=>{
 try { res.json(await listOpenCatalog(req.query)); } catch(e) { next(e); }
});
app.get("/api/cloud-ai/models",(_req,res)=>res.json({models:cloudflareModels()}));
app.post("/api/cloud-ai/run",authenticate,enforceQuota,async(req,res,next)=>{
 try{const {model,task,input}=req.body||{}; if(!["translation","embedding","image","transcription"].includes(task))return res.status(400).json({error:"Unsupported cloud task"});
 const result=await runCloudflareModel({model,task,input});
 await recordUsage(req.user.id,{kind:"cloud_"+task,provider:"cloudflare-free",model});
 res.json(result);
 }catch(e){next(e);}
});
app.get("/api/models",async(req,res)=>{try{res.json({models:await listModels({modality:req.query.modality}),featured:featuredModels.length});}catch(e){res.status(502).json({error:e.message});}});

app.post("/api/auth/register",async(req,res,next)=>{try{const result=await register(req.body||{});res.status(201).json(result);}catch(e){next(e);}});
app.post("/api/auth/login",async(req,res,next)=>{try{res.json(await login(req.body||{}));}catch(e){next(e);}});
app.get("/api/auth/me",authenticate,(req,res)=>res.json({user:req.user}));
app.post("/api/auth/logout",authenticate,logout);

app.post("/api/chat",authenticate,enforceQuota,async(req,res,next)=>{
 try{
  const {provider,model,messages,temperature,max_tokens}=req.body||{};
  if(!Array.isArray(messages)||messages.length===0||messages.length>80)return res.status(400).json({error:"messages must contain between 1 and 80 items"});
  const result=await chat({provider,model,messages,temperature,max_tokens});
  if(req.user)await recordUsage(req.user.id,{kind:"chat",provider:result.provider,model:result.model||model,metadata:{messageCount:messages.length}});
  res.json(result);
 }catch(e){next(e);}
});
app.post("/api/generate",authenticate,enforceQuota,async(req,res,next)=>{
 try{
  const {provider,model,input,modality="image"}=req.body||{};
  if(provider!=="replicate")return res.status(400).json({error:"Replicate is the active asynchronous media adapter"});
  if(!["image","audio","video"].includes(modality))return res.status(400).json({error:"modality must be image, audio, or video"});
  const base=process.env.APP_BASE_URL||"";
  const webhook=base.startsWith("https://")&&process.env.REPLICATE_WEBHOOK_SIGNING_SECRET?base.replace(/\/$/,"")+"/api/webhooks/replicate":undefined;
  const submitted=await generateWithReplicate({model,input,webhook});
  const job=await saveJob({userId:req.user.id,provider,model,modality,externalId:submitted.id,status:submitted.status,input});
  await recordUsage(req.user.id,{kind:`media_${modality}`,provider,model,metadata:{jobId:job.id}});
  res.status(202).json({id:job.id,externalId:submitted.id,status:submitted.status,modality,output:submitted.output||null});
 }catch(e){next(e);}
});
app.get("/api/generate/:id",authenticate,async(req,res,next)=>{
 try{
  const job=await getJob(req.params.id,req.user.id);if(!job)return res.status(404).json({error:"Job not found"});
  if(!["succeeded","failed","canceled"].includes(job.status)){
   const prediction=await getReplicatePrediction(job.external_id);
   await updateJobByExternal(prediction.id,{status:prediction.status,output:prediction.output,error:prediction.error,logs:prediction.logs});
   const updated=await getJob(req.params.id,req.user.id);return res.json({...updated,external_id:undefined});
  }
  res.json({...job,external_id:undefined});
 }catch(e){next(e);}
});
app.get("/api/generate",authenticate,async(req,res,next)=>{try{res.json({jobs:await listUserJobs(req.user.id)});}catch(e){next(e);}});

app.post("/api/apps/generate",authenticate,enforceQuota,async(req,res,next)=>{
 try{const result=await buildApplication({user:req.user,provider:req.body?.provider,model:req.body?.model,prompt:req.body?.prompt});await recordUsage(req.user.id,{kind:"app_generation",provider:result.provider,model:result.model});res.status(201).json(result);}catch(e){next(e);}
});
app.get("/api/apps",authenticate,async(req,res,next)=>{try{res.json({apps:await listUserApps(req.user.id)});}catch(e){next(e);}});
app.get("/api/apps/:id",authenticate,async(req,res,next)=>{try{const project=await getUserApp(req.params.id,req.user.id);if(!project)return res.status(404).json({error:"Project not found"});res.json({project});}catch(e){next(e);}});
app.post("/api/agents/run",authenticate,enforceQuota,async(req,res,next)=>{
 try{const result=await runAgentTeam({user:req.user,provider:req.body?.provider,model:req.body?.model,goal:req.body?.goal});await recordUsage(req.user.id,{kind:"agent_team",provider:req.body?.provider||"openrouter",model:req.body?.model,units:5});res.status(201).json(result);}catch(e){next(e);}
});
app.get("/api/agents",authenticate,async(req,res,next)=>{try{res.json({runs:await listAgentRuns(req.user.id)});}catch(e){next(e);}});
app.get("/api/usage",authenticate,async(req,res,next)=>{try{res.json(await usageSummary(req.user.id));}catch(e){next(e);}});
app.post("/api/billing/checkout",authenticate,async(req,res,next)=>{
 if(freeOnlyMode())return res.status(403).json({error:"Paid checkout is disabled in this deployment"});
 try{const {priceId,successUrl,cancelUrl}=req.body||{};const user={...req.user,stripe_customer_id:(await query("SELECT stripe_customer_id FROM users WHERE id=$1",[req.user.id])).rows[0]?.stripe_customer_id};res.json(await createCheckout(user,priceId,successUrl||process.env.BILLING_SUCCESS_URL||"",cancelUrl||process.env.BILLING_CANCEL_URL||""));}catch(e){next(e);}
});
app.post("/api/admin/migrate",async(req,res,next)=>{
 const secret=process.env.MIGRATION_TOKEN;
 if(!secret||req.headers["x-migration-token"]!==secret)return res.status(404).json({error:"Not found"});
 try{await migrate();res.json({ok:true});}catch(e){next(e);}
});

app.use((err,_req,res,_next)=>{
 const status=Number(err.status)||500;
 res.status(status).json({error:status>=500&&process.env.NODE_ENV==="production"?"Internal server error":err.message||"Request failed"});
});
if(process.env.AUTO_MIGRATE==="1"){
 try{await migrate();console.log("Database migrations applied");}
 catch(error){console.error("Database migration failed:",error.message);process.exit(1);}
}
app.listen(port,()=>console.log(`Omnimind AI Platform listening on :${port}`));
