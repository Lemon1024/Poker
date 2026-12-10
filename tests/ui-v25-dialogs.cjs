"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");
const walk=require("./ui-v25-walk.cjs");

const sizes={
  small:{width:320,height:568},
  phone:{width:390,height:844},
  landscape:{width:740,height:360}
};
const mode=process.argv[2]||"small";
test("dialogs-"+mode,async h=>{
  const page=()=>h.page({viewport:sizes[mode]});
  async function inspect({p,shot,variant,trigger}){
    const dialog=p.getByRole("dialog");
    await dialog.waitFor();
    const tree=await dialog.ariaSnapshot();
    assert.match(tree,/- dialog "[^"]+"/);
    const focusInside=()=>dialog.evaluate(d=>d.contains(document.activeElement));
    assert.equal(await focusInside(),true);
    const background=await trigger.elementHandle();
    const target=await background.evaluate((n)=>{
      const r=n.getBoundingClientRect();
      window.backgroundClicks=0;
      n.addEventListener("click",()=>window.backgroundClicks++,{once:true});
      n.focus();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return {x:r.x+r.width/2,y:r.y+r.height/2,hit:!!hit&&n.contains(hit)};
    });
    assert.equal(await focusInside(),true,"背景无法获得程序化焦点");
    assert.equal(target.hit,false);
    if(target.x>0&&target.x<sizes[mode].width&&target.y>0&&target.y<sizes[mode].height){
      await p.mouse.click(target.x,target.y);
      assert.equal(await p.evaluate(()=>window.backgroundClicks),0);
      await dialog.waitFor();
    }
    const tabs=await dialog.evaluateHandle(d=>[...d.querySelectorAll('button,[href],input,select,textarea,summary,[tabindex]')]
      .filter(n=>n.tabIndex>=0&&!n.matches(":disabled")&&n.checkVisibility()&&n.getClientRects().length)
      .filter(n=>{
        const closed=n.closest("details:not([open])");
        return !closed||n===closed.querySelector(":scope>summary");
      }));
    for(const [key,index,expected] of [["Tab",-1,0],["Shift+Tab",0,-1]]){
      await tabs.evaluate((list,i)=>list.at(i).focus(),index);
      await p.keyboard.press(key);
      const leftPage=await p.evaluate(()=>document.activeElement===document.body);
      if(leftPage)await p.keyboard.press(key);
      const focus=await tabs.evaluate((list,i)=>({
        correct:list.at(i)===document.activeElement,
        expected:list.at(i)?.outerHTML.slice(0,180),
        active:document.activeElement.outerHTML.slice(0,180),
        start:list.at(i===0?-1:0)?.outerHTML.slice(0,180)
      }),expected);
      assert.ok(focus.correct,variant+" focus did not cycle after "+key+" "+JSON.stringify(focus));
    }
    const layout=await dialog.evaluate(d=>({clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,
      clientHeight:d.clientHeight,scrollHeight:d.scrollHeight,scrollTop:d.scrollTop}));
    assert.ok(layout.scrollWidth<=layout.clientWidth+1,variant+" horizontal overflow");
    await shot(variant);
    await p.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await p.waitForFunction(n=>document.activeElement===n,background);
    h.report.observations.push({variant,layout,target,openedFocus:true,backgroundInert:true,
      forwardAndReverse:true,escapeFocusRestored:true,tree:tree.slice(0,800)});
    await background.dispose();await tabs.dispose();
  }
  await walk({...h,page},async({p,$,shot,variant,id})=>{
    const triggers={avatar:"#profile-avatar-edit",seat:".battle-seat-button",pot:"[data-testid=battle-pot-details]",
      confirm:"[data-testid=battle-all-in]"};
    if(triggers[variant])await inspect({p,shot,variant,trigger:$(triggers[variant])});
    if(variant==="amount"){
      const input=$("[data-testid=battle-raise-input]");
      await input.fill("0");
      const error=(await input.getAttribute("aria-describedby"))?.split(/\s+/).find(id=>id.endsWith("-error"));
      assert.ok(error);
      assert.match(await $("#"+error).innerText(),/最小|有效|范围|输入/);
      await shot("amount-error");
    }
  },"dialogs");
  const {p,$,ctx,goto,click,wait,shot}=await page();
  await goto("equity.html");
  for(const [variant,sel] of [["equity-cards","#hero-slot-0"],["equity-history","#history-open"]]){
    await click(sel);await inspect({p,shot,variant,trigger:$(sel)});
  }
  await click("#mode-range");await $("#range-kind").selectOption("weighted");
  await click("#matrix-range");await inspect({p,shot,variant:"equity-range",trigger:$("#matrix-range")});
  await goto("strategy/index.html");await wait("#gto-board button");await click("#gto-board button");
  await inspect({p,shot,variant:"river-cards",trigger:$("#gto-board button")});
  await ctx.close();
}).catch(e=>{console.error(e);process.exitCode=1;});
