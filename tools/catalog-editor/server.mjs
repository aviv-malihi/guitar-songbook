import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { appendFile, mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  bumpAppVersion,
  CatalogEditorError,
  parseCatalog,
  prepareSongCreate,
  prepareSongUpdate,
  serializeCatalog
} from "./catalog.mjs";
import { createLogger, formatLogEntry, isLogLevel, sanitizeLogEntry } from "../../js/core/logging.js";

const execFileAsync = promisify(execFile);
const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(TOOL_DIR, "../..");
const PUBLIC_DIR = resolve(TOOL_DIR, "public");
const HOST = "127.0.0.1";
const PORT = Number(process.env.CATALOG_EDITOR_PORT || 4179);
const TOKEN = randomBytes(32);
const TARGET_FILES = ["data/songs.json", "js/config.js", "sw.js"];
const JSON_LIMIT = 1024 * 1024;
const LOG_DIR = resolve(ROOT, ".songbook-logs");
const LOG_FILE = resolve(LOG_DIR, "catalog-editor.log");
const MAX_LOG_BYTES = 2 * 1024 * 1024;
let logWriteQueue = Promise.resolve();
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8"
};
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

function appendServerLog(entry) {
  const write = logWriteQueue.then(async () => {
    await mkdir(LOG_DIR, { recursive: true });
    await appendFile(LOG_FILE, `${formatLogEntry(entry)}\n`, "utf8");
    const info = await stat(LOG_FILE);
    if (info.size > MAX_LOG_BYTES) {
      const contents = await readFile(LOG_FILE, "utf8");
      const start = contents.indexOf("\n", Math.max(0, contents.length - MAX_LOG_BYTES / 2));
      await writeFile(LOG_FILE, start < 0 ? "" : contents.slice(start + 1), "utf8");
    }
  });
  logWriteQueue = write.catch((error) => {
    console.error(`Could not persist catalogue editor diagnostics: ${error.message}`);
  });
  return write;
}

const logger = createLogger({ storage: null, onEntry: appendServerLog });

export function normalizeClientLogEntry(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      !isLogLevel(input.level) || typeof input.timestamp !== "string" || !Number.isFinite(Date.parse(input.timestamp)) ||
      typeof input.msg !== "string" || input.msg.length > 2000 ||
      typeof input.function !== "string" || input.function.length > 160 ||
      typeof input.file !== "string" || input.file.length > 500 ||
      (input.line !== null && input.line !== undefined && (!Number.isInteger(input.line) || input.line < 1))) {
    throw new CatalogEditorError("The diagnostics entry is invalid.", 400);
  }
  if (Buffer.byteLength(JSON.stringify(input)) > 20000) {
    throw new CatalogEditorError("The diagnostics entry is too large.", 413);
  }
  const entry = {
    timestamp: new Date(input.timestamp).toISOString(),
    level: input.level,
    msg: input.msg,
    function: input.function,
    file: input.file,
    line: input.line ?? null
  };
  if (input.error && typeof input.error === "object") {
    entry.error = {
      name: String(input.error.name || "Error").slice(0, 100),
      message: String(input.error.message || "").slice(0, 2000)
    };
  }
  if (input.context !== undefined) entry.context = input.context;
  return sanitizeLogEntry(entry);
}

async function readServerLog() {
  await logWriteQueue;
  try { return await readFile(LOG_FILE, "utf8"); }
  catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
}

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function git(args, options = {}) {
  try {
    const result = await execFileAsync("git", args, {
      cwd: ROOT,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
      ...options
    });
    return result.stdout.trimEnd();
  } catch (error) {
    const message = String(error.stderr || error.stdout || error.message).trim();
    throw new CatalogEditorError(message || "Git command failed.", 400);
  }
}

async function runTests() {
  try {
    const result = await execFileAsync(process.execPath, ["--test", "tests/"], {
      cwd: ROOT,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024
    });
    return `${result.stdout}${result.stderr}`.trim();
  } catch (error) {
    const output = `${error.stdout || ""}${error.stderr || ""}`.trim();
    throw new CatalogEditorError(`Tests failed; nothing was committed.\n${output || error.message}`, 422);
  }
}

