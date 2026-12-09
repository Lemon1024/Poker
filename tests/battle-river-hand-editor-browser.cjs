const {run,assert,path}=require("./product-browser-lib.cjs");
run(async({open,dir})=>{
  for(const width of [320,1100]){
    const p=await open(width,width===320?640:850,false,"strategy/index.html"),g=id=>p.locator("#gto-"+id);
    const base=p.url(),hash="#study=battle-river-v1&board=Qd,8s,2s,7h,3c&pot=100&stack=100&bb=2&oop=2&ip=1";
    for (const actor of ["oop","ip",null]){
      await p.goto(base+hash+(actor?"&actor="+actor+"&hand=As,Qs":""));await p.reload();
      await g("battle-context").waitFor();
      for(const side of ["oop","ip"]){
        const chip=g(side).locator("button");assert.equal(await chip.count(),+(actor===side));
        if(actor===side){assert.equal(await chip.getAttribute("data-hand"),"As Qs");assert.equal(await chip.getAttribute("data-weight"),"1")}
      }
    }
    await p.goto(base);await p.reload();
    await g("preset").selectOption("weighted");
    await p.evaluate(()=>{document.querySelector("#gto-form").requestSubmit();document.querySelector("#gto-pause").click()});
    await g("resume").waitFor({timeout:20000});
    const deck=c=>g("deck").locator('[data-card="'+c+'"]');
    const find=async (side,a,b)=>{
      const hands=await g(side).locator("button").evaluateAll(bs=>bs.map(b=>b.dataset));
      return hands.find(x=>x.hand.split(" ").includes(a)&&x.hand.split(" ").includes(b));
    };
    const choose=async(a,b)=>{
      const v=await g("hand").locator("option").evaluateAll((opts,cards)=>opts.find(o=>cards.every(c=>o.value.split(" ").includes(c)))?.value,[a,b]);
      assert.ok(v);await g("hand").selectOption(v);
    };
    await choose("As","Qs");
    await g("pocket").locator("button").nth(1).click();
    assert.equal(await g("deck").locator("button").count(),52);
    assert.ok(await deck("Qd").isDisabled());assert.ok(await deck("As").isDisabled());
    assert.equal(await g("picker-slots").locator("button").nth(1).getAttribute("aria-pressed"),"true");
    assert.ok(await g("picker").evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await p.screenshot({path:path.join(dir,"picker-"+width+".png")});
    await deck("4c").click();await g("picker-cancel").click();assert.ok(await g("results").isVisible());
    assert.ok(await find("oop","As","Qs"));
    await g("edit-pocket").click();await deck("8d").click();await deck("8c").click();await g("picker-apply").click();
    assert.match(await g("picker-error").innerText(),/已有/);await g("picker-cancel").click();
    await g("edit-pocket").click();await deck("4c").click();await deck("5s").click();await g("picker-apply").click();
    assert.ok(await g("results").isHidden());assert.ok(await g("resume").isHidden());
    assert.match(await g("feedback").innerText(),/重新求解/);assert.equal((await find("oop","4c","5s")).weight,"0.25");
    assert.equal(await find("oop","As","Qs"),undefined);
    assert.deepEqual(await Promise.all(["pot","stack","opens","raises"].map(k=>g(k).inputValue())),["100","100","50 100","50:100"]);
    await g("limit").fill("30");await g("run").click();await g("results").waitFor({timeout:25000});
    await choose("4c","5s");assert.match(await g("pocket-side").innerText(),/OOP/);
    await g("history").selectOption({index:1});assert.match(await g("pocket-side").innerText(),/IP/);
    await choose("Kh","Qh");await g("edit-pocket").click();await deck("4h").click();await deck("6d").click();await g("picker-apply").click();
    assert.equal((await find("ip","4h","6d")).weight,"0.5");
    await g("run").click();await g("results").waitFor();await g("history").selectOption({index:1});await choose("4h","6d");
    await p.screenshot({path:path.join(dir,"river-"+width+".png")});
    await p.goto(base+hash+"&actor=oop&hand=As,Qs");await p.reload();
    await g("ip-pick").click();await deck("6d").click();await deck("4d").click();await g("picker-apply").click();
    assert.equal((await find("ip","6d","4d")).weight,"1");
    await g("opens").fill("50");await g("run").click();await g("results").waitFor();await g("edit-pocket").click();
    await deck("6d").click();await deck("5d").click();await g("picker-apply").click();
    assert.match(await g("feedback").innerText(),/双方没有互不冲突的有效组合/);
    await g("run").click();await p.waitForFunction(()=>document.querySelector("#gto-feedback").innerText.includes("互不冲突"));
    assert.ok(await g("results").isHidden());await p.context().close();
  }
}).catch(e=>{console.error(e);process.exitCode=1});
