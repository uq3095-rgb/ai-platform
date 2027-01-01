import test from "node:test";
import assert from "node:assert/strict";
import {databasePoolConfig} from "../src/database-config.js";
const host="dpg-testfixture-a";
const url=`postgresql://test:fixture@${host}:5432/db`;
const mode={RENDER_INTERNAL_DB_HOST:host,NODE_ENV:"production"};

test("normal production configuration retains certificate verification",()=>{
 assert.deepEqual(databasePoolConfig({DATABASE_URL:url,NODE_ENV:"production"}).ssl,{rejectUnauthorized:true});
 assert.equal(databasePoolConfig({}),null);
});
test("explicit private host mode requires TLS with scoped self-signed certificate support",()=>{
 const config=databasePoolConfig({...mode,DATABASE_URL:url+"?sslmode=require"});
 assert.deepEqual(config.ssl,{rejectUnauthorized:false,minVersion:"TLSv1.2"});
 assert.equal(new URL(config.connectionString).hostname,host);
 assert.equal(new URL(config.connectionString).search,"");
});
test("private TLS mode rejects external or mismatched hosts",()=>{
 for(const value of ["postgresql://test:fixture@external.example/db","postgresql://test:fixture@dpg-different-a/db",url.replace(":5432",":1234")]){
  assert.throws(()=>databasePoolConfig({...mode,DATABASE_URL:value}),/explicitly approved/);
 }
 assert.throws(()=>databasePoolConfig({RENDER_INTERNAL_DB_HOST:"external.example",DATABASE_URL:"postgresql://test:fixture@external.example/db"}),/private database hostname/);
});
test("private TLS mode rejects unsafe connection parameter overrides",()=>{
 for(const query of ["sslmode=disable","host=external.example","ssl=false","sslmode=require&sslrootcert=other","sslmode=require&sslmode=disable"]){
  assert.throws(()=>databasePoolConfig({...mode,DATABASE_URL:url+"?"+query}),/Unsupported connection options/);
 }
 assert.throws(()=>databasePoolConfig(mode),/DATABASE_URL is required/);
});
