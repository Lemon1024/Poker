"use strict";
const {test}=require("./ui-v25-harness.cjs");
const walk=require("./ui-v25-walk.cjs");
const mode=process.argv[2]||"keyboard";
const viewports={
  narrow:{width:320,height:568},
  landscape:{width:740,height:360},
  wide:{width:1366,height:768}
};
const selector='button, a[href], input:not([type="hidden"]), select, textarea, summary, [role=button], [role=radio], [role=tab]';
test(mode,async h=>{
  const vp=viewports[mode];
  await walk({...h,page:()=>h.page(vp?{viewport:vp,deviceScaleFactor:2}:undefined)},async({p,$,report,check,shot,ctx,id,variant,sel})=>{
    const result={id,variant,viewport:p.viewportSize()};
    report.observations.push(result);
    if(vp){
      result.zoom={method:"reduced CSS viewport at DPR 2, then double computed text sizes",deviceScaleFactor:2};
      result.testContent=await p.evaluate(({id,variant})=>{
        const fixtures={
          P02:[["#preflop-reason","Training Reference With A Very Long English Source Title and Detailed Applicability Notes"]],
          P08:[["#feedback table tbody tr:first-child td:nth-last-child(2)","−123456.789 BB"],
            ["#feedback table tbody tr:last-child td:nth-last-child(2)","+987654.321 BB"]],
          P12:[[".battle-settlement-net","本手 +9,876,543,210 筹码"]]
        };
        const applied=[];
        for(const [selector,text] of fixtures[id]??[]){
          const n=document.querySelector(selector);
          if(n){n.dataset.layoutOriginal=n.textContent;n.textContent=text;applied.push({selector,text});}
        }
        return applied;
      },{id,variant});
      const geometry=()=>p.evaluate(()=>({
        width:innerWidth,pageWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,
        overflow:[...document.querySelectorAll('h1,h2,h3,button,summary,dd,td,th,.note,#preflop-reason,output,[role=status]')]
          .filter(n=>n.checkVisibility()&&n.clientWidth>0&&n.scrollWidth>n.clientWidth+2)
          .map(n=>({text:n.innerText.slice(0,70),className:n.className,width:n.clientWidth,scroll:n.scrollWidth})).slice(0,30)
      }));
      result.normal=await geometry();
      check(result.normal.pageWidth<=result.normal.width+1&&result.normal.overflow.length===0,{id,variant,...result.normal});
      await p.evaluate(()=>{
        const changed=[...document.querySelectorAll("body, body *")].filter(n=>n instanceof HTMLElement&&n.checkVisibility());
        const sizes=changed.map(n=>[n,n.style.getPropertyValue("font-size"),n.style.getPropertyPriority("font-size"),parseFloat(getComputedStyle(n).fontSize)]);
        window.restoreTestFonts=()=>{for(const [n,v,priority] of sizes)n.style.setProperty("font-size",v,priority);};
        for(const [n,,,size] of sizes)n.style.setProperty("font-size",size*2+"px","important");
      });
      result.text200=await geometry();
      check(result.text200.pageWidth<=result.text200.width+1&&result.text200.overflow.length===0,{id,variant,text200:result.text200});
      result.shot=await shot(id+(variant?"-"+variant:"")+"-200");
      await p.evaluate(()=>{
        window.restoreTestFonts();delete window.restoreTestFonts;
        for(const n of document.querySelectorAll("[data-layout-original]")){
          n.textContent=n.dataset.layoutOriginal;delete n.dataset.layoutOriginal;
        }
      });
    }else if(mode==="ax"){
      const session=await ctx.newCDPSession(p);
      const tree=await session.send("Accessibility.getFullAXTree");
      result.nodes=tree.nodes.filter(n=>!n.ignored&&/^(button|link|textbox|radio|slider|spinbutton|combobox|dialog|status|alert|grid|gridcell|main|heading|DisclosureTriangle)$/.test(n.role?.value))
        .map(n=>({role:n.role.value,name:n.name?.value,description:n.description?.value,props:Object.fromEntries((n.properties||[]).filter(x=>["expanded","selected","checked","pressed","disabled","busy","live","modal","focusable"].includes(x.name)).map(x=>[x.name,x.value.value]))}));
      await session.detach();
      check(result.nodes.some(n=>n.role==="main"||n.role==="dialog"&&n.props.modal),{id,variant,missing:"main or modal dialog"});
      for(const n of result.nodes.filter(n=>/^(button|link|textbox|radio|slider|spinbutton|combobox|dialog|DisclosureTriangle)$/.test(n.role)))check(!!n.name,{id,variant,unnamed:n});
      if(id==="P02")check(result.nodes.filter(n=>n.role==="gridcell"&&n.props.selected===true).length===1,{id,variant,missing:"唯一选中的手牌"});
      if(id==="P07"||id==="P09"){
        const primary=result.nodes.filter(n=>["heading","button","spinbutton"].includes(n.role));
        check(primary.every(n=>!/标准答案|EV 损失|推荐动作|频率相似度/.test((n.name||"")+" "+(n.description||""))),{id,variant,answerBeforeSubmission:primary});
      }
      if(id==="P09")check(result.nodes.some(n=>n.role==="button"&&n.props.disabled===true&&/提交/.test(n.name)),{id,missing:"提交的禁用语义"});
      if(variant==="confirm"||variant==="avatar")check(result.nodes.some(n=>n.role==="dialog"&&n.props.modal===true),{id,variant,missing:"模态框语义"});
    }else if(mode==="hits"){
      result.controls=await p.evaluate(selector=>{
        const open=document.querySelector("dialog[open]");
        const nodes=[...document.querySelectorAll(selector)].filter(n=>n.getClientRects().length&&n.checkVisibility()&&!n.closest("[inert],[aria-hidden=true]")&&(!open||open.contains(n)));
        const controls=[];
        for(const n of nodes){
          const target=/^(radio|checkbox)$/.test(n.type)&&n.labels?.length?n.labels[0]:n;
          if(!target.checkVisibility()||n.matches(".preflop-cell"))continue;
          target.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
          const r=target.getBoundingClientRect();
          const points=[[.12,.5],[.5,.12],[.5,.5],[.5,.88],[.88,.5]];
          const blocked=points.map(([x,y])=>document.elementFromPoint(r.left+r.width*x,r.top+r.height*y)).map(hit=>hit&&target.contains(hit)?null:hit?.id||hit?.className?.toString()||"outside");
          controls.push({id:n.id,className:n.className,role:n.getAttribute("role")||n.tagName,name:n.getAttribute("aria-label")||target.innerText.trim().slice(0,55),width:r.width,height:r.height,disabled:n.matches(":disabled,[aria-disabled=true]"),blocked});
        }
        return controls;
      },selector);
      for(const c of result.controls)check(c.width>=43.99&&c.height>=43.99&&c.blocked.every(x=>x===null),{page:id,variant,...c});
    }else if(mode==="keyboard"){
      result.focus=await p.evaluate(()=>({id:document.activeElement.id||null,tag:document.activeElement.tagName}));
    }
    if(!result.shot){await $(sel).scrollIntoViewIfNeeded();result.shot=await shot(id+(variant?"-"+variant:""));}
  },mode);
  h.check(new Set(h.report.observations.map(x=>x.id)).size===15,"覆盖 P01 至 P15");
}).catch(e=>{console.error(e);process.exitCode=1;});
