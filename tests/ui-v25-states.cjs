"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");
const walk=require("./ui-v25-walk.cjs");

const screens={
  P01:{C01:"main",C02:"header",C03:"[data-product-nav] [aria-current=page]",C04:"#entry-train",C10:".home-resume"},
  P02:{C05:"[data-mode][aria-pressed=true]",C18:".preflop-cell[aria-selected=true]",C19:"#hand-chooser summary"},
  P03:{C06:".product-link",C08:"#profile-avatar-edit",C28:"#profile-avatar",C29:".product-panel summary"},
  "P03-saved":{C26:"#profile-save-status"},
  "P03-avatar":{C25:"#avatar-dialog[open]",C28:"#avatar-options [aria-pressed=true]"},
  P04:{C07:"#training-scenarios"},
  P05:{C11:"a[data-category=SRP]"},
  P06:{C05:"[data-mode][aria-checked=true]",C09:"#unit .note"},
  P07:{C12:".board",C13:".felt .heading",C16:".dock [data-move]",C29:".line summary"},
  P08:{C17:"#feedback table",C21:"#feedback"},
  P09:{C20:"#total",C24:".freq input[type=number]",C07:"#submit"},
  P11:{C14:".battle-seat-button",C15:"[data-testid=battle-seat-stack]",C30:".battle-table-stage"},
  "P11-amount":{C24:"[data-testid=battle-raise-input]"},
  "P11-confirm":{C25:"dialog[open]"},
  P12:{C22:".battle-settlement-headline"},
  P13:{C17:"main table"},
  P14:{C22:"#summary"},
  P15:{C23:".review-item"}
};

test("states",async h=>{
  await walk(h,async({p,$,id,variant,check,report,shot})=>{
    const key=id+(variant?"-"+variant:""),entries=screens[key];
    if(!entries)return;
    const observations=[];
    for(const [component,selector] of Object.entries(entries)){
      const target=$(selector);
      await target.waitFor();
      const state=await target.evaluate(n=>({
        text:n.getAttribute("aria-label")||n.innerText?.trim().slice(0,220)||n.alt,
        attrs:Object.fromEntries([...n.attributes].filter(a=>/^(aria-|role$|open$|disabled$)/.test(a.name)).map(a=>[a.name,a.value])),
        expanded:n.closest("details")?.open,
        disabled:n.matches(":disabled"),
        visible:n.checkVisibility()
      }));
      check(state.visible,{id,variant,component,selector,state});
      observations.push({component,selector,state});
    }
    if(key==="P01"){
      const link=$("#entry-train");
      const read=()=>link.evaluate(n=>{
        const s=getComputedStyle(n);
        return {hover:n.matches(":hover"),pressed:n.matches(":active"),focused:n.matches(":focus-visible"),
          background:s.backgroundColor,outline:s.outlineStyle};
      });
      await p.mouse.move(0,0);const normal=await read();
      await link.hover();const hover=await read();
      await p.mouse.down();const pressed=await read();await p.mouse.move(0,0);await p.mouse.up();
      await p.keyboard.press("Tab");
      for(let i=0;i<30&&!await link.evaluate(n=>n===document.activeElement);i++)await p.keyboard.press("Tab");
      const focus=await read();
      assert.ok(hover.hover&&hover.background!==normal.background);
      assert.ok(pressed.pressed&&pressed.background!==hover.background);
      assert.ok(focus.focused&&focus.outline!=="none");
      observations.push({component:"C04",normal,hover,pressed,focus});
    }
    if(key==="P09"){
      assert.ok(await $("#submit").isDisabled());
      assert.equal(await $("#total").getAttribute("role"),"status");
      assert.match(await $("#total").innerText(),/100/);
    }
    report.observations.push({id,variant,observations,shot:await shot(key)});
  },"states");
  const seen=new Set(h.report.observations.flatMap(r=>r.observations.map(c=>c.component)));
  assert.equal(seen.size,29);
  assert.equal(seen.has("C27"),false,"C27 uses the offline failure and storage retry scenarios.");
}).catch(e=>{console.error(e);process.exitCode=1;});
