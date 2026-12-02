const STORAGE_KEY = "songbook2:diagnostics";
const MAX_ENTRIES = 500;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_CONTEXT_LENGTH = 4000;
const LEVELS = new Set(["debug", "info", "warn", "error"]);

export function isLogLevel(value) {
  return LEVELS.has(value);
}

function sanitizeValue(value) {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key,
      /api[_-]?key|token|password|secret|authorization/i.test(key) ? "[REDACTED]" : sanitizeValue(item)
    ]));
  }
  return value;
}

export function sanitizeLogEntry(entry) {
  return sanitizeValue(entry);
}

function browserStorage() {
  try { return globalThis.localStorage || null; }
  catch { return null; }
}

function redact(value) {
  return String(value ?? "")
    .replace(/(https?:\/\/)[^/\s:@]+(?::[^/\s@]*)?@/gi, "$1[REDACTED]@")
    .replace(/\bgithub_pat_[A-Za-z0-9_]+|\bgh[opusr]_[A-Za-z0-9_]+|\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED]")
    .replace(/\b(Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/\b(api[_-]?key|token|password)\s*[:=]\s*([^\s,;]+)/gi, "$1=[REDACTED]")
    .replace(/\r?\n/g, "\\n");
}

function sourceFromStack(stack) {
  for (const frame of String(stack || "").split("\n").slice(1)) {
    let match = frame.match(/^\s*at (?:(.*?) \()?(.+):(\d+):(\d+)\)?$/);
    if (!match) match = frame.match(/^\s*(.*?)@(.+):(\d+):(\d+)$/);
    if (!match) continue;

    const functionName = match[1] || "anonymous";
    let file = match[2];
    if (/(?:^|\/)logging\.js(?::|$|[?#])/.test(file)) continue;
    try {
      const parsed = new URL(file, "http://localhost");
      file = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
    } catch {}
    for (const marker of ["/js/", "/tools/", "/tests/"]) {
      const index = file.lastIndexOf(marker);
      if (index >= 0) {
        file = file.slice(index + 1);
        break;
      }
    }
    return { function: redact(functionName), file: redact(file), line: Number(match[3]) };
  }
  return { function: "unknown", file: "unknown", line: null };
}

function readStoredEntries(storage) {
  if (!storage) return [];
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries)) throw new Error("Stored diagnostics are not a list.");
  return entries;
}

function safeContext(value) {
  try {
    const text = JSON.stringify(sanitizeValue(value));
    if (text.length <= MAX_CONTEXT_LENGTH) return JSON.parse(text);
    return { truncated: `${text.slice(0, MAX_CONTEXT_LENGTH)}…` };
  } catch {
    return { value: redact(value).slice(0, MAX_CONTEXT_LENGTH) };
  }
}

function reportConsoleFailure(consoleRef, message, error) {
  try { consoleRef?.error?.(`${message}: ${redact(error?.message || error)}`); }
  catch {}
}

export function createLogger(options = {}) {
  const storage = Object.hasOwn(options, "storage") ? options.storage : browserStorage();
  const consoleRef = options.consoleRef || globalThis.console;
  const onEntry = options.onEntry;
  const now = options.now || (() => new Date());
  let writeQueue = Promise.resolve();

  function write(level, message, detail, context) {
    const error = detail instanceof Error ? detail : null;
    const source = sourceFromStack(error?.stack || new Error().stack);
    const entry = {
      timestamp: new Date(now()).toISOString(),
      level,
      msg: redact(message).slice(0, MAX_MESSAGE_LENGTH),
      ...source,
      ...(error
        ? {
          error: { name: redact(error.name).slice(0, 100), message: redact(error.message).slice(0, MAX_MESSAGE_LENGTH) },
          ...(context === undefined ? {} : { context: safeContext(context) })
        }
        : detail === undefined && context === undefined
          ? {}
          : { context: safeContext(context === undefined ? detail : { detail, ...context }) })
    };

    if (storage) {
      try {
        const entries = readStoredEntries(storage);
        storage.setItem(STORAGE_KEY, JSON.stringify([...entries, entry].slice(-MAX_ENTRIES)));
      } catch (storageError) {
        reportConsoleFailure(consoleRef, "Could not persist diagnostics locally", storageError);
      }
    }

    if (typeof onEntry === "function") {
      writeQueue = writeQueue
        .then(() => onEntry(entry))
        .catch((sinkError) => reportConsoleFailure(consoleRef, "Could not send diagnostics to the local editor", sinkError));
    }

    try {
      const log = consoleRef?.[level] || consoleRef?.log;
      log?.call(consoleRef, formatLogEntry(entry));
    } catch {}
    return entry;
  }

  return Object.freeze({
    debug: (message, detail) => write("debug", message, detail),
    info: (message, detail) => write("info", message, detail),
    warn: (message, detail) => write("warn", message, detail),
    error: (message, error, context) => write("error", message, error, context),
    flush: () => writeQueue
  });
}

export function getLogEntries(storage = browserStorage()) {
  if (!storage) throw new Error("Local storage is unavailable; diagnostics could not be read.");
  return readStoredEntries(storage);
}

export function clearLogEntries(storage = browserStorage()) {
  if (!storage) return false;
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch (error) {
    reportConsoleFailure(globalThis.console, "Could not clear local diagnostics", error);
    return false;
  }
}

export function formatLogEntry(entry) {
  const source = `${entry.function || "unknown"} (${entry.file || "unknown"}:${entry.line ?? "?"})`;
  const context = entry.context === undefined ? "" : ` - context=${JSON.stringify(entry.context)}`;
  const error = entry.error ? ` - error=${JSON.stringify(entry.error)}` : "";
  return `${entry.timestamp} - ${String(entry.level || "info").toUpperCase()} - ${redact(entry.msg)} - ${source}${error}${context}`;
}

export function serializeLogs(entries) {
  return entries.length ? `${entries.map(formatLogEntry).join("\n")}\n` : "";
}

export function downloadLogFile(contents, filename = "songbook-diagnostics.log") {
  if (!globalThis.document?.createElement || !globalThis.URL?.createObjectURL || !globalThis.Blob) {
    throw new Error("Log downloads are not available in this browser.");
  }
  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadStoredLogs(storage = browserStorage()) {
  const date = new Date().toISOString().replace(/[:.]/g, "-");
  downloadLogFile(serializeLogs(getLogEntries(storage)), `songbook-diagnostics-${date}.log`);
}

export function installGlobalErrorLogging(logger, target = globalThis) {
  target.addEventListener?.("error", (event) => {
    logger.error("Uncaught browser error", event.error || event.message, {
      file: event.filename || "",
      line: event.lineno || null
    });
  });
  target.addEventListener?.("unhandledrejection", (event) => {
    logger.error("Unhandled promise rejection", event.reason);
  });
}
