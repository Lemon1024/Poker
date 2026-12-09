const PokerProfile = (() => {
  "use strict";
  const key = "river-notes.player-name.v1";
  const defaultName = "牌友";
  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, {granularity: "grapheme"}) : null;

  function validate(value) {
    const name = value.trim().normalize("NFC");
    const clusters = segmenter ? Array.from(segmenter.segment(name), entry => entry.segment) : Array.from(name);
    const invalid = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;
    if (invalid.test(value) || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(name) || clusters.length > 16) {
      throw Error("请输入 1～16 个有效字符，不能包含控制字符或换行。");
    }
    return name;
  }

  function read(storage) {
    try {
      const saved = (storage || localStorage).getItem(key);
      return {name: saved == null ? defaultName : validate(saved), available: true};
    } catch {
      return {name: defaultName, available: false};
    }
  }

  function save(value, storage) {
    const name = validate(value);
    try { (storage || localStorage).setItem(key, name); }
    catch { throw Error("无法保存用户名，请检查本地存储后重试。"); }
    return name;
  }

  const avatarKey = "river-notes.player-avatar.v1";
  const avatars = Object.freeze({hero:"默认", ace:"翡翠 A", heart:"红心", spade:"黑桃", club:"梅花",
    diamond:"方块", star:"金星", crown:"王冠", moon:"星月"});
  const validAvatar = id => typeof id === "string" && Object.hasOwn(avatars,id);
  function readAvatar(storage) {
    try {
      const nativeId = !storage && globalThis.RiverHistory?.readAvatar?.();
      const id = storage ? storage.getItem(avatarKey) : nativeId ?? localStorage.getItem(avatarKey);
      return validAvatar(id) ? id : "hero";
    } catch { return "hero"; }
  }
  function saveAvatar(id,storage) {
    if (!validAvatar(id)) throw Error("请选择内置头像。");
    try {
      if (!storage && globalThis.RiverHistory?.writeAvatar) {
        if (!globalThis.RiverHistory.writeAvatar(id)) throw Error();
      } else (storage || localStorage).setItem(avatarKey,id);
    }
    catch { throw Error("头像未保存，请检查本地存储后重试。"); }
    return id;
  }
  function avatarSrc(id,base="") {
    return base + (!validAvatar(id) || id==="hero" ? "battle/assets/avatars/hero.webp" : "assets/profile/avatars/"+id+".webp");
  }
  function showAvatar(img,base="",id=readAvatar()) {
    if (!img) return;
    const src=avatarSrc(id,base),fallback=avatarSrc("hero",base);
    if (img.getAttribute("src")===src) return;
    img.onerror=()=>{ if (img.getAttribute("src")!==fallback) img.src=fallback; };
    img.src=src;
  }
  return {key, validate, read, save, avatarKey, avatars, readAvatar, saveAvatar, avatarSrc, showAvatar};
})();
if (typeof module !== "undefined" && module.exports) module.exports = PokerProfile;
