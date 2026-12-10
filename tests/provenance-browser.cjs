const {run,fixture,assert}=require("./product-browser-lib.cjs");
run(async({open,report})=>{
  for(const version of ["v21","past-test",null]){
    const p=await open(320,640);
    await fixture(p,6);
    if(version!=="v21"){
      await p.evaluate(async version=>{
        const req=indexedDB.open("river-notes.battle");
        await new Promise((ok,no)=>{
          req.onerror=()=>no(req.error);
          req.onsuccess=()=>{
            const db=req.result,tx=db.transaction("hands","readwrite"),store=tx.objectStore("hands"),get=store.getAll();
            get.onsuccess=()=>{
              const row=get.result[0];
              for(const x of [row,...row.decisions]){
                if(version)x.strategyVersion=x.datasetVersion=version;
                else for(const key of ["strategyVersion","datasetVersion","datasetId","qualityStatus","sourceType","label"])delete x[key];
              }
              store.put(row);
            };
            tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>no(tx.error);
          };
        });
      },version);
      await p.reload();await p.getByRole("button",{name:"继续对局"}).click();
    }
    await p.getByRole("button",{name:"整手复盘"}).click();
    await p.locator(".battle-review-result").waitFor();
    const body=await p.locator("body").innerText();
    assert(body.includes(version?"项目启发式 · "+version+" · camp-battle / "+version:"旧记录未保存当时的策略来源"));
    if(version!=="v21")assert(!body.includes("camp-battle / v21"));
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    report.checks.at(-1).stored=version;
    await p.context().close();
  }
});
