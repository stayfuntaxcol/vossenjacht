import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname,sep} from "node:path";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const root=fileURLToPath(new URL("../../",import.meta.url));
const origin="http://offline.test";
const mime={".html":"text/html",".js":"application/javascript",".mjs":"application/javascript",".css":"text/css",".json":"application/json"};
const prefix=root.endsWith(sep)?root:root+sep;
async function withPage(browser,variant){
  const page=await browser.newPage({viewport:{width:393,height:852}});
  const failures=[];
  page.on("pageerror",e=>failures.push(e.message));
  await page.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort("blockedbyclient");
    const local=resolve(root,"."+decodeURIComponent(url.pathname));
    if(!local.startsWith(prefix))return route.abort("blockedbyclient");
    try{
      // Generate the fixture from the real player entry point on the fly:
      // no test page or mock Firebase code is published under docs/.
      if(url.pathname==="/docs/player-offline-smoke.html"){
        let html=await readFile(resolve(root,"docs/player.html"),"utf8");
        const head=`<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:"><script type="importmap">`+JSON.stringify({imports:{"https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js":"../tests/support/browser-firestore.mjs","./js/firebase.js":"../tests/support/browser-auth.mjs"}})+'</script>';
        html=html.replace("<head>",head).replace('<script type="module" src="./js/player.js"></script>','<script type="module">await import("../tests/offline/browser-fixture.mjs"); await import("./js/player.js");</script>');
        return route.fulfill({status:200,body:html,contentType:"text/html"});
      }
      const body=await readFile(local);return route.fulfill({status:200,body,contentType:mime[extname(local)]||"application/octet-stream"});
    }
    catch{if(url.pathname.includes("/assets/"))return route.fulfill({status:404,body:"Synthetic fixture omits art"});return route.fulfill({status:404,body:"Not found"});}
  });
  await page.goto(origin+"/docs/player-offline-smoke.html?game=offline-smoke&player=a&advisor=fair&variant="+variant);
  await page.waitForFunction(()=>document.getElementById("gameStatus")?.textContent?.includes("TEST") && document.getElementById("lootSummary")?.textContent?.includes("Prize Hens: 1"));
  return {page,failures};
}
test("real player Hint DOM, hidden-event/decision invariance, valid Den intel and pending reveal",async()=>{
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try{
    const texts=[];
    for(const variant of ["a","b","known"]){
      const {page,failures}=await withPage(browser,variant);
      await page.locator("#btnHint").click();
      await page.locator("#advisorHintGrid").waitFor({state:"visible"});
      const sub=await page.locator("#advisorHintSub").textContent();
      const grid=await page.locator("#advisorHintGrid").textContent();
      const why=await page.locator("#advisorHintWhy").textContent();
      assert.match(sub,/fair-heuristic-v5/);
      assert.match(grid,/DEFENSIEF/);
      assert.match(grid,/AANVALLEND/);
      assert.deepEqual(failures,[]);
      texts.push({sub,grid,why});
      if(variant==="known"){
        const current=await page.locator("#eventCurrent").textContent();
        assert.match(current,/Feed Run/);
        assert.match(why,/Feed Run/);
      }else{
        assert.match(why,/Volgende kaart: onbekend/);
        // Legal past LURK is ingested; current hidden D decision does not change estimate.
        assert.match(why,/estimatedOtherDashers/);
      }
      await page.close();
    }
    assert.deepEqual(texts[0],texts[1],"Player-rendered HINT changes when only secret information changes");
    assert.notDeepEqual(texts[0],texts[2],"Legal team SCOUT must change the HINT");
    const leadTexts=[];
    for(const variant of ["lead-a","lead-b"]){
      const {page,failures}=await withPage(browser,variant);await page.locator("#btnHint").click();
      await page.locator("#advisorHintGrid").waitFor({state:"visible"});
      leadTexts.push(await page.locator("#advisorHintWhy").textContent());
      assert.deepEqual(failures,[]);await page.close();
    }
    assert.notDeepEqual(leadTexts[0],leadTexts[1],"Legal Lead Fox decision privilege must affect HINT");
    // Real player sees only selected committed choice before clicking DECISION.
    const {page:scentPage,failures:scentFailures}=await withPage(browser,"scent-wait");
    const scentStatus=scentPage.locator("#fairScentCheckStatus");
    await scentStatus.waitFor({state:"visible"});
    assert.match(await scentStatus.textContent(),/nog geen keuze/);
    await scentPage.evaluate(()=>window.__commitScentChoice());
    await scentPage.waitForFunction(()=>document.getElementById("fairScentCheckStatus")?.textContent?.includes("DASH"));
    assert.equal(await scentPage.locator("#btnLurk").isEnabled(),true);
    await scentPage.locator("#btnHint").click();
    await scentPage.locator("#advisorHintGrid").waitFor({state:"visible"});
    assert.deepEqual(scentFailures,[]);
    await scentPage.close();
    for(const variant of ["pending","revealed"]){
      const {page,failures}=await withPage(browser,variant);
      const current=await page.locator("#eventCurrent").textContent();
      if(variant==="pending")assert.doesNotMatch(current,/Feed Run/);
      else assert.match(current,/Feed Run/);
      assert.deepEqual(failures,[]);
      await page.close();
    }
  }finally{await browser.close();}
});
