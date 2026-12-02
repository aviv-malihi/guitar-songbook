import { filterSongs, sortSongs } from "./core/search.js";
import { createLogger, installGlobalErrorLogging } from "./core/logging.js";
import { createRepo } from "./data/repo.js";
import { openStorage } from "./data/storage.js";
import { closeDrawer, initShell, trapDrawerFocus, updateShell } from "./ui/shell.js";
import { confirm, consent, prompt } from "./ui/dialogs.js";
import { setHtml, html } from "./ui/html.js";
import { createRouter } from "./ui/router.js";
import { createPulse } from "./ui/pulse.js";
import { createStageMode } from "./ui/stage-mode.js";
import { shellActions } from "./ui/shared-actions.js";
import { registerServiceWorker } from "./ui/service-worker.js";
import { toast } from "./ui/toasts.js";
import { blankSong } from "./ui/views/editor.js";

const ui = {
  query: "", searchReturnHash: "", sidebarTab: "hebrew", sort: "artist",
  favoritesOnly: false, mineOnly: false, layoutFilter: "", navIds: null,
  modeBySong: {}, practice: {}, aiAdd: {}, pasteMode: false, editorDirty: false,
  editorPanel: "form"
};
const logger = createLogger();
installGlobalErrorLogging(logger);
let ctx;
let router;
let pulse;
let stageMode;
const banners = { storage: "", warnings: [], update: false };

function applyTheme(theme) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function showBanners() {
  const items = [];
  if (banners.storage) items.push(html`<span>${banners.storage}</span>`);
  if (banners.warnings.length) items.push(html`<span>${banners.warnings.join(" ")}</span>`);
  if (banners.update) items.push(html`<span>A new version is ready.</span><button class="button" type="button" data-action="reload-update">Reload to update</button>`);
  setHtml(document.querySelector("#banner"), items.length ? html`<div class="banner ${banners.storage ? "banner-error" : ""}">${items}</div>` : "");
}

function prepareRoute(route) {
  if (route.name === "song") ctx.repo.touch(route.id);
  if (route.name === "setlist" && route.playing) {
    const list = ctx.repo.getSetlist(route.id);
    const id = list?.songIds.filter((songId) => ctx.repo.get(songId))[route.playIndex - 1];
    if (id) ctx.repo.touch(id);
  }
  if (route.name !== "editor") return;
  const key = route.id || "new";
  if (ui.draftPending) {
    ui.draftPending = false;
    ui.draftRouteKey = key;
    ui.editorPanel = "form";
    return;
  }
  if (ui.draftRouteKey === key) return;
  ui.draft = route.id ? structuredClone(ctx.repo.get(route.id) || blankSong()) : blankSong();
  ui.draftRouteKey = key;
  ui.editorDirty = false;
  ui.pasteMode = false;
  ui.chartText = "";
  ui.editorPanel = "form";
}

async function beforeRoute(previous, next) {
  if (previous?.name === "editor" && ui.editorDirty &&
      `${previous.name}:${previous.id || ""}` !== `${next.name}:${next.id || ""}`) {
    const discard = await confirm({
      title: "Discard unsaved changes?",
      message: "Your changes have not been saved.",
      confirmText: "Discard",
      danger: true
    });
    if (!discard) return false;
  }
  if (previous?.name === "editor" && previous !== next) {
    ui.editorDirty = false;
    ui.draft = null;
    ui.draftRouteKey = "";
    ui.pasteMode = false;
  }
  closeDrawer();
  return true;
}

function refresh() {
  router.render();
}

function search(value) {
  const query = String(value || "");
  if (query && !ui.query) {
    ui.searchReturnHash = location.hash || "#/";
    if (ctx.route?.name !== "library") ui.sidebarTab = "hebrew";
  }
  ui.query = query;
  if (query) {
    if (ctx.route?.name !== "library") router.navigate("/hebrew");
    else refresh();
    return;
  }
  ui.navIds = null;
  if (ui.searchReturnHash) {
    const previous = ui.searchReturnHash;
    ui.searchReturnHash = "";
    if (previous !== location.hash) {
      history.replaceState(null, "", previous);
      refresh();
      return;
    }
  }
  refresh();
}

function songIdsFor(id) {
  const song = ctx.repo.get(id);
  if (!song || !ui.query) return null;
  return sortSongs(filterSongs(ctx.repo.list(), { query: ui.query }), "artist")
    .filter((item) => item.category === song.category).map((item) => item.id);
}

async function dispatch(target, event) {
  const name = target.dataset.action;
  const handler = ctx.activeView?.actions?.[name] || ctx.sharedActions[name];
  if (handler) await handler(target, ctx, event);
}

