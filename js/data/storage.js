const DB_NAME = "songbook-v2";
const DB_VERSION = 1;
const STORES = ["songs", "setlists", "kv"];
const PREFIX = "songbook2:";

function idbDriver(db) {
  const transaction = (store, mode, operation) => new Promise((resolve, reject) => {
    let result;
    let tx;
    try {
      tx = db.transaction(store, mode);
      const request = operation(tx.objectStore(store));
      if (request) {
        request.onsuccess = () => { result = request.result; };
        request.onerror = () => reject(request.error || new Error("IndexedDB request failed."));
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed."));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted."));
    } catch (error) {
      reject(error);
    }
  });
  return {
    kind: "idb",
    getAll: (store) => transaction(store, "readonly", (objectStore) => objectStore.getAll()),
    get: (store, key) => transaction(store, "readonly", (objectStore) => objectStore.get(key)),
    put: (store, key, value) => transaction(store, "readwrite", (objectStore) => objectStore.put(value, key)),
    del: (store, key) => transaction(store, "readwrite", (objectStore) => objectStore.delete(key)),
    clear: (store) => transaction(store, "readwrite", (objectStore) => objectStore.clear())
  };
}

function localDriver(localStorage) {
  const storageKey = (store, key) => `${PREFIX}${store}:${key}`;
  const eachKey = (store) => {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(`${PREFIX}${store}:`)) keys.push(key);
    }
    return keys;
  };
  const parse = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return undefined;
    }
  };
  return {
    kind: "local",
    async getAll(store) {
      return eachKey(store).map(parse).filter((value) => value !== undefined);
    },
    async get(store, key) {
      return parse(storageKey(store, key)) ?? null;
    },
    async put(store, key, value) {
      localStorage.setItem(storageKey(store, key), JSON.stringify(value));
    },
    async del(store, key) {
      localStorage.removeItem(storageKey(store, key));
    },
    async clear(store) {
      eachKey(store).forEach((key) => localStorage.removeItem(key));
    }
  };
}

function memoryDriver() {
  const maps = Object.fromEntries(STORES.map((store) => [store, new Map()]));
  return {
    kind: "memory",
    async getAll(store) { return [...maps[store].values()]; },
    async get(store, key) { return maps[store].get(key) ?? null; },
    async put(store, key, value) { maps[store].set(key, value); },
    async del(store, key) { maps[store].delete(key); },
    async clear(store) { maps[store].clear(); }
  };
}

async function openIdb(indexedDB) {
  if (!indexedDB?.open) throw new Error("IndexedDB unavailable.");
  const opened = new Promise((resolve, reject) => {
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        STORES.forEach((store) => {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
        });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed."));
      request.onblocked = () => reject(new Error("IndexedDB upgrade was blocked."));
    } catch (error) {
      reject(error);
    }
  });
  let timer;
  try {
    return await Promise.race([
      opened,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("IndexedDB open timed out.")), 3000); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function openStorage(options = {}) {
  let indexedDB = options.indexedDB;
  let localStorage = options.localStorage;
  if (!Object.hasOwn(options, "indexedDB")) {
    try { indexedDB = globalThis.indexedDB; } catch {}
  }
  if (!Object.hasOwn(options, "localStorage")) {
    try { localStorage = globalThis.localStorage; } catch {}
  }
  try {
    return idbDriver(await openIdb(indexedDB));
  } catch {
    if (localStorage) {
      const driver = localDriver(localStorage);
      const probe = `${PREFIX}probe`;
      try {
        localStorage.setItem(probe, "songbook2");
        if (localStorage.getItem(probe) !== "songbook2") throw new Error("localStorage probe failed.");
        localStorage.removeItem(probe);
        return driver;
      } catch {
        try { localStorage.removeItem(probe); } catch {}
      }
    }
    return memoryDriver();
  }
}
