import { test } from "node:test";
import assert from "node:assert/strict";
import { createLogger, formatLogEntry, getLogEntries, serializeLogs } from "../js/core/logging.js";

function fakeStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

const quietConsole = { debug() {}, info() {}, warn() {}, error() {}, log() {} };

test("structured logs persist timestamp, level, message, function, file, and exact line", () => {
  const storage = fakeStorage();
  const logger = createLogger({
    storage,
    consoleRef: quietConsole,
    now: () => new Date("2026-12-02T10:00:00.000Z")
  });
  function saveWithWarning() {
    return logger.warn("Saved with validation warnings", { songId: "song-one" });
  }

  const entry = saveWithWarning();
  assert.equal(entry.timestamp, "2026-12-02T10:00:00.000Z");
  assert.equal(entry.level, "warn");
  assert.equal(entry.msg, "Saved with validation warnings");
  assert.equal(entry.function, "saveWithWarning");
  assert.equal(entry.file, "tests/logging.test.js");
  assert.ok(Number.isInteger(entry.line) && entry.line > 0);
  assert.deepEqual(getLogEntries(storage), [entry]);
  assert.match(formatLogEntry(entry), /2026-12-02T10:00:00\.000Z - WARN - Saved with validation warnings - saveWithWarning \(tests\/logging\.test\.js:\d+\)/);
  assert.equal(serializeLogs([entry]).split(/\r?\n/).filter(Boolean).length, 1);
});

test("diagnostics are bounded and redact common credentials", () => {
  const storage = fakeStorage();
  const logger = createLogger({ storage, consoleRef: quietConsole });
  for (let index = 0; index < 510; index++) logger.debug(`token=secret-${index}`);

  const entries = getLogEntries(storage);
  assert.equal(entries.length, 500);
  assert.equal(entries.at(-1).msg, "token=[REDACTED]");
});

test("error logs retain the exception and call-site context", () => {
  const logger = createLogger({ storage: fakeStorage(), consoleRef: quietConsole });
  function saveSong() {
    return logger.error("Song save failed", new Error("disk unavailable"), { songId: "song-one" });
  }

  const entry = saveSong();
  assert.equal(entry.function, "saveSong");
  assert.equal(entry.file, "tests/logging.test.js");
  assert.ok(Number.isInteger(entry.line) && entry.line > 0);
  assert.deepEqual(entry.error, { name: "Error", message: "disk unavailable" });
  assert.deepEqual(entry.context, { songId: "song-one" });
});