function jsonResponse(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": CONTENT_SECURITY_POLICY
  });
  response.end(JSON.stringify(value));
}

function safeLocalHost(req) {
  try {
    const parsed = new URL(`http://${req.headers.host || ""}`);
    return (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
      && parsed.port === String(PORT);
  } catch {
    return false;
  }
}

function safeLocalOrigin(req) {
  try {
    const origin = new URL(req.headers.origin || "");
    const request = new URL(`http://${req.headers.host}`);
    return origin.protocol === "http:"
      && (origin.hostname === "localhost" || origin.hostname === "127.0.0.1")
      && origin.hostname === request.hostname
      && origin.port === request.port;
  } catch {
    return false;
  }
}

function hasValidToken(req) {
  const token = String(req.headers["x-songbook-editor-token"] || "");
  if (!/^[\da-f]{64}$/i.test(token)) return false;
  const provided = Buffer.from(token, "hex");
  return provided.length === TOKEN.length && timingSafeEqual(provided, TOKEN);
}

async function readJson(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > JSON_LIMIT) throw new CatalogEditorError("Request body is too large.", 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new CatalogEditorError("Request body must be valid JSON.", 400);
  }
}

function targetDiffArgs() {
  return ["--no-ext-diff", "--no-color", "--unified=3", "HEAD", "--", ...TARGET_FILES];
}

async function targetDiff() {
  return git(["diff", ...targetDiffArgs()]);
}

async function getPushTarget(branch, remotes) {
  if (!branch) return null;
  try {
    const remote = await git(["config", "--get", `branch.${branch}.remote`]);
    const merge = await git(["config", "--get", `branch.${branch}.merge`]);
    if (remotes.includes(remote) && merge.startsWith("refs/heads/")) {
      return { remote, branch: merge.slice("refs/heads/".length) };
    }
  } catch {
    // A branch without an upstream can still be pushed to a matching remote branch.
  }
  const remote = remotes.includes("origin") ? "origin" : remotes[0];
  if (!remote) return null;
  return { remote, branch };
}

async function pushBase(remote, branch) {
  const matchingRef = `refs/remotes/${remote}/${branch}`;
  try {
    await git(["show-ref", "--verify", "--quiet", matchingRef]);
    return `${remote}/${branch}`;
  } catch {
    // Use the remote's default branch when this branch has not been fetched before.
  }
  try {
    const symbolic = await git(["symbolic-ref", "--quiet", `refs/remotes/${remote}/HEAD`]);
    return symbolic.replace(/^refs\/remotes\//, "");
  } catch {
    const refs = (await git(["for-each-ref", "--format=%(refname:short)", `refs/remotes/${remote}/`]))
      .split(/\r?\n/)
      .filter((ref) => ref && ref !== `${remote}/HEAD`);
    return refs.find((ref) => ref === `${remote}/main`)
      || refs.find((ref) => ref === `${remote}/master`)
      || refs[0]
      || null;
  }
}

async function gitState() {
  const [branchValue, branchList, statusText, remotesText, targetDiffText] = await Promise.all([
    git(["branch", "--show-current"]),
    git(["branch", "--format=%(refname:short)"]),
    git(["status", "--porcelain=v1", "--untracked-files=all"]),
    git(["remote"]),
    targetDiff()
  ]);
  const branch = branchValue || "(detached HEAD)";
  const remotes = remotesText.split(/\r?\n/).filter(Boolean);
  const status = statusText.split(/\r?\n/).filter(Boolean).map((line) => ({
    code: line.slice(0, 2),
    path: line.slice(3)
  }));
  const changedTargetFiles = (await git(["diff", "--name-only", "HEAD", "--", ...TARGET_FILES]))
    .split(/\r?\n/).filter(Boolean);
  const pushTarget = await getPushTarget(branchValue, remotes);
  let upstream = "";
  let ahead = 0;
  let behind = 0;
  let base = null;
  let outgoingCommits = "";
  let outgoingDiff = "";
  let pushReviewHash = "";
  if (branchValue) {
    try {
      upstream = await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]);
    } catch {
      upstream = "";
    }
  }
  if (pushTarget) {
    base = upstream || await pushBase(pushTarget.remote, pushTarget.branch);
    if (base) {
      const [counts, commits, diff] = await Promise.all([
        git(["rev-list", "--left-right", "--count", `${base}...HEAD`]),
        git(["log", "--oneline", "--decorate", `${base}..HEAD`]),
        git(["diff", "--no-ext-diff", "--no-color", "--unified=3", base, "HEAD"])
      ]);
      const [behindCount, aheadCount] = counts.split(/\s+/).map(Number);
      behind = behindCount || 0;
      ahead = aheadCount || 0;
      outgoingCommits = commits;
      outgoingDiff = diff;
      pushReviewHash = digest(`${pushTarget.remote}\0${pushTarget.branch}\0${base}\0${commits}\0${diff}`);
    }
  }
  return {
    branch,
    branches: branchList.split(/\r?\n/).filter(Boolean),
    remotes,
    pushTarget,
    upstream: upstream || null,
    ahead,
    behind,
    hasUpstreamBase: Boolean(base),
    status,
    clean: status.length === 0,
    changedTargetFiles,
    targetDiff: targetDiffText,
    targetDiffHash: digest(targetDiffText),
    outgoingCommits,
    outgoingDiff,
    pushReviewHash,
    canSwitch: status.length === 0 && Boolean(branchValue),
    canCommit: changedTargetFiles.length > 0,
    canPush: Boolean(pushTarget && base && ahead > 0)
  };
}

