const PokerLocalRiverStore = (() => {
  const databaseName = "river-notes.local-river.v1";
  const storeName = "results";

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName, {keyPath:"modelHash"});
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  const cancelled = () => new DOMException("已取消计算。", "AbortError");

  async function transact(mode, run, signal) {
    if (signal?.aborted) throw cancelled();
    const database = await open();
    try {
      if (signal?.aborted) throw cancelled();
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const abort = () => {
          try { transaction.abort(); }
          catch (error) { if (error.name !== "InvalidStateError") throw error; }
        };
        const clean = () => signal?.removeEventListener("abort", abort);
        let result;
        transaction.oncomplete = () => { clean(); resolve(result); };
        transaction.onabort = () => { clean(); reject(transaction.error || cancelled()); };
        signal?.addEventListener("abort", abort, {once:true});
        run(transaction.objectStore(storeName), value => { result = value; });
      });
    } finally {
      database.close();
    }
  }

  function get(modelHash) {
    return transact("readonly", (store, complete) => {
      const request = store.get(modelHash);
      request.onsuccess = () => complete(request.result ?? null);
    });
  }

  function save(record, signal, validPrevious) {
    if (!["converged", "iteration_limit", "time_limit"].includes(record.status) ||
        !Number.isFinite(record.quality?.metricValue)) {
      return Promise.reject(new Error("只能保存完整且已经评估的模型结果。"));
    }
    return transact("readwrite", (store, complete) => {
      const request = store.get(record.modelHash);
      request.onsuccess = () => {
        const previous = request.result;
        if (validPrevious(previous) &&
            previous.quality?.metricValue <= record.quality.metricValue) {
          complete(previous);
        } else {
          store.put(record);
          complete(record);
        }
      };
    }, signal);
  }

  return {get, save};
})();
