import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import pg from "pg";
import Stripe from "stripe";
import { persistMediaOutput, resolveMediaOutput } from "./storage.js";
import { track } from "./telemetry.js";
import { databasePoolConfig } from "./database-config.js";

const scrypt = promisify(scryptCb);
const poolConfig = databasePoolConfig();
const pool = poolConfig ? new pg.Pool(poolConfig) : null;
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const schema = `
CREATE TABLE IF NOT EXISTS users (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user', plan TEXT NOT NULL DEFAULT 'free',
 stripe_customer_id TEXT UNIQUE, stripe_subscription_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS usage_events (
 id BIGSERIAL PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, provider TEXT, model TEXT, units INTEGER NOT NULL DEFAULT 1,
 estimated_cost NUMERIC(12,6) NOT NULL DEFAULT 0, metadata JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS usage_events_user_created_idx ON usage_events(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS generation_jobs (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES users(id) ON DELETE SET NULL,
 provider TEXT NOT NULL, model TEXT NOT NULL, modality TEXT NOT NULL, external_id TEXT UNIQUE,
 status TEXT NOT NULL DEFAULT 'starting', input JSONB NOT NULL DEFAULT '{}', output JSONB,
 error TEXT, logs TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS generation_jobs_user_created_idx ON generation_jobs(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS app_projects (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL, prompt TEXT NOT NULL, spec JSONB NOT NULL DEFAULT '{}', files JSONB NOT NULL DEFAULT '{}',
 status TEXT NOT NULL DEFAULT 'generated', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS agent_runs (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES users(id) ON DELETE SET NULL,
 goal TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'running', steps JSONB NOT NULL DEFAULT '[]',
 result JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS billing_events (
 id TEXT PRIMARY KEY, event_type TEXT NOT NULL, processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;
export async function dbReady(){ return Boolean(pool); }
export async function migrate(){
 if(!pool) throw new Error("DATABASE_URL is not configured");
 if(process.env.RENDER_INTERNAL_DB_HOST){
   const result=await pool.query("SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()");
   if(result.rows[0]?.ssl!==true)throw new Error("Render internal PostgreSQL requires an encrypted TLS connection");
   console.log("Render internal PostgreSQL: encrypted TLS connection confirmed");
 }
 await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto"); await pool.query(schema);
}
export async function query(text, params=[]){ if(!pool) { const e=new Error("Database is not configured; set DATABASE_URL"); e.status=503; throw e; } return pool.query(text,params); }
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function tokenFor(user, expires){ const head=b64({alg:"HS256",typ:"JWT"}); const body=b64({sub:user.id,email:user.email,role:user.role,exp:expires,jti:randomBytes(16).toString("base64url")}); const data=head+"."+body; const secret=process.env.AUTH_SECRET; if(!secret || secret.length<32) throw new Error("AUTH_SECRET must contain at least 32 characters"); return data+"."+createHmac("sha256",secret).update(data).digest("base64url"); }
function verifyToken(token){ try { const [h,p,s]=String(token||"").split("."); const data=h+"."+p; const expected=createHmac("sha256",process.env.AUTH_SECRET||"").update(data).digest(); const actual=Buffer.from(s||"","base64url"); if(actual.length!==expected.length||!timingSafeEqual(actual,expected)) return null; const payload=JSON.parse(Buffer.from(p,"base64url").toString()); return payload.exp>Date.now()/1000?payload:null; } catch { return null; } }
export async function register({email,password,name=""}) {
 const normalized=String(email||"").trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw Object.assign(new Error("A valid email is required"),{status:400});
 if(typeof password!=="string"||password.length<12||password.length>200) throw Object.assign(new Error("Password must be 12–200 characters"),{status:400});
 const salt=randomBytes(16); const hash=await scrypt(password,salt,64); const encoded=salt.toString("hex")+":"+Buffer.from(hash).toString("hex");
 try { const {rows}=await query("INSERT INTO users(email,password_hash,name) VALUES($1,$2,$3) RETURNING id,email,name,role,plan",[normalized,encoded,String(name).slice(0,100)]); return issueSession(rows[0]); }
 catch(e){ if(e.code==="23505") throw Object.assign(new Error("An account with this email already exists"),{status:409}); throw e; }
}
async function issueSession(user){ const expires=Math.floor(Date.now()/1000)+Number(process.env.SESSION_TTL_SECONDS||2592000); const token=tokenFor(user,expires); const hash=createHmac("sha256",process.env.AUTH_SECRET).update(token).digest("hex"); await query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,to_timestamp($3))",[user.id,hash,expires]); return {token,expires_at:new Date(expires*1000).toISOString(),user}; }
export async function login({email,password}) {
 const {rows}=await query("SELECT id,email,name,role,plan,password_hash FROM users WHERE email=$1",[String(email||"").trim().toLowerCase()]);
 const user=rows[0]; if(!user) throw Object.assign(new Error("Invalid email or password"),{status:401});
 const [saltHex,hashHex]=user.password_hash.split(":"); const actual=Buffer.from(await scrypt(String(password||""),Buffer.from(saltHex,"hex"),64)); const expected=Buffer.from(hashHex,"hex");
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected)) throw Object.assign(new Error("Invalid email or password"),{status:401});
 delete user.password_hash; return issueSession(user);
}
export async function optionalAuthenticate(req,res,next){
 const token=(req.headers.authorization||"").replace(/^Bearer\s+/i,""); const payload=verifyToken(token); if(!payload) return res.status(401).json({error:"Authentication required"});
 try { const hash=createHmac("sha256",process.env.AUTH_SECRET).update(token).digest("hex"); const {rows}=await query("SELECT u.id,u.email,u.name,u.role,u.plan FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()",[hash]); req.user=rows[0]||null; next(); } catch(e){next(e);}
}
export async function authenticate(req,res,next){
 const token=(req.headers.authorization||"").replace(/^Bearer\s+/i,""); const payload=verifyToken(token); if(!payload) return res.status(401).json({error:"Authentication required"});
 try { const hash=createHmac("sha256",process.env.AUTH_SECRET).update(token).digest("hex"); const {rows}=await query("SELECT u.id,u.email,u.name,u.role,u.plan FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()",[hash]); if(!rows[0]) return res.status(401).json({error:"Session expired"}); req.user=rows[0]; next(); }
 catch(e){ next(e); }
}
export async function logout(req,res){ const token=(req.headers.authorization||"").replace(/^Bearer\s+/i,""); if(token){const hash=createHmac("sha256",process.env.AUTH_SECRET||"").update(token).digest("hex"); await query("DELETE FROM sessions WHERE token_hash=$1",[hash]);} res.json({ok:true}); }
const limits={free:Number(process.env.FREE_MONTHLY_UNITS||100),pro:Number(process.env.PRO_MONTHLY_UNITS||5000),team:Number(process.env.TEAM_MONTHLY_UNITS||25000)};
export function usageQuotasEnabled(){return !["0","false","off","no"].includes(String(process.env.USAGE_QUOTAS_ENABLED??"true").toLowerCase());}
export async function enforceQuota(req,res,next){
 if(!usageQuotasEnabled()){req.quota={enabled:false,unlimited:true};return next();}
 try { const {rows}=await query("SELECT COALESCE(SUM(units),0)::int AS used FROM usage_events WHERE user_id=$1 AND created_at>=date_trunc('month',now())",[req.user.id]); const used=rows[0].used; const limit=limits[req.user.plan]??limits.free; if(used>=limit) return res.status(429).json({error:"Monthly usage limit reached",usage:{used,limit,plan:req.user.plan}}); req.quota={enabled:true,unlimited:false,used,limit,remaining:limit-used}; next(); }
 catch(e){next(e);}
}
export async function recordUsage(userId,{kind,provider,model,units=1,cost=0,metadata={}}){ if(!userId)return; await query("INSERT INTO usage_events(user_id,kind,provider,model,units,estimated_cost,metadata) VALUES($1,$2,$3,$4,$5,$6,$7)",[userId,kind,provider||null,model||null,units,cost,JSON.stringify(metadata)]); void track("omnimind_usage_recorded",userId,{kind,provider,model,units,estimated_cost:cost}); }
export async function usageSummary(userId){ const {rows}=await query("SELECT COALESCE(SUM(units),0)::int AS used,COALESCE(SUM(estimated_cost),0)::float AS estimated_cost FROM usage_events WHERE user_id=$1 AND created_at>=date_trunc('month',now())",[userId]); const plan=(await query("SELECT plan FROM users WHERE id=$1",[userId])).rows[0]?.plan||"free"; const quotas_enabled=usageQuotasEnabled(); return {...rows[0],plan,quotas_enabled,unlimited:!quotas_enabled,limit:quotas_enabled?(limits[plan]??limits.free):null}; }
export async function billingWebhook(raw,signature){
 if(!stripe) throw Object.assign(new Error("Stripe is not configured"),{status:503});
 const event=stripe.webhooks.constructEvent(raw,signature,process.env.STRIPE_WEBHOOK_SECRET);
 const client=await pool.connect();
 try { await client.query("BEGIN"); const inserted=await client.query("INSERT INTO billing_events(id,event_type) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id",[event.id,event.type]); if(!inserted.rowCount){await client.query("COMMIT");return {received:true,duplicate:true};}
 const obj=event.data.object; const customer=typeof obj.customer==="string"?obj.customer:obj.customer?.id; const userId=obj.metadata?.userId||obj.client_reference_id;
 if(event.type==="checkout.session.completed" && userId){await client.query("UPDATE users SET stripe_customer_id=$1,stripe_subscription_id=$2 WHERE id=$3",[customer,obj.subscription,userId]);}
 if(["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted"].includes(event.type)){const status=obj.status;const plan=event.type==="customer.subscription.deleted"||!["active","trialing"].includes(status)?"free":"pro";await client.query("UPDATE users SET stripe_customer_id=COALESCE(stripe_customer_id,$1),plan=$2,stripe_subscription_id=$3 WHERE stripe_customer_id=$1 OR id=$4",[customer,plan,plan==="free"?null:obj.id,userId||null]);}
 await client.query("COMMIT"); return {received:true};
 } catch(e){await client.query("ROLLBACK");throw e;} finally{client.release();}
}
export async function saveJob(job){ const {rows}=await query("INSERT INTO generation_jobs(user_id,provider,model,modality,external_id,status,input,output) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",[job.userId||null,job.provider,job.model,job.modality,job.externalId,job.status||"starting",JSON.stringify(job.input||{}),job.output?JSON.stringify(job.output):null]); if(job.userId) void track("omnimind_generation_started",job.userId,{provider:job.provider,model:job.model,modality:job.modality}); return rows[0]; }
export async function getJob(id,userId){ const {rows}=await query("SELECT id,provider,model,modality,external_id,status,output,error,logs,created_at,updated_at FROM generation_jobs WHERE id=$1 AND user_id=$2",[id,userId]); if(!rows[0])return null; rows[0].output=await resolveMediaOutput(rows[0].output); return rows[0]; }
export async function updateJobByExternal(externalId,data){
 const {rows}=await query("SELECT user_id,status FROM generation_jobs WHERE external_id=$1",[externalId]);
 if(!rows[0]||["succeeded","failed","canceled"].includes(rows[0].status))return;
 const output=data.status==="succeeded"&&data.output!=null
  ? await persistMediaOutput(data.output,{userId:rows[0].user_id,externalId})
  : data.output;
 await query("UPDATE generation_jobs SET status=$1,output=$2,error=$3,logs=$4,updated_at=now() WHERE external_id=$5 AND status NOT IN ('succeeded','failed','canceled')",[data.status,output==null?null:JSON.stringify(output),data.error||null,data.logs||null,externalId]);
}
export async function saveApp(userId,{name,prompt,spec,files}){const {rows}=await query("INSERT INTO app_projects(user_id,name,prompt,spec,files) VALUES($1,$2,$3,$4,$5) RETURNING id,name,status,created_at",[userId,name,prompt,JSON.stringify(spec),JSON.stringify(files)]);return rows[0];}
export async function saveAgentRun(userId,goal,steps,result){const {rows}=await query("INSERT INTO agent_runs(user_id,goal,status,steps,result) VALUES($1,$2,'completed',$3,$4) RETURNING id,status,created_at",[userId,goal,JSON.stringify(steps),JSON.stringify(result)]);return rows[0];}
export async function closeDb(){if(pool)await pool.end();}

export async function listUserApps(userId){return (await query("SELECT id,name,status,created_at FROM app_projects WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",[userId])).rows;}
export async function listUserJobs(userId){const rows=(await query("SELECT id,provider,model,modality,status,output,error,created_at,updated_at FROM generation_jobs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",[userId])).rows; return Promise.all(rows.map(async row=>({...row,output:await resolveMediaOutput(row.output)})));}


export async function getUserApp(id,userId){const {rows}=await query("SELECT id,name,prompt,spec,files,status,created_at FROM app_projects WHERE id=$1 AND user_id=$2",[id,userId]);return rows[0]||null;}
export async function listAgentRuns(userId){return (await query("SELECT id,goal,status,created_at,updated_at FROM agent_runs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",[userId])).rows;}


export async function createCheckout(user, priceId, successUrl, cancelUrl) {
 if (!stripe) throw Object.assign(new Error("Stripe is not configured"), { status:503 });
 if (!user?.id) throw Object.assign(new Error("Authenticated user is required"), { status:401 });
 const configuredPrice = process.env.STRIPE_PRICE_PRO;
 if (!configuredPrice) throw Object.assign(new Error("STRIPE_PRICE_PRO is not configured"), { status:503 });
 if (priceId && priceId !== configuredPrice) throw Object.assign(new Error("Unapproved subscription price"), { status:400 });
 const base = process.env.APP_BASE_URL;
 if (!base) throw Object.assign(new Error("APP_BASE_URL is not configured"), { status:503 });
 let success, cancel, appOrigin;
 try {
  appOrigin = new URL(base).origin;
  success = new URL(successUrl);
  cancel = new URL(cancelUrl);
 } catch {
  throw Object.assign(new Error("Valid checkout return URLs are required"), { status:400 });
 }
 if (success.origin !== appOrigin || cancel.origin !== appOrigin || (process.env.NODE_ENV === "production" && (success.protocol !== "https:" || cancel.protocol !== "https:"))) {
  throw Object.assign(new Error("Checkout return URLs must use the configured application origin"), { status:400 });
 }
 if (!success.searchParams.has("session_id")) success.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}");
 const session = await stripe.checkout.sessions.create({
  mode:"subscription",
  line_items:[{price:configuredPrice,quantity:1}],
  success_url:success.toString(),
  cancel_url:cancel.toString(),
  client_reference_id:user.id,
  ...(user.stripe_customer_id ? {customer:user.stripe_customer_id} : {customer_email:user.email}),
  metadata:{userId:user.id},
  subscription_data:{metadata:{userId:user.id}}
 });
 return {id:session.id,url:session.url};
}