async function readAppState() {
  const [catalogText, configText, serviceWorkerText, gitInfo] = await Promise.all([
    readFile(resolve(ROOT, "data/songs.json"), "utf8"),
    readFile(resolve(ROOT, "js/config.js"), "utf8"),
    readFile(resolve(ROOT, "sw.js"), "utf8"),
    gitState()
  ]);
  const catalog = parseCatalog(catalogText);
  const appVersion = configText.match(/\bAPP_VERSION\s*=\s*"([^"]+)"/)?.[1] || "unknown";
  return {
    catalog,
    catalogHash: digest(catalogText),
    appVersion,
    git: gitInfo
  };
}

async function writeFilesAtomically(updates) {
  const files = Object.entries(updates).map(([relativePath, contents]) => ({
    path: resolve(ROOT, relativePath),
    contents,
    original: null,
    temporary: null,
    replaced: false
  }));
  for (const file of files) file.original = await readFile(file.path);
  try {
    for (const file of files) {
      file.temporary = `${file.path}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
      await writeFile(file.temporary, file.contents, "utf8");
    }
    for (const file of files) {
      await rename(file.temporary, file.path);
      file.replaced = true;
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const file of files) {
      if (file.replaced) {
        try {
          await writeFile(file.path, file.original);
        } catch (rollbackError) {
          rollbackErrors.push(`${file.path}: ${rollbackError.message}`);
        }
      }
    }
    for (const file of files) {
      if (file.temporary) await unlink(file.temporary).catch((cleanupError) => {
        if (cleanupError.code !== "ENOENT") rollbackErrors.push(`${file.temporary}: ${cleanupError.message}`);
      });
    }
    const rollbackMessage = rollbackErrors.length ? ` Rollback needs attention: ${rollbackErrors.join("; ")}` : "";
    throw new CatalogEditorError(`Could not save catalogue files: ${error.message}.${rollbackMessage}`, 500);
  }
}

async function reviewCommit() {
  const diff = await targetDiff();
  const files = (await git(["diff", "--name-only", "HEAD", "--", ...TARGET_FILES]))
    .split(/\r?\n/).filter(Boolean);
  return { files, diff, reviewHash: digest(diff), hasChanges: files.length > 0 };
}

async function reviewPush() {
  const state = await gitState();
  if (!state.pushTarget) {
    throw new CatalogEditorError("No Git remote is configured for this branch.", 409);
  }
  if (!state.hasUpstreamBase) {
    throw new CatalogEditorError("Fetch a remote branch or set an upstream before reviewing a push.", 409);
  }
  return {
    remote: state.pushTarget.remote,
    branch: state.pushTarget.branch,
    base: state.upstream || await pushBase(state.pushTarget.remote, state.pushTarget.branch),
    commits: state.outgoingCommits,
    diff: state.outgoingDiff,
    reviewHash: state.pushReviewHash,
    hasChanges: state.ahead > 0
  };
}

function checkReviewToken(actual, expected) {
  if (!expected || actual !== expected) {
    throw new CatalogEditorError("The changes have moved since the review was opened. Review them again.", 409);
  }
}

async function handleApi(request, response, url) {
  if (request.method === "GET" && url.pathname === "/api/state") {
    jsonResponse(response, 200, await readAppState());
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/review/commit") {
    jsonResponse(response, 200, await reviewCommit());
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/review/push") {
    jsonResponse(response, 200, await reviewPush());
    return;
  }
  if (request.method !== "POST") {
    jsonResponse(response, 404, { error: "Not found." });
    return;
  }
  if (!safeLocalOrigin(request) || !hasValidToken(request)) {
    jsonResponse(response, 403, { error: "Local editor request was not authorized." });
    return;
  }
  const body = await readJson(request);
  if (url.pathname === "/api/log") {
    await appendServerLog(normalizeClientLogEntry(body));
    jsonResponse(response, 202, { saved: true });
    return;
  }
  if (url.pathname === "/api/logs/export") {
    jsonResponse(response, 200, { content: await readServerLog() });
    return;
  }
  if (url.pathname === "/api/save") {
    const catalogText = await readFile(resolve(ROOT, "data/songs.json"), "utf8");
    checkReviewToken(digest(catalogText), body.catalogHash);
    const [configText, serviceWorkerText] = await Promise.all([
      readFile(resolve(ROOT, "js/config.js"), "utf8"),
      readFile(resolve(ROOT, "sw.js"), "utf8")
    ]);
    const prepared = body.originalId === ""
      ? prepareSongCreate(catalogText, body.song)
      : prepareSongUpdate(catalogText, body.originalId, body.song);
    const nextCatalogText = serializeCatalog(prepared.catalog);
    const saveContext = {
      songId: prepared.song.id,
      changed: nextCatalogText !== catalogText,
      warnings: prepared.warnings
    };
    if (prepared.warnings.length) logger.warn("Catalogue song saved with warnings", saveContext);
    else logger.info("Catalogue song saved", saveContext);
    if (nextCatalogText === catalogText) {
      jsonResponse(response, 200, {
        song: prepared.song,
        catalogHash: digest(catalogText),
        warnings: prepared.warnings,
        changed: false
      });
      return;
    }
    const versions = bumpAppVersion(configText, serviceWorkerText);
    await writeFilesAtomically({
      "data/songs.json": nextCatalogText,
      "js/config.js": versions.configText,
      "sw.js": versions.serviceWorkerText
    });
    jsonResponse(response, 200, {
      song: prepared.song,
      catalogHash: digest(nextCatalogText),
      version: versions.version,
      warnings: prepared.warnings,
      changed: true
    });
    return;
  }
  if (url.pathname === "/api/git/switch") {
    const state = await gitState();
    if (!state.clean) throw new CatalogEditorError("Commit or discard all worktree changes before switching branches.", 409);
    if (!state.branches.includes(body.branch)) throw new CatalogEditorError("Choose an existing local branch.", 400);
    await git(["switch", body.branch]);
    jsonResponse(response, 200, await readAppState());
    return;
  }
  if (url.pathname === "/api/git/fetch") {
    const remotes = (await git(["remote"])).split(/\r?\n/).filter(Boolean);
    const remote = remotes.includes(body.remote) ? body.remote : "";
    if (!remote) throw new CatalogEditorError("Choose a configured remote.", 400);
    await git(["fetch", remote], { maxBuffer: 8 * 1024 * 1024 });
    jsonResponse(response, 200, await readAppState());
    return;
  }
  if (url.pathname === "/api/git/commit") {
    const review = await reviewCommit();
    checkReviewToken(review.reviewHash, body.reviewHash);
    if (!review.hasChanges) throw new CatalogEditorError("There are no catalogue changes to commit.", 409);
    const message = String(body.message || "").trim();
    if (!message || message.length > 120 || /[\r\n]/.test(message)) {
      throw new CatalogEditorError("Enter a one-line commit message of 1–120 characters.", 400);
    }
    const testOutput = await runTests();
    checkReviewToken((await reviewCommit()).reviewHash, body.reviewHash);
    await git(["commit", "--only", "-m", message, "--", ...TARGET_FILES]);
    jsonResponse(response, 200, { testOutput, state: await readAppState() });
    return;
  }
  if (url.pathname === "/api/git/push") {
    const review = await reviewPush();
    checkReviewToken(review.reviewHash, body.reviewHash);
    if (!review.hasChanges) throw new CatalogEditorError("There are no outgoing commits to push.", 409);
    const state = await gitState();
    const hasUpstream = Boolean(state.upstream);
    const args = hasUpstream
      ? ["push", review.remote, `HEAD:refs/heads/${review.branch}`]
      : ["push", "--set-upstream", review.remote, `HEAD:refs/heads/${review.branch}`];
    await git(args, { maxBuffer: 8 * 1024 * 1024 });
    jsonResponse(response, 200, await readAppState());
    return;
  }
  jsonResponse(response, 404, { error: "Not found." });
}

async function serveStatic(request, response, url) {
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const staticFiles = new Map([
    ["/index.html", "index.html"],
    ["/app.js", "app.js"],
    ["/style.css", "style.css"]
  ]);
  const fileName = staticFiles.get(pathname);
  if (!fileName && pathname !== "/logging.js") {
    jsonResponse(response, 404, { error: "Not found." });
    return;
  }
  let contents = await readFile(
    pathname === "/logging.js" ? resolve(ROOT, "js/core/logging.js") : resolve(PUBLIC_DIR, fileName),
    "utf8"
  );
  if (fileName === "index.html") contents = contents.replace("__EDITOR_TOKEN__", TOKEN.toString("hex"));
  response.writeHead(200, {
    "Content-Type": MIME_TYPES[`.${(fileName || "logging.js").split(".").pop()}`],
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": CONTENT_SECURITY_POLICY
  });
  response.end(contents);
}

async function start() {
  await git(["rev-parse", "--show-toplevel"]);
  const server = createServer(async (request, response) => {
    if (!safeLocalHost(request)) {
      jsonResponse(response, 403, { error: "This editor only accepts localhost requests." });
      return;
    }
    let requestPath = "unknown";
    try {
      const url = new URL(request.url || "/", `http://${request.headers.host}`);
      requestPath = url.pathname;
      if (url.pathname.startsWith("/api/")) await handleApi(request, response, url);
      else if (request.method === "GET") await serveStatic(request, response, url);
      else jsonResponse(response, 404, { error: "Not found." });
    } catch (error) {
      const status = Number(error.status) || 500;
      logger.error("Catalogue editor request failed", error, {
        method: request.method,
        path: requestPath,
        status
      });
      jsonResponse(response, status, {
        error: error.message || "The request failed.",
        details: error.details
      });
    }
  });
  server.on("error", (error) => {
    logger.error("Could not start the catalogue editor", error);
    void logger.flush();
    process.exitCode = 1;
  });
  server.listen(PORT, HOST, () => {
    logger.info("Catalogue editor server started", { host: HOST, port: PORT });
    console.log(`Songbook catalogue editor: http://${HOST}:${PORT}/`);
    console.log("Local-only server. Press Ctrl+C to stop.");
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch(async (error) => {
    logger.error("Could not start the catalogue editor", error);
    await logger.flush();
    process.exitCode = 1;
  });
}
