(()=>{
  "use strict";
  const $=id=>document.getElementById(id),A=FullStorage;
  const names={battle:"对战账本",scenarioTraining:"场景特训",preflopTraining:"翻前教学",
    profile:"个人资料",preferences:"使用偏好",research:"研究数据"};
  let plan,file,choices={},busy=false;
  function message(s){$("status").textContent=s;}
  function state(){
    const pending=A.pending();
    $("normal").hidden=$("back").hidden=pending;$("recovery").hidden=!pending;
    for(const el of document.querySelectorAll("input,select,button"))el.disabled=busy;
    $("apply").disabled=busy||!plan||!!plan.blocked.length;
  }
  async function work(text,fn){
    if(busy)return;
    busy=true;state();message(text);
    try{await fn();}
    catch(e){message("操作未完成。"+e.message);$("status").scrollIntoView({block:"nearest"});}
    finally{busy=false;state();}
  }
  function invalidate(){plan=null;$("preview").hidden=true;}
  $("export").onclick=()=>work("正在读取各模块并核对账本…",async()=>{
    $("coverage").textContent="";
    const {file,counts,localOnly}=await A.exportFile();
    const name="poker-full-"+Date.now()+".json";
    $("coverage").textContent=Object.entries(counts).map(([k,v])=>names[k]+" "+v).join(" · ");
    if(globalThis.PokerFiles){
      await new Promise((resolve,reject)=>{
        window.onPokerExport=ok=>{delete window.onPokerExport;ok?resolve():reject(Error("保存已取消或写入失败"));};
        PokerFiles.exportFull(file,name);
      });
    }else{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([file],{type:"application/json"}));
      link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    }
    message((localOnly?"对战模块不完整，续局仅限本机。":"")+(globalThis.PokerFiles?"已写入 ":"已发起下载 ")+name);
  });
  async function show(){
    invalidate();
    if(!file){message("请选择文件。");return;}
    const mode=$("mode").value;
    plan=await A.preview(file,mode,choices);
    $("date").textContent=new Date(plan.createdAt).toLocaleString()+" · "+plan.source.platform+" "+plan.source.appVersion;
    $("counts").replaceChildren();
    for(const [key,r] of Object.entries(plan.rows)){
      const row=document.createElement("p"),title=document.createElement("strong");
      title.textContent=names[key]+"　文件 "+r.incoming+" / 本机 "+r.local;
      row.append(title,"新增 "+r.added+" · 冲突 "+r.conflicts+" · "+(mode==="merge"?"跳过 ":"相同 ")+r.skipped);
      $("counts").append(row);
    }
    $("policy").textContent=mode==="merge"?"同编号记录优先保留本机内容。分叉时只保留选定的账户主线或冲突轮次，两个钱包不会相加。":"本机独有的数据也将被替换。";
    $("choices").replaceChildren();
    for(const key of new Set([...plan.blocked,...Object.keys(choices)])){
      const label=document.createElement("label"),select=document.createElement("select");
      label.append(names[key]+"存在分叉，请选择保留哪一份",select);
      select.add(new Option("请选择",""));select.add(new Option("保留本机","local"));
      select.add(new Option("采用备份","incoming"));select.value=choices[key]||"";
      select.onchange=()=>work("重新核对冲突…",async()=>{choices[key]=select.value;await show();});
      $("choices").append(label);
    }
    $("preview").hidden=false;
    message(plan.blocked.length?"已暂停，需先选择冲突主线。":"校验通过，请核对下方预览。尚未写入。");
  }
  $("file").onchange=()=>work("正在校验备份文件…",async()=>{
    file=null;choices={};invalidate();
    const f=$("file").files[0];
    if(!f||f.size>FullBackup.limit)throw Error("请选择 32 MiB 以内的 JSON 文件。");
    file=await f.text();await show();
  });
  $("mode").onchange=()=>work("正在重新预览…",async()=>{
    choices={};$("warning").hidden=$("mode").value!=="replace";await show();
  });
  $("apply").onclick=()=>work("正在保存回滚快照…",async()=>{
    if(!plan||plan.blocked.length)throw Error("请先完成预览");
    if(plan.mode==="replace"&&(!confirm("会替换本机钱包与牌局进度。继续吗？")||
      !confirm("再次确认完整替换所有模块？本机独有的记录也会被替换。"))){message("已取消，未写入。");return;}
    await A.commit(plan);invalidate();$("file").value="";file=null;
    message("恢复完成，已重新读取并核对所有模块。");$("status").scrollIntoView();
  });
  for(const id of ["rollback","resume"])$(id).onclick=()=>work("正在核对恢复日志…",async()=>{
    await A.recover(id==="resume");invalidate();message(id==="resume"?"恢复完成，回读一致。":"已回滚，回读一致。");
  });
  try{state();message(A.pending()?"请先处理上次中断的恢复。":"仅在本机处理，文件不会上传。");}
  catch{message("无法访问本地存储，请检查浏览器权限。");}
})();
