const test = require("node:test");
const assert = require("node:assert/strict");
const Session = require("../battle/session.js");
const Config = require("../battle/config.js");

test("all six rooms play consecutive official hands at both table sizes in both modes",()=>{
  assert.deepEqual(Config.rooms.map(r=>r.name),["新手场","基础场","进阶场","挑战场","精英场","大师场"]);
  assert.deepEqual(Config.rooms.map(r=>[r.sb,r.bb,r.buyIn,r.cap]),[
    [1,2,200,200],[2,4,400,400],[5,10,1000,1000],[10,20,2000,2000],[25,50,5000,5000],[50,100,10000,10000]]);
  assert.deepEqual([Config.ante,Config.rake],[0,0]);
  for (const room of Config.rooms) for (const size of [6,9]) for (const mode of ["training","challenge"]) {
    const a=Session.initial();
    a.grants=a.wallet=room.buyIn*3;
    a.eligibleRooms=Session.eligibility(a.wallet);
    a.highestRoom=Math.max(...a.eligibleRooms);
    function run(type,payload={}) {
      return Session.apply(a,Session.command(Session.project(a),type,payload),{seeds:[33,4511+room.id,218]});
    }
    run("enter",{roomId:room.id,size,mode});
    const original=Session.project(a).session.roster;
    for(let n=0;n<3;n++) {
      if(!a.session.stacks[0])run("rebuy");
      const heroStart=a.session.stacks[0];run("start");
      assert.equal(a.session.hand.button,n);
      assert.equal(a.session.hand.players[0].startStack,heroStart);
      assert.equal(a.session.hand.bb,room.bb);
      while(!a.session.hand.finished) {
        const {actor,legal}=Session.project(a).session.hand;
        run(actor===0?"act":"bot",actor===0?{action:{type:legal.call?"call":"check"}}:{});
      }
      assert.equal(a.hands,n+1);
      assert.deepEqual(Session.project(a).session.roster,original);
    }
    run("leave");
    assert.equal(a.wallet,a.grants+a.net);
    assert.equal(a.stats.length,1);
    assert.deepEqual([a.stats[0].roomId,a.stats[0].size,a.stats[0].mode,a.stats[0].hands],[room.id,size,mode,3]);
  }
});
