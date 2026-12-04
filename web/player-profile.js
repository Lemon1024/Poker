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

  return {key, validate, read, save};
})();
if (typeof module !== "undefined" && module.exports) module.exports = PokerProfile;
