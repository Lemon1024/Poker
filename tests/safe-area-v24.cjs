const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const assert=require("node:assert/strict"),path=require("node:path"),{pathToFileURL}=require("node:url");
(async()=>{
  const b=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  try{
    const p=await b.newPage({offline:true,isMobile:true}),c=await p.context().newCDPSession(p);
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    for(const [width,height] of [[320,640],[360,740],[390,844],[412,915],[740,360]]){
      await p.setViewportSize({width,height});
      const insets={top:width>height?0:36,bottom:28,left:width>height?48:0,right:width>height?28:0};
      await c.send("Emulation.setSafeAreaInsetsOverride",{insets});
      await p.goto(pathToFileURL(path.resolve("full-backup.html")).href);
      await p.locator("#export").waitFor();
      const result=await p.evaluate(async()=>{
        const s=getComputedStyle(document.querySelector("main")),buttons=[];
        for(const el of document.querySelectorAll("#back,#export,#file,#mode")){
          el.scrollIntoView({block:"center"});await new Promise(r=>requestAnimationFrame(r));
          const b=el.getBoundingClientRect();
          buttons.push({id:el.id,x:b.x,right:b.right,y:b.y,bottom:b.bottom,
            hit:el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))});
        }
        return {buttons,width:document.documentElement.scrollWidth,top:parseFloat(s.paddingTop),bottom:parseFloat(s.paddingBottom)};
      });
      console.log(JSON.stringify({width,height,insets,result}));
      assert(result.width<=width&&result.top>=insets.top+18&&result.bottom>=insets.bottom+36);
      assert(result.buttons.length>=3&&result.buttons.every(r=>r.hit&&r.x>=insets.left&&r.right<=width-insets.right&&r.y>=insets.top&&r.bottom<=height-insets.bottom));
    }
    assert.deepEqual(errors,[]);
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
