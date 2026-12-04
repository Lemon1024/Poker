const PokerCheckpoint = (() => {
  const key = "river-notes.strategy.checkpoint.v1";
  const libraryKey = "river-notes.strategy.imports.v1";
  const usesNativeStore = native => typeof native?.readActiveCheckpoint === "function";

  function read(store,native) {
    const saved = usesNativeStore(native) ? native.readActiveCheckpoint() : null;
    // WebView can expose Java null as undefined. Only an explicit empty string retires the legacy copy.
    return saved === "" ? null : saved ?? store.getItem(key);
  }

  function write(store,native,value) {
    if (usesNativeStore(native)) {
      if (!native.writeActiveCheckpoint(value ?? "")) throw Error("无法写入 Android 检查点。");
    } else if (value === null) store.removeItem(key);
    else store.setItem(key,value);
  }

  function readLibrary(store,native) {
    return native?.readCheckpointLibrary?.() ?? store.getItem(libraryKey);
  }

  function writeState(store,native,active,library) {
    if (typeof native?.writeCheckpointState === "function") {
      if (!native.writeCheckpointState(active ?? "",library ?? "[]")) throw Error("无法写入 Android 检查点。");
      return;
    }
    const previous = store.getItem(libraryKey);
    if (library === null) store.removeItem(libraryKey);
    else store.setItem(libraryKey,library);
    try {write(store,native,active);}
    catch (error) {
      if (previous === null) store.removeItem(libraryKey);
      else store.setItem(libraryKey,previous);
      throw error;
    }
  }

  function save(store,native,entry) {
    const current = JSON.parse(read(store,native) ?? "null");
    if (!current || (current.checkpoint?.signature === entry.checkpoint.signature &&
        current.checkpoint?.algorithm === entry.checkpoint.algorithm)) {
      if (current?.checkpoint?.iterations > entry.checkpoint.iterations) return false;
      write(store,native,JSON.stringify(entry));
      return true;
    }
    const library = JSON.parse(readLibrary(store,native) ?? "[]");
    if (!library.some(archived => JSON.stringify(archived) === JSON.stringify(current))) library.push(current);
    writeState(store,native,JSON.stringify(entry),JSON.stringify(library));
    return true;
  }

  function clearIfCurrent(store,native,entry) {
    const current = JSON.parse(read(store,native) ?? "null");
    if (!current || JSON.stringify(current) !== JSON.stringify(entry)) return false;
    write(store,native,null);
    return true;
  }

  return {key,libraryKey,read,write,readLibrary,writeState,save,clearIfCurrent};
})();
if (typeof module !== "undefined" && module.exports) module.exports = PokerCheckpoint;
