/* Presentation only. The input is a committed public motion sequence, never the bot decision. */
const BattleAudio=(()=>{
  "use strict";
  const key="poker-battle-audio-v1";
  const defaults={enabled:true,effects:true,voice:true,captions:true,master:.65,sfx:.65,speech:.8,frequency:"key"};
  const tones={deal:[360,480],sb:[760],bb:[940],check:[210,205],fold:[300,170],call:[630,820],
    bet:[540,710,940],raise:[680,920,1150],"all-in":[155,260,400],collect:[700,580,470],
    refund:[480,720],showdown:[340,510],award:[392,494,587],split:[440,554,440],revealAll:[370,466,554,740]};
  const names=["check","fold","call","raise","all-in","win","lose","split","steal","caught"];
  function character(characterId,pitch,rate,volume,text) {
    const words=text.split(" ");
    return {characterId,pitch,rate,volume,voiceURI:null,lines:Object.fromEntries(names.map((name,i)=>[name,words[i]]))};
  }
  const roles={
    标准型:character("standard",1,1,.9,"过。 这手算了。 我跟。 加注。 全下。 这池归我了。 这手你赢了。 平分吧。 拿下盲注。 被你跟到了。"),
    紧凶型:character("tag",.9,.96,.95,"先看看。 放了。 跟一手。 加一点。 我全下。 拿下。 这次你赢。 各拿一半。 盲注收下了。 这枪被跟了。"),
    松凶型:character("lag",1.1,1.08,.9,"过一手。 这次不跟。 跟你。 再加。 全下！ 收池！ 下手再来。 平分。 收下盲注。 被你看穿了。"),
    保守型:character("careful",.83,.88,.85,"我过。 先放弃。 跟一下。 我加注。 全下了。 收下了。 你赢了。 一人一份。 拿到盲注了。 这次没骗过你。"),
    跟注偏多型:character("caller",1.18,.95,.86,"看看吧。 不跟了。 我再看看。 加点。 我也全下。 赢了。 被你拿下了。 一起分。 盲注到手。 被跟到底了。"),
    过度激进型:character("maniac",1.24,1.13,.88,"过！ 下把再来。 跟上！ 加！ 全下！ 来，收池！ 再来一手！ 平分啦。 盲注归我！ 这把被抓了。")
  };
  let evaluator;
  function outcome(record,mode) {
    if (!record?.pots?.length) return null;
    const {history,shown=[],board=[]}=record;
    const win=record.pots.flatMap(p=>p.awards.map(x=>x.seat));
    const split=record.pots.find(p=>p.awards.length>1);
    if (split) return {kind:"split",seat:split.awards.find(x=>x.seat>0)?.seat};
    if (!record.showdown) {
      const blinds=history.filter(a=>["sb","bb"].includes(a.type));
      const open=history.filter(a=>a.type==="raise");
      const steal=blinds.length===2 && open.length===1 && win[0]===open[0].seat &&
        history.every(a=>a.street==="preflop" && a.type!=="call") &&
        blinds.every(b=>history.some(a=>a.seat===b.seat && a.type==="fold"));
      return {kind:steal?"steal":"win",seat:win[0]};
    }
    const river=history.filter(a=>a.street==="river");
    const last=river.map(a=>a.type).lastIndexOf("raise");
    const bettor=shown.find(p=>p.seat===river[last]?.seat);
    if (mode==="training" && board.length===5 && bettor?.seat>0 && !win.includes(bettor.seat) &&
        river.slice(last+1).some(a=>a.type==="call" && win.includes(a.seat))) {
      evaluator??=(typeof module!=="undefined" && module.exports?require("../web/equity.js"):createPokerEngine)();
      // In the shared evaluator only a high-card score fits the low 13 rank bits.
      if (evaluator.score(bettor.hole,board)<8192) return {kind:"caught",seat:bettor.seat};
    }
    const winner=win.find(seat=>seat>0);
    return winner?{kind:"win",seat:winner}:{kind:"lose",seat:shown.find(p=>p.seat>0)?.seat};
  }
  function create({host=globalThis,now=()=>Date.now(),caption=()=>{},onSound=()=>{},clips={}}={}) {
    const settings={...defaults};
    let ctx,unlocked=false,lastVersion=-1,handId,count=0,lastTime=-Infinity,lastLine="",clip,speaking=false,generation=0;
    function read(data) {
      for(const [k,v] of Object.entries(defaults)) {
        const value=data?.[k];
        if(typeof value!==typeof v) continue;
        if(typeof v==="number") {if (Number.isFinite(value)) settings[k]=Math.max(0,Math.min(1,value));}
        else if(k!=="frequency" || ["key","often"].includes(value)) settings[k]=value;
      }
    }
    try { read(JSON.parse(host.localStorage.getItem(key))); } catch {}
    function quiet() {
      try { if(speaking) host.speechSynthesis?.cancel();clip?.pause(); } catch {}
      speaking=false;clip=null;
    }
    function stop() {
      generation++;quiet();
      try { ctx?.close()?.catch(()=>{}); } catch {}
      ctx=null;unlocked=false;
    }
    function unlock() {
      if (!settings.enabled || host.document?.hidden) return;
      unlocked=true;
      if (!settings.effects) return;
      try {
        const Audio=host.AudioContext||host.webkitAudioContext;
        if (!ctx && Audio) ctx=new Audio();
        if (ctx?.state==="suspended") ctx.resume()?.catch(()=>{});
      } catch {}
    }
    function configure(data) {
      read(data);
      try {host.localStorage.setItem(key,JSON.stringify(settings));} catch {}
      if (!settings.enabled) stop();
      else {
        if (!settings.voice || !settings.master || !settings.speech) quiet();
        unlock();
      }
    }
    function sound(kind,delay) {
      if (!settings.effects || !settings.master || !settings.sfx || !tones[kind]) return;
      onSound(kind);
      if (!ctx || ctx.state!=="running") return;
      tones[kind].forEach((frequency,i)=>{
        const t=ctx.currentTime+delay+i*.034,osc=ctx.createOscillator(),gain=ctx.createGain();
        osc.type=kind==="fold"||kind==="deal"?"triangle":"sine";
        osc.frequency.setValueAtTime(frequency,t);
        osc.frequency.exponentialRampToValueAtTime(frequency*(kind==="fold"?.42:.86),t+.06);
        gain.gain.setValueAtTime(.0001,t);
        gain.gain.exponentialRampToValueAtTime(.105*settings.master*settings.sfx+.0001,t+.005);
        gain.gain.exponentialRampToValueAtTime(.0001,t+.084);
        osc.connect(gain);gain.connect(ctx.destination);osc.start(t);osc.stop(t+.09);
      });
    }
    function speak(line,table,id) {
      if (!line?.seat || (!settings.voice && !settings.captions)) return;
      if (id!==handId) {handId=id;count=0;}
      const player=table.roster[line.seat];
      const role=(table.mode==="training" && roles[player?.role]) || roles.标准型;
      const text=role.lines[line.kind];
      const time=now();
      if (!text || count>=3 || time-lastTime<2500 || lastLine===text) return;
      lastLine=text;lastTime=time;count++;
      if (settings.captions) caption(player.name+" · "+text);
      if (!settings.voice || !settings.speech || !settings.master) return;
      quiet();
      const volume=settings.master*settings.speech*role.volume;
      const file=clips[role.characterId]?.[line.kind];
      if (typeof file==="string" && /^audio\/[\w-]+\.(mp3|ogg|wav|m4a)$/.test(file)) {
        clip=new host.Audio(file);clip.volume=volume;clip.play()?.catch(()=>{});return;
      }
      const synth=host.speechSynthesis;
      const voices=synth?.getVoices().filter(v=>v.localService===true && /^zh(-|_|$)/i.test(v.lang));
      if (!voices?.length || !host.SpeechSynthesisUtterance) return;
      const voice=voices.find(v=>v.voiceURI===role.voiceURI)||voices[Object.values(roles).indexOf(role)%voices.length];
      const utter=new host.SpeechSynthesisUtterance(text);
      Object.assign(utter,{voice,lang:voice.lang,pitch:role.pitch,rate:role.rate,volume});
      speaking=true;synth.speak(utter);
    }
    function committed({type,before,after,sequence,record}) {
      const table=after.session;
      if (!table || before.session?.id!==table.id || after.version!==before.version+1 || after.version<=lastVersion ||
          (type!=="revealAll" && sequence?.version!==after.version)) return null;
      lastVersion=after.version;
      if (!unlocked || !settings.enabled || host.document?.hidden) return null;
      const steps=sequence?.steps??[{kind:"revealAll",actions:[]}];
      const sounds=steps.map(step=>{
        if (step.kind==="award" && step.actions.length>1) return ["split"];
        if (step.kind==="revealAll") return ["revealAll"];
        if (["deal","flop","turn","river"].includes(step.kind)) return ["deal"];
        return [...new Set(step.actions.map(a=>a.actionType==="all-in-call"?"all-in":a.actionType))];
      });
      const actions=steps.flatMap(step=>step.actions);
      const result=steps.some(s=>s.kind==="award")?outcome(record,table.mode):null;
      const important=actions.find(a=>a.seat>0 && a.actionType.startsWith("all-in"));
      const normal=actions.find(a=>a.seat>0 && ["check","fold","call","bet","raise"].includes(a.actionType));
      const line=result?.seat?result:important?{kind:"all-in",seat:important.seat}:
        settings.frequency==="often" && normal?{kind:normal.actionType==="bet"?"raise":normal.actionType,seat:normal.seat}:null;
      const target=result?.seat?steps.findIndex(s=>s.kind==="award"):steps.findIndex(s=>s.actions.includes(important||normal));
      const seen=new Set(),token=generation;
      return function play(index) {
        if (token!==generation || !settings.enabled || host.document?.hidden || lastVersion!==after.version) return;
        let delay=0;
        for(const i of index==null?sounds.keys():[index]){
          if (seen.has(i)) continue;
          seen.add(i);
          try {
            for (const kind of sounds[i]) {sound(kind,delay);delay=Math.min(.38,delay+.065);}
            if (i===target) speak(line,table,actions[0]?.handId);
          } catch { /* Unsupported audio never interrupts a committed action. */ }
        }
      };
    }
    return {settings,configure,committed,unlock,stop,destroy:stop};
  }
  return {create,key,roles,outcome};
})();
if (typeof module!=="undefined" && module.exports) module.exports=BattleAudio;
