import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { chat, featuredModels, generateWithReplicate, listModels, providerStatus } from "./src/providers.js";

const app = express();
const port = Number(process.env.PORT || 3000);
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy:false }));
app.use(cors({ origin:process.env.APP_ORIGIN ? process.env.APP_ORIGIN.split(",").map(x=>x.trim()) : true }));
app.use(express.json({ limit:`${Number(process.env.MAX_BODY_MB || 2)}mb` }));
app.use(rateLimit({ windowMs:Number(process.env.RATE_LIMIT_WINDOW_MS || 60000), max:Number(process.env.RATE_LIMIT_MAX || 60), standardHeaders:true, legacyHeaders:false }));
app.use(express.static("public"));

app.get("/api/health", (_req,res) => res.json({ ok:true, service:"omnimind-ai-platform", time:new Date().toISOString() }));
app.get("/api/providers", (_req,res) => res.json({ providers:providerStatus() }));
app.get("/api/models", async (req,res) => {
  try { res.json({ models:await listModels({modality:req.query.modality}), featured:featuredModels.length }); }
  catch (error) { res.status(502).json({error:error.message}); }
});
app.post("/api/chat", async (req,res) => {
  try {
    const { provider, model, messages, temperature, max_tokens } = req.body || {};
    const result = await chat({provider,model,messages,temperature,max_tokens});
    res.json(result);
  } catch (error) {
    res.status(error.status || 400).json({error:error.message});
  }
});
app.post("/api/generate", async (req,res) => {
  try {
    const { provider, model, input } = req.body || {};
    if (provider !== "replicate") return res.status(400).json({error:"Only the Replicate async adapter is enabled in this foundation"});
    res.status(202).json(await generateWithReplicate({model,input}));
  } catch (error) {
    res.status(error.status || 400).json({error:error.message});
  }
});
app.use((err,_req,res,_next) => {
  res.status(500).json({error:process.env.NODE_ENV === "production" ? "Internal server error" : err.message});
});
app.listen(port, () => console.log(`Omnimind AI Platform listening on :${port}`));
