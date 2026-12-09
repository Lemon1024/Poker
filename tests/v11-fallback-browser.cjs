// Deliberately fail individual reads in disposable pages. Never clear the profile.
const assert=require("node:assert/strict");
const path=require("node:path"),fs=require("node:fs");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const url=pathToFileURL(process.env.POKER_ENTRY||path.resolve("index.html"));
const out=process.env.POKER_REPORT_DIR||path.resolve("reports/v11/fallback");
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER});
  try {
    const page=await browser.newPage({offline:true,viewport:{width:320,height:640}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const get=Storage.prototype.getItem;
      Storage.prototype.getItem=function(k){
        if(k==="river-notes.player-avatar.v1" || k==="river-notes.player-name.v1") throw Error("read denied");
        return get.call(this,k);
      };
      indexedDB.open=()=>{throw Error("read denied");};
    });
    await page.goto(url.href);
    await page.locator("#home-retry").waitFor();
    assert.equal(await page.locator("#home-name").innerText(),"牌友");
    await page.locator("#home-avatar").evaluate(img=>img.decode());
    for(const selector of ["#open-strategy","#open-fixed"]){
      assert.equal(await page.locator(selector).isVisible(),true);
      const target=await page.locator(selector).getAttribute("href");
      await page.locator(selector).click();
      await page.waitForURL(new URL(target,url).href);
      await page.goBack();
    }
    const failure=await page.evaluate(async()=>{
      const img=document.querySelector("#home-avatar");
      PokerProfile.showAvatar(img,"","ace");
      await img.decode();
      img.src="data:image/webp;base64,AAAA";
      await new Promise(resolve=>img.addEventListener("load",resolve,{once:true}));
      return [img.src.endsWith("hero.webp"),img.naturalWidth>0];
    });
    assert.deepEqual(failure,[true,true]);
    await page.screenshot({path:path.join(out,"unavailable.png")});
    assert.deepEqual(errors,[]);
    console.log("Blocked IndexedDB and preference reads retain research navigation; corrupt image falls back to decoded hero.");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
