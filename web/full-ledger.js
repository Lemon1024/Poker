/* Validate the portable ledger without dealing, replaying private cards or running AI. */
const FullLedger=(()=>{
  "use strict";
  const S=typeof module==="object"?require("../battle/session.js"):BattleSession;
  const check=(ok,field)=>{if(!ok)throw Error("对战账本校验失败 · "+field);};
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const key=r=>[r.roomId,r.size,r.mode].join("/");
  function index(rows,field="id"){
    check(Array.isArray(rows),field);
    const map=new Map();
    for(const row of rows){
      const id=row?.[field];
      check(typeof id==="string"&&id&&!map.has(id),"重复或缺失 "+field);
      map.set(id,row);
    }
    return map;
  }
  function publicOnly(value,path=""){
    if(!value || typeof value!=="object")return;
    for(const [k,v] of Object.entries(value)){
      check(!/^(seed|deck|burns|dealRngState|dealRng|botRng|rngState|__proto__|constructor|prototype)$/i.test(k),"非法私密字段");
      if(k==="hole"){
        const authorized=/^\/hands\/\d+(?:\/shown\/\d+|\/decisions\/\d+\/view(?:\/players\/0)?)?$/.test(path)||
          /^\/account\/session\/hand(?:\/players\/0)?$/.test(path)||/^\/events\/\d+\/players\/\d+$/.test(path);
        check(authorized&&Array.isArray(v)&&v.length===2,"未授权的底牌字段");
        cards(v);
      }
      check(!k.includes("/"),"非法字段名");
      publicOnly(v,path+"/"+k);
    }
  }
  function cards(list){
    check(list.every(c=>Number.isInteger(c)&&c>=0&&c<52)&&new Set(list).size===list.length,"牌面冲突");
  }
  function history(r) {
    check(r.hole.length===2 && r.startStacks.length===r.size && r.startStacks.every(nat) &&
      r.history.length>=2 && [0,3,4,5].includes(r.board.length),"历史");
    const folded=new Set(r.history.filter(x=>x.type==="fold").map(x=>x.seat));
    const shown=index(r.shown.map(p=>({id:String(p.seat)})));
    const known=[...r.hole,...r.board];
    for(const p of r.shown) {
      check(r.showdown && r.startStacks[p.seat]>0 && !folded.has(p.seat) && p.hole.length===2,"未公开的底牌");
      if(p.seat===0)check(p.hole.every((c,i)=>c===r.hole[i]),"自己的底牌");
      else known.push(...p.hole);
    }
    const live=r.startStacks.flatMap((n,i)=>n&&!folded.has(i)?[i]:[]);
    check(r.showdown===(live.length>1) && shown.size===(r.showdown?live.length:0),"摊牌");
    cards(known);
    for(const d of r.decisions)check(d.view.seat===0 && d.view.id===r.id &&
      d.view.players.length===r.size && d.view.players.every((p,i)=>p.seat===i&&(i===0||!("hole" in p)))&&
      [d.view.hole,d.view.players[0].hole].every(pair=>pair?.length===2&&pair.every((c,i)=>c===r.hole[i]))&&
      d.view.board.every((c,i)=>c===r.board[i]),"复盘视角");
    for(const row of r.botBases||[])check(r.mode==="training"&&shown.has(String(r.history[row.index]?.seat)),"决策解释权限");
    check(!r.players&&nat(r.at),"历史包含私有座位或缺少时间");
  }
  function counters(s){
    const o=s?.opponents;
    if(o==null)return;
    check(o.schema===1&&o.id===s.id&&nat(o.hands)&&o.hands<=s.number&&o.seats.length===s.size,"画像会话");
    o.seats.forEach((seat,i)=>{
      check(seat.key===(s.roster[i]?i+"/"+s.roster[i].name:"hero"),"画像座位");
      for(const group of ["stats","riverR2"]){
        if(group==="riverR2"&&!seat.riverR2)continue;
        const keys=group==="stats"?["vpip","pfr","threeBet","foldSteal","foldFlop","foldTurn","foldRiver","wtsd","checkRaise","aggression"]:
          ["bet","raise","shownBluff","missedDraw","shownValue","foldToBet","small","medium","large"];
        for(const k of keys){
          const v=seat[group][k];
          check(v&&nat(v.numerator)&&nat(v.denominator)&&v.numerator<=v.denominator&&v.denominator<=2048&&
            (group==="riverR2"||nat(v.lastUpdated)&&v.lastUpdated<=o.hands),"画像统计");
        }
      }
    });
  }
  function receipt(r,e,c,settled,stack){
    check(S.settledRecord(r,settled)&&S.hasHidden(r)&&c.payload.handId===r.id&&
      e.roomId===r.roomId&&e.version>r.version&&e.before===stack,"查看凭证");
    const {feeBB,feeChips}=S.revealPrice(r.roomId);
    check(e.feeBB===feeBB&&e.feeChips===feeChips&&nat(e.after)&&e.after===stack-feeChips,"查看费用");
    const seats=r.startStacks.flatMap((n,i)=>n?[i]:[]);
    check(e.players.length===seats.length,"已购座位");
    const all=[...r.board];
    e.players.forEach((p,i)=>{
      const known=p.seat===0?r.hole:r.shown.find(q=>q.seat===p.seat)?.hole;
      check(p.seat===seats[i]&&p.hole.length===2&&typeof p.folded==="boolean"&&typeof p.allIn==="boolean"&&
        (!known || p.hole.every((x,j)=>x===known[j])),"已购手牌");
      all.push(...p.hole);
    });
    cards(all);
  }

  function validate(data){
    const {account:a,commands,events,hands,learning}=data;
    if(!a){check(a===null&&[commands,events,hands,learning].every(x=>Array.isArray(x)&&!x.length),"缺少账户");return;}
    S.check(a);
    counters(a.session);
    const log=index(events),records=index(hands),marks=index(learning);
    index(commands,"commandId");
    check(commands.length===a.version && hands.length===a.hands,"累计记录");
    for(const mark of marks.values())check(records.get(mark.id)?.version===mark.version && nat(mark.version),"复练标记");
    const initial=log.get("initial");
    check(initial?.type==="initialGrant"&&initial.version===0&&initial.amount===S.initial().grants&&
      nat(initial.at)&&!initial.commandId&&!initial.players,"初始发放");
    const consumed=new Set(["initial"]),totals=new Map();
    let wallet=initial.amount,grants=wallet,stack=0,table=null,hand=null,revision=null,number=0;
    let last=null,broke=null,open=false,leaving=false,active=null,highest=1;
    const ordered=commands.slice().sort((x,y)=>x.version-y.version);
    for(const [i,row] of ordered.entries()){
      const c=JSON.parse(row.encoded),cid=c.commandId;
      publicOnly(c);
      check(cid===row.commandId&&i===c.version&&row.version===i+1&&c.sessionId===(table?.id??null)&&
        c.handId===hand&&c.handVersion===revision,"命令版本或引用");
      const take=(type,id,ref=hand)=>{
        const e=log.get(id);
        check(!consumed.has(id)&&e?.type===type&&e.commandId===cid&&e.version===row.version&&
          e.sessionId===table?.id&&e.handId===ref&&nat(e.at),"事件 "+type);
        if(type!=="revealAll")check(!e.players,"非购买事件含底牌");
        consumed.add(id);
        return e;
      };
      function cashout(){
        check(!open&&take("cashout","cashout:"+table.id).amount===stack,"退桌");
        wallet+=stack;stack=0;table=null;hand=revision=null;leaving=false;
      }
      function bankruptcy(){
        if(!wallet&&!stack){
          broke="bankrupt:"+last;
          take("bankruptcy",broke,last);
        }
      }
      switch(c.type){
        case "enter":{
          check(!table&&[6,9].includes(c.payload.size)&&["training","challenge"].includes(c.payload.mode),"开桌");
          table={...c.payload,id:"s:"+cid};number=0;
          stack=S.buyIn(table.roomId,wallet);
          check(stack>0&&take("buyIn","buyIn:"+table.id).amount===stack,"买入");
          wallet-=stack;highest=Math.max(highest,table.roomId);break;
        }
        case "start":
          check(!open&&table&&stack>0,"发牌");
          hand=table.id+":h:"+(++number);open=true;revision=0;
          take("deal","deal:"+hand);break;
        case "act":case "bot":{
          const e=take("action","action:"+cid);
          check(open&&e.handVersion===++revision && (e.actor===0)===(c.type==="act"),"行动");
          const record=records.get(hand),history=record?.history??a.session?.hand?.history;
          const action=history?.[revision+1],intent=e.action;
          check(action?.seat===e.actor&&(e.actor!==0||c.payload.action.type===intent.type&&
            c.payload.action.raiseTo===intent.raiseTo),"行动命令");
          if(intent.type==="allin"){
            const starting=record?.startStacks[e.actor]??a.session.stacks[e.actor];
            const paid=history.slice(0,revision+2).reduce((n,r)=>n+(r.seat===e.actor?r.amount:0),0);
            check(["raise","call"].includes(action.type)&&paid===starting,"全下投入");
          }else check(action.type===(intent.type==="bet"?"raise":intent.type)&&
            action.raiseTo===intent.raiseTo,"行动历史");
          break;
        }
        case "topUp":case "rebuy":{
          check(table&&!open&&(c.type==="rebuy")===(stack===0),"补码");
          const amount=stack?Math.min(wallet,S.rooms[table.roomId-1].cap-stack):S.buyIn(table.roomId,wallet);
          hand=revision=null;
          check(amount>0&&take(c.type,c.type+":"+cid).amount===amount,"补码金额");
          wallet-=amount;stack+=amount;break;
        }
        case "leave":
          if(open){take("leaveRequested","leaveRequested:"+table.id);leaving=true;}
          else cashout();
          break;
        case "revealAll":{
          check(!open&&last===table.id+":h:"+number,"购买目标");
          hand=revision=null;
          const e=take("revealAll","revealAll:"+last,last);
          receipt(records.get(last),e,c,log.get("settled:"+last),stack);
          stack=e.after;totals.get(key(table)).paid+=e.feeChips;bankruptcy();break;
        }
        case "claim":{
          const e=take("relief","relief:"+broke);
          check(broke&&e.bankruptcy===broke&&e.amount===S.initial().grants&&!wallet&&!stack,"破产补给");
          grants+=e.amount;wallet=e.amount;broke=null;break;
        }
        default:throw Error("未知对战命令");
      }
      const r=open&&records.get(hand);
      if(r&&r.version===row.version){
        const e=take("settled","settled:"+hand);
        check(r.sessionId===table.id&&r.number===number&&key(r)===key(table)&&r.bb===S.rooms[r.roomId-1].bb&&
          r.startStacks[0]===stack&&r.history.length===revision+2&&nat(r.stack)&&r.stack===stack+r.net&&
          r.net===e.net&&r.stack===e.stack,"结算引用");
        history(r);
        const group=totals.get(key(r))||{hands:0,net:0,paid:0,bbNet:0};
        group.hands++;group.net+=r.net;group.bbNet+=r.net/r.bb;
        totals.set(key(r),group);
        stack=r.stack;last=hand;open=false;
        check(r.cashout===(leaving?stack:null)&&r.wallet===wallet+(leaving?stack:0),"结算余额");
        if(leaving){
          cashout();
          if(!wallet){
            broke="bankrupt:"+last;
            const e=log.get(broke);
            check(e?.type==="bankruptcy"&&e.sessionId===r.sessionId&&e.handId===last&&
              e.commandId===cid&&e.version===row.version&&nat(e.at)&&!e.players,"退桌破产");
            consumed.add(broke);
          }
        }else bankruptcy();
      }
      highest=Math.max(highest,...S.eligibility(wallet));
    }
    check(consumed.size===events.length&&last===a.lastHandId&&broke===a.bankruptcy&&wallet===a.wallet&&
      grants===a.grants&&stack===(a.session?.stacks[0]??0)&&highest===a.highestRoom,"末态");
    if(table)check(a.session?.id===table.id&&a.session.number===number&&key(a.session)===key(table)&&
      a.session.leavePending===leaving&&(a.session.hand?.id??null)===hand&&
      (a.session.hand?.version??null)===revision&&!!(a.session.hand&&!a.session.hand.finished)===open,"当前会话");
    else check(!a.session,"退桌后仍有会话");
    for(const row of a.stats){
      const g=totals.get(key(row));
      check(g&&g.hands===row.hands&&g.net===row.net&&g.bbNet===row.bbNet&&g.paid===(row.revealSpend??0),"分组统计");
    }
  }

  // Private hand state never goes into portable JSON. A random reference can resume
  // the exact session only where its local structured-clone snapshot still exists.
  function pack(data,token=null){
    validate(data);
    const a=data.account,s=a?.session;
    const result={account:a,commands:data.commands,events:data.events,hands:data.hands,learning:data.learning};
    if(s){
      check(typeof token==="string"&&token,"本机续局凭据");
      const session=S.project(a).session;
      result.account={...a,session:{...session,stacks:s.stacks,opponents:s.opponents??null}};
      result.localSession=token;
    }
    publicOnly(result);
    return result;
  }
  function unpack(data,privateSession){
    publicOnly(data);
    if(data.account?.session){
      check(privateSession&&data.localSession,"缺少本机私有续局快照。请在原设备完成本手并退桌后重新导出。");
      const restored={...data,account:{...data.account,session:privateSession}};
      delete restored.localSession;
      const view=pack(restored,data.localSession).account.session;
      check(JSON.stringify(view)===JSON.stringify(data.account.session),"会话摘要不匹配");
      return restored;
    }
    check(!data.localSession,"多余的续局凭据");
    validate(data);
    return data;
  }
  return {pack,unpack,validate};
})();
if(typeof module==="object")module.exports=FullLedger;
