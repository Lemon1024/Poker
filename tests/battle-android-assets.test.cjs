const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
test("Android WebView can serve every script in both offline battle entry points",()=>{
  const read=file=>fs.readFileSync(path.resolve(__dirname,"..",file),"utf8");
  const host=read("android/src/org/rivernotes/poker/MainActivity.java");
  const denied=[];
  for(const entry of ["index.html","battle/index.html"]){
    const scripts=[...read(entry).matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)];
    assert.ok(scripts.length>0);
    for(const [,src] of scripts){
      const file=path.posix.resolve("/",path.posix.dirname(entry),src);
      assert.ok(read(file.slice(1)).length>0);
      const branch=host.split('case "' + file + '":')[1]?.split("break;")[0];
      if(!branch?.includes('mime = "application/javascript"'))denied.push(file);
    }
  }
  assert.deepEqual([...new Set(denied)],[]);
});
