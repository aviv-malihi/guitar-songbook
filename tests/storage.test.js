import { test } from "node:test";
import assert from "node:assert/strict";
import { openStorage } from "../js/data/storage.js";

const localStorageFake = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(index) { return [...map.keys()][index] ?? null; },
    getItem(key) { return map.get(key) ?? null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); }
  };
};

test("memory driver supports CRUD and clear", async () => {
  const storage = await openStorage({ indexedDB: undefined, localStorage: undefined });
  assert.equal(storage.kind, "memory");
  await storage.put("songs", "id", { id: "id" });
  assert.deepEqual(await storage.get("songs", "id"), { id: "id" });
  assert.deepEqual(await storage.getAll("songs"), [{ id: "id" }]);
  await storage.del("songs", "id");
  assert.equal(await storage.get("songs", "id"), null);
  await storage.put("kv", "x", 1);
  await storage.clear("kv");
  assert.deepEqual(await storage.getAll("kv"), []);
});

test("localStorage fallback probes and persists records", async () => {
  const local = localStorageFake();
  const storage = await openStorage({ indexedDB: undefined, localStorage: local });
  assert.equal(storage.kind, "local");
  await storage.put("setlists", "s1", { id: "s1" });
  assert.deepEqual(await storage.getAll("setlists"), [{ id: "s1" }]);
  assert.deepEqual(await storage.get("setlists", "s1"), { id: "s1" });
});

test("missing IndexedDB falls back to local or memory", async () => {
  assert.equal((await openStorage({ indexedDB: undefined, localStorage: undefined })).kind, "memory");
  assert.equal((await openStorage({ indexedDB: undefined, localStorage: localStorageFake() })).kind, "local");
});
