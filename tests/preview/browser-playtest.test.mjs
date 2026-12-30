import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
const require=createRequire(import.meta.url),{chromium}=require("playwright");
const root=resolve(process.env.PREVIEW_DIR||"preview-dist");
const mime={".html":"text/html",".js":"application/javascript",".mjs":"application/javascript",".css":"text/css",".webp":"image/webp"};
test("real host and actual player complete one shared-state round with three fair BOTS", {timeout:180000}, async()=>{
  const server=createServer(async(req,res)=>{try{
    const pathname=new URL(req.url,"http://127.0.0.1").pathname;
    const p=resolve(root,"."+ (pathname==="/"?"/index.html":pathname));
    if(!p.startsWith(root+sep))throw Error("path");
    res.writeHead(200,{"Content-Type":mime[extname(p)]||"application/octet-stream"});res.end(await readFile(p));
  }catch{res.writeHead(404);res.end();}});
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const origin="http://127.0.0.1:"+server.address().port;
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[],external=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("dialog",d=>d.accept());
    await page.route("**/*",route=>{if(!route.request().url().startsWith(origin+"/")){external.push(route.request().url());return route.abort();}return route.continue();});
    await page.goto(origin+"/");
    await page.waitForFunction(()=>document.querySelector("#status")?.textContent.includes("1 speler + 3 BOTS") && !document.querySelector("#nextRound").disabled);
    await page.locator("#nextRound").click();
    const p=page.frameLocator("#player");
    await p.locator("#btnSnatch").click();
    await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("ACTIONS"),{},{timeout:30000});
    await p.locator("#btnHint").click();
    await p.locator("#advisorHintGrid").waitFor({state:"visible"});
    assert.match(await p.locator("#advisorHintSub").textContent(),/fair-heuristic-v4/);
    await p.getByRole("button",{name:"Sluit",exact:true}).click();
    for(let i=0;i<60;i++){
      const phase=await page.locator("#status").textContent();
      if(phase.includes("DECISION"))break;
      if(await p.locator("#btnPass").isEnabled())await p.locator("#btnPass").click();
      else await new Promise(r=>setTimeout(r,500));
    }
    await p.locator("#btnLurk").click({timeout:30000});
    await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("REVEAL") && !document.querySelector("#nextRound").disabled,{},{timeout:40000});
    assert.match(await p.locator("#eventCurrent").textContent(),/Sheepdog Patrol/);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  }finally{await browser.close();await new Promise(r=>server.close(r));}
});
