const assert = require('node:assert/strict');
const test = require('node:test');
const profile = require('../web/player-profile.js');

test('profile names persist as visible text without changing other storage', () => {
  const values = new Map([['river-notes.training.v1','old data']]);
  const storage = {getItem:key => values.get(key), setItem:(key,value) => values.set(key,value)};
  assert.deepEqual(profile.read(storage), {name:'牌友', available:true});
  assert.equal(profile.save('  <b>青竹</b>  ', storage), '<b>青竹</b>');
  assert.deepEqual(profile.read(storage), {name:'<b>青竹</b>', available:true});
  assert.equal(values.get('river-notes.training.v1'), 'old data');
});

test('profile accepts sixteen visible groups and rejects hidden or multiline names', () => {
  assert.equal(profile.validate('👩‍💻'.repeat(16)), '👩‍💻'.repeat(16));
  for (const name of [' ', '牌'.repeat(17), '行\n末', '尾\n', '\u200b', '\u202e青竹']) {
    assert.throws(() => profile.validate(name), /有效字符/);
  }
});

test('unavailable preferences have a recoverable fallback', () => {
  const storage = {getItem() { throw Error('denied'); }};
  assert.deepEqual(profile.read(storage), {name:'牌友', available:false});
  assert.throws(() => profile.save('测试',storage), /保存/);
});

test("offline avatar whitelist preserves v10 names, unrelated keys and the last good choice",()=>{
  const map=new Map([[profile.key,"小河"],["wallet","200"]]);
  const store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  assert.equal(profile.readAvatar(store),"hero");
  assert.equal(profile.avatarKey,"river-notes.player-avatar.v1");
  assert.ok(Object.keys(profile.avatars).length>=9);
  for(const id of Object.keys(profile.avatars)){
    profile.saveAvatar(id,store);
    assert.equal(profile.readAvatar(store),id);
    assert.match(profile.avatarSrc(id,"../"),/^\.\.\/(battle\/)?assets\/(profile\/)?avatars\/[a-z]+\.webp$/);
  }
  for(const bad of ["__proto__","constructor","../bad","https://example.org",null,["ace"]]){
    assert.throws(()=>profile.saveAvatar(bad,store));
    assert.equal(profile.avatarSrc(bad),"battle/assets/avatars/hero.webp");
  }
  profile.saveAvatar("ace",store);
  assert.throws(()=>profile.saveAvatar("hero",{setItem(){throw Error("quota");}}),/保存/);
  assert.equal(profile.readAvatar(store),"ace");
  assert.equal(profile.readAvatar({getItem(){throw Error("denied")}}),"hero");
  map.set(profile.avatarKey,"broken");
  assert.equal(profile.readAvatar(store),"hero");
  assert.deepEqual(profile.read(store),{name:"小河",available:true});
  assert.equal(map.get("wallet"),"200");
});

test("Android avatar requires native commit before success and keeps injected storage independent",()=>{
  const previous=globalThis.RiverHistory;
  let saved="hero",writable=false;
  globalThis.RiverHistory={readAvatar:()=>saved,writeAvatar:id=>{if(writable)saved=id;return writable;}};
  try{
    assert.throws(()=>profile.saveAvatar("ace"),/未保存/);
    assert.equal(profile.readAvatar(),"hero");
    writable=true;
    assert.equal(profile.saveAvatar("moon"),"moon");
    assert.equal(profile.readAvatar(),"moon");
    assert.equal(profile.readAvatar({getItem:()=>"star"}),"star");
    assert.throws(()=>profile.saveAvatar("../escape"));
    assert.equal(saved,"moon");
    saved="invalid";
    assert.equal(profile.readAvatar(),"hero");
  }finally{if(previous===undefined)delete globalThis.RiverHistory;else globalThis.RiverHistory=previous;}
});
