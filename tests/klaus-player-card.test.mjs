import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {renderPlayerSlotCard} from "../docs/js/cardRenderer.js";
test("Klaus retains the same character card across new RAIDs and name case",()=>{
  const oldDoc=globalThis.document,oldImage=globalThis.Image;
  try {
    globalThis.document={createElement:()=>({className:"",style:{},classList:{add(){}}})};
    globalThis.Image=class{set src(_url){this.onload?.()}};
    const pathFor=(name,joinOrder)=>renderPlayerSlotCard({name,joinOrder,color:"YELLOW"},{size:"large"}).style.backgroundImage;
    assert.equal(pathFor("Klaus",0),"url('./assets/card_player_klaus.png')");
    assert.equal(pathFor("  KLAUS ",4),"url('./assets/card_player_klaus.png')");
    assert.equal(pathFor("Johanna",2),"url('./assets/card_player_johanna.png')");
    const png=new URL("../docs/assets/card_player_klaus.png",import.meta.url);
    assert.ok(existsSync(png));
    assert.deepEqual([...readFileSync(png).subarray(0,8)],[137,80,78,71,13,10,26,10]);
  }finally{globalThis.document=oldDoc;globalThis.Image=oldImage}
});
