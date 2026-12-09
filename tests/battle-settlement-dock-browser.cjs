const {run,fixture,path,assert}=require("./product-browser-lib.cjs");
const sizes=[[320,640],[360,740],[390,844],[412,915],[480,800],[614,900],[740,360],[393,851,true],[1280,900]];
run(async({open,report,dir})=>{
  for(const size of [6,9])for(const [w,h,assets] of sizes){
    const page=await open(w,h,assets);
    await fixture(page,size);
    const dock=page.locator(".battle-settlement-dock");
    await page.setViewportSize({width:w,height:h-5});await page.setViewportSize({width:w,height:h});
    await page.evaluate(()=>{for(const hidden of [true,false]){
      Object.defineProperty(document,"hidden",{configurable:true,value:hidden});
      document.dispatchEvent(new Event("visibilitychange"));
    }delete document.hidden});
    await page.waitForFunction(()=>document.querySelector(".battle-table-shell").style.getPropertyValue("--settlement-height"));
    const bounds=await dock.evaluate(d=>{
      const box=d.getBoundingClientRect(),hero=document.querySelector(".battle-hero-seat").getBoundingClientRect();
      return {y:scrollY,top:box.top,hero:hero.bottom,width:document.documentElement.scrollWidth,
        buttons:[...d.querySelectorAll("button")].map(b=>{
          const r=b.getBoundingClientRect();
          return {name:b.innerText,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),
            fits:r.bottom<=innerHeight-6&&r.top>=0&&r.left>=0&&r.right<=innerWidth&&r.height>=44&&b.scrollWidth<=b.clientWidth+1};
        })};
    });
    report.checks.at(-1).bounds=bounds;
    await page.screenshot({path:path.join(dir,"dock-"+size+"-"+w+"x"+h+".png")});
    assert.equal(bounds.y,0);assert.ok(bounds.width<=w);
    assert.ok(bounds.hero<=bounds.top+1,JSON.stringify(bounds));
    assert.ok(await page.evaluate(()=>document.querySelector(".battle-table-pot").getBoundingClientRect().bottom<=document.querySelector(".battle-settlement-dock").getBoundingClientRect().top));
    assert.deepEqual(bounds.buttons.slice(0,3).map(b=>b.name),["下一手","退桌","补码 1"]);
    assert.match(bounds.buttons[3].name,/查看全部手牌/);
    assert.ok(bounds.buttons.every(b=>b.hit&&b.fits),JSON.stringify(bounds));
    await page.getByText("本手明细",{exact:true}).click();
    await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
    await page.waitForFunction(()=>document.querySelector(".battle-between-actions").getBoundingClientRect().bottom<=document.querySelector(".battle-settlement-dock").getBoundingClientRect().top+1);
    await page.evaluate(()=>scrollTo(0,0));
    await dock.getByText("补码 1",{exact:true}).click();
    await dock.getByText("补码 1").waitFor({state:"detached"});
    await page.getByText("整手复盘",{exact:true}).waitFor();
    await page.reload();await page.getByText("继续对局",{exact:true}).click();
    await dock.getByText("下一手").waitFor();
    await page.locator(".battle-reveal-buy").click();
    await page.getByRole("button",{name:"确认查看"}).click();
    await dock.getByText("全部手牌 · 已购买").waitFor();
    assert.equal(await page.locator(".battle-seat-cards [role=img]").count(),size*2);
    await page.screenshot({path:path.join(dir,"revealed-"+size+"-"+w+"x"+h+".png")});
    if(size===9){
      await dock.getByText("下一手").click();
      await dock.waitFor({state:"hidden"});
      assert.equal(await page.locator(".battle-paid-cards").count(),0);
      await page.waitForFunction(async()=>{const db=await BattleStore.open();try{return (await db.read()).session.number===2}finally{db.close()}});
    }else{
      await dock.getByText("退桌").click();await page.locator(".battle-enter").waitFor();
    }
    await page.context().close();
  }
}).catch(e=>{console.error(e);process.exitCode=1});
