"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");
const hands=require("../preflop/ranges").hands;
test("picker",async({page,report})=>{
  const {p,$,goto,wait,shot}=await page({viewport:{width:320,height:568},hasTouch:true});
  await goto("preflop/index.html");await wait(".preflop-cell");
  await $("#hand-chooser summary").tap();
  const search=p.getByRole("searchbox",{name:"搜索手牌"});
  assert.equal(await search.count(),1,"C19 missing from teaching page");
  const choices=p.locator("#hand-options button");
  assert.deepEqual(await choices.allTextContents(),hands);
  await shot("chooser");
  for(const [i,hand] of hands.entries()){
    const option=choices.nth(i);
    await option.tap();
    const result=await option.evaluate(n=>{
      const r=n.getBoundingClientRect();
      return {hand:n.textContent,w:r.width,h:r.height,pressed:n.getAttribute("aria-pressed"),
        matrix:document.querySelector(".preflop-cell[aria-selected=true]").dataset.hand,
        detail:document.querySelector("#preflop-summary").textContent,
        hit:[.12,.5,.88].every(x=>[.12,.5,.88].every(y=>n.contains(document.elementFromPoint(r.x+x*r.width,r.y+y*r.height))))};
    });
    report.observations.push(result);
    assert.ok(result.hit&&result.w>=44&&result.h>=44&&result.pressed==="true"&&
      result.matrix===hand&&result.detail.startsWith(hand),JSON.stringify(result));
  }
  await search.fill("xx");assert.equal(await p.locator("#hand-options button:visible").count(),0);
  assert.match(await $("#hand-count").innerText(),/没有/);
  await search.fill("ak");assert.deepEqual(await p.locator("#hand-options button:visible").allTextContents(),["AKs","AKo"]);
  await search.fill("");await $("#hand-chooser summary").tap();
  for(const i of [0,12,156,168]){
    await p.locator(".preflop-cell").nth(i).tap();
    assert.equal(await choices.nth(i).getAttribute("aria-pressed"),"true");
  }
}).catch(e=>{console.error(e);process.exitCode=1});
