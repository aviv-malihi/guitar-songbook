import { setHtml } from "./html.js";
import * as home from "./views/home.js";
import * as library from "./views/library.js";
import * as song from "./views/song.js";
import * as editor from "./views/editor.js";
import * as aiAdd from "./views/ai-add.js";
import * as setlists from "./views/setlists.js";
import * as setlist from "./views/setlist.js";
import * as settings from "./views/settings.js";
import * as trash from "./views/trash.js";
import * as notFound from "./views/not-found.js";

const views = {
  home: home.view,
  library: library.view,
  song: song.view,
  editor: editor.view,
  aiAdd: aiAdd.view,
  setlists: setlists.view,
  setlist: setlist.view,
  settings: settings.view,
  trash: trash.view,
  notFound: notFound.view
};

export function parseRoute(hash = globalThis.location?.hash || "#/") {
  const path = String(hash).replace(/^#/, "") || "/";
  const decode = (value) => {
    try { return decodeURIComponent(value); } catch { return ""; }
  };
  if (path === "/" || path === "") return { name: "home" };
  if (path === "/hebrew" || path === "/english") return { name: "library", category: path.slice(1) };
  if (path === "/new") return { name: "editor", id: null };
  if (path === "/new/ai") return { name: "aiAdd" };
  if (path === "/setlists") return { name: "setlists" };
  if (path === "/settings") return { name: "settings" };
  if (path === "/trash") return { name: "trash" };
  let match = path.match(/^\/song\/([^/]+)\/edit$/);
  if (match) return { name: "editor", id: decode(match[1]) };
  match = path.match(/^\/song\/([^/]+)$/);
  if (match) return { name: "song", id: decode(match[1]) };
  match = path.match(/^\/setlist\/([^/]+)\/play\/([^/]+)$/);
  if (match) return { name: "setlist", id: decode(match[1]), playIndex: Number(match[2]), playing: true };
  match = path.match(/^\/setlist\/([^/]+)$/);
  if (match) return { name: "setlist", id: decode(match[1]) };
  return { name: "notFound" };
}

export function createRouter(root, ctx) {
  let cleanup = null;
  let renderedKey = "";
  let currentHash = globalThis.location?.hash || "#/";
  const routeKey = (route) => `${route.name}:${route.id || ""}:${route.playIndex || ""}`;
  const render = () => {
    const route = parseRoute();
    const changed = routeKey(route) !== renderedKey;
    if (changed) {
      cleanup?.();
      cleanup = null;
      ctx.stopSongEffects?.();
    }
    ctx.route = route;
    currentHash = location.hash || "#/";
    if (changed) {
      renderedKey = routeKey(route);
      ctx.prepareRoute?.(route);
    }
    const view = views[route.name] || notFound.view;
    ctx.activeView = view;
    setHtml(root, view.render(ctx, route));
    if (changed) cleanup = view.mount?.(root, ctx, route) || null;
    ctx.refreshShell?.();
    return route;
  };
  const navigate = (path, { replace = false } = {}) => {
    const hash = `#${path.startsWith("/") ? path : `/${path}`}`;
    if (replace) history.replaceState(null, "", hash);
    else if (location.hash !== hash) location.hash = hash;
    else render();
  };
  const onHash = async () => {
    const previous = ctx.route;
    const next = parseRoute();
    if (previous && routeKey(previous) !== routeKey(next) && ctx.beforeRoute) {
      const allowed = await ctx.beforeRoute(previous, next);
      if (!allowed) {
        history.replaceState(null, "", currentHash);
        return;
      }
    }
    render();
  };
  return {
    start() {
      addEventListener("hashchange", onHash);
      render();
      return () => {
        removeEventListener("hashchange", onHash);
        cleanup?.();
        ctx.stopSongEffects?.();
      };
    },
    render,
    navigate,
    get route() { return ctx.route; }
  };
}
