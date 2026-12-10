const {run,fixture,assert}=require("./product-browser-lib.cjs");
run(async({open,report})=>{
  const p=await open(360,740);
  await p.addInitScript(()=>{
    for(const key of ["AudioContext","webkitAudioContext","speechSynthesis","SpeechSynthesisUtterance"])
      Object.defineProperty(window,key,{value:undefined,configurable:true});
  });
  await fixture(p,6);
  const line=await p.evaluate(()=>{
    if(window.AudioContext||window.speechSynthesis)throw Error("missing API test not active");
    const lines=[],audio=BattleAudio.create({host:window,caption:t=>lines.push(t)});
    const session={id:"text",mode:"training",roster:[null,{role:"松凶型",name:"甲"}]};
    audio.unlock();
    audio.committed({type:"bot",before:{version:0,session},after:{version:1,session},
      sequence:{version:1,key:"one",steps:[{kind:"all-in",actions:[{seat:1,handId:"one",actionType:"all-in"}]}]}})();
    return lines[0];
  });
  assert.match(line,/全下/);
  await p.getByRole("button",{name:"下一手",exact:true}).click();
  await p.waitForFunction(async()=>{
    const db=await BattleStore.open();
    try{return (await db.read()).session.number===2;}finally{db.close();}
  });
  report.checks.at(-1).fallback={caption:line,nextHand:true};
}).catch(e=>{console.error(e);process.exitCode=1;});
