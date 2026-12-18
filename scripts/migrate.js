import "dotenv/config";
import { migrate, closeDb } from "../src/platform.js";
try { await migrate(); console.log("Omnimind database schema is up to date."); }
catch (error) { console.error("Migration failed:", error.message); process.exitCode=1; }
finally { await closeDb(); }