function bindEvents() {
  document.addEventListener("click", async (event) => {
    const openMoreMenu = document.querySelector("details.more-menu[open]");
    if (openMoreMenu && !openMoreMenu.contains(event.target)) openMoreMenu.open = false;
    if (event.target.closest("#sidebarBackdrop")) {
      closeDrawer();
      return;
    }
    const action = event.target.closest("[data-action]");
    if (action) {
      if (action.tagName === "A") event.preventDefault();
      action.closest("details.more-menu")?.removeAttribute("open");
      try { await dispatch(action, event); }
      catch (error) {
        logger.error("UI action failed", error, { action: action.dataset.action || "unknown" });
        toast(error.message || "The action could not be completed.");
      }
      return;
    }
    const link = event.target.closest("a[href^='#/']");
    if (!link) return;
    if (link.dataset.songId) ui.navIds = songIdsFor(link.dataset.songId);
    if (!ui.query && !ctx.route?.playing) ui.navIds = null;
    if (link.hasAttribute("data-sidebar-close")) closeDrawer();
    if (event.target.closest("#sidebarBackdrop")) closeDrawer();
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "searchInput") search(event.target.value);
    else ctx.activeView?.input?.(event.target, event, ctx);
  });
  document.addEventListener("change", (event) => {
    Promise.resolve(ctx.activeView?.change?.(event.target, ctx, event))
      .catch((error) => {
        logger.error("UI change failed", error);
        toast(error.message || "The change could not be saved.");
      });
  });
  document.addEventListener("keydown", (event) => {
    trapDrawerFocus(event);
    if (event.key === "Escape" && document.querySelector("#sidebar")?.classList.contains("open")) {
      closeDrawer();
      return;
    }
    if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      document.querySelector("#searchInput")?.focus();
      return;
    }
    if (event.key === "Escape" && document.activeElement?.id === "searchInput") {
      if (ui.query) {
        document.querySelector("#searchInput").value = "";
        search("");
      } else document.querySelector("#topbar").classList.remove("search-open");
      return;
    }
    if (!["ArrowLeft", "ArrowRight"].includes(event.key) ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    if (ctx.route?.name === "setlist" && ctx.route.playing) {
      const list = ctx.repo.getSetlist(ctx.route.id);
      const count = list?.songIds.filter((id) => ctx.repo.get(id)).length || 0;
      const next = ctx.route.playIndex + (event.key === "ArrowRight" ? 1 : -1);
      if (next >= 1 && next <= count) router.navigate(`/setlist/${encodeURIComponent(ctx.route.id)}/play/${next}`);
    } else if (ctx.route?.name === "song") {
      const song = ctx.repo.get(ctx.route.id);
      const ids = ui.navIds?.length ? ui.navIds : ctx.repo.list().filter((item) => item.category === song?.category).map((item) => item.id);
      const index = ids.indexOf(ctx.route.id);
      const next = ids[index + (event.key === "ArrowRight" ? 1 : -1)];
      if (next) router.navigate(`/song/${encodeURIComponent(next)}`);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      pulse.stop();
      ui.pulseSong = "";
    }
  });
}

async function main() {
  const response = await fetch(new URL("../data/songs.json", import.meta.url));
  if (!response.ok) throw new Error(`Could not load songs (${response.status}).`);
  const catalog = await response.json();
  const storage = await openStorage();
  const repo = createRepo(storage);
  const v1GetItem = (key) => {
    try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
  };
  const initialized = await repo.init(catalog.songs, { v1GetItem });
  logger.info("Songbook started", { storage: storage.kind });
  if (initialized.warnings.length) {
    logger.warn("Songbook initialized with warnings", { warnings: initialized.warnings });
  }
  ctx = {
    repo, catalog, storageKind: storage.kind, ui, logger,
    refresh, applyTheme, toast, confirm, prompt, consent,
    refreshShell: () => updateShell(ctx),
    prepareRoute,
    beforeRoute,
    stopSongEffects() {
      pulse?.stop();
      ui.pulseSong = "";
      stageMode?.exit();
    }
  };
  pulse = createPulse();
  stageMode = createStageMode(repo);
  ctx.pulse = pulse;
  ctx.stageMode = stageMode;
  ctx.sharedActions = shellActions(ctx);
  applyTheme(repo.getPrefs().theme || "system");
  banners.storage = storage.kind === "idb" ? "" : storage.kind === "local"
    ? "Using localStorage. Keep a backup of your songbook."
    : "Changes won't be saved on this device because persistent storage is unavailable.";
  banners.warnings = initialized.warnings;
  showBanners();
  initShell(ctx);
  router = createRouter(document.querySelector("#view"), ctx);
  ctx.router = router;
  bindEvents();
  router.start();
  registerServiceWorker({
    ui,
    onUpdate() { banners.update = true; showBanners(); },
    onWarning(message) {
      logger.warn("Service worker registration warning", { message });
      banners.warnings.push(message);
      showBanners();
    }
  });
}

main().catch((error) => {
  logger.error("Songbook startup failed", error);
  const root = document.querySelector("#view");
  if (root) setHtml(root, html`<section class="empty-state"><h1>Songbook could not start</h1><p>${error.message}</p><a class="button" href="./">Reload</a></section>`);
});
