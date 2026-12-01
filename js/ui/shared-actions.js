import { DEFAULT_PROVIDER_ORDER } from "../config.js";
import { newId } from "../core/song.js";
import { closeDrawer, setDrawerOpen } from "./shell.js";

export function reorder(values, from, to) {
  const list = [...values];
  if (to < 0 || from < 0 || to >= list.length || from >= list.length) return list;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return list;
}

export async function createSetlist(ctx) {
  const name = await ctx.prompt({ title: "Create a setlist", label: "Setlist name", value: "Tonight" });
  if (!name) return;
  const list = await ctx.repo.saveSetlist({
    id: newId(name, ctx.repo.listSetlists().map((item) => item.id)),
    name,
    songIds: []
  });
  ctx.router.navigate(`/setlist/${encodeURIComponent(list.id)}`);
}

export function shellActions(ctx) {
  return {
    "drawer-open": () => setDrawerOpen(true),
    "drawer-close": closeDrawer,
    "search-open": () => {
      document.querySelector("#topbar").classList.add("search-open");
      document.querySelector("#searchInput")?.focus();
    },
    "sidebar-tab": (target) => {
      ctx.ui.sidebarTab = target.dataset.tab;
      ctx.ui.favoritesOnly = ctx.ui.sidebarTab === "favorites";
      closeDrawer();
      if (ctx.ui.sidebarTab === "setlists") ctx.router.navigate("/setlists");
      else if (!ctx.ui.query) ctx.router.navigate(`/${ctx.ui.sidebarTab === "favorites" ? "hebrew" : ctx.ui.sidebarTab}`);
      else ctx.refresh();
    },
    "filter-favorites": () => {
      ctx.ui.favoritesOnly = !ctx.ui.favoritesOnly;
      ctx.refresh();
    },
    "filter-mine": () => {
      ctx.ui.mineOnly = !ctx.ui.mineOnly;
      ctx.refresh();
    },
    "clear-search": () => {
      ctx.ui.query = "";
      ctx.ui.navIds = null;
      ctx.ui.searchReturnHash = "";
      document.querySelector("#searchInput").value = "";
      ctx.refresh();
    },
    "clear-filters": () => {
      ctx.ui.favoritesOnly = false;
      ctx.ui.mineOnly = false;
      ctx.ui.layoutFilter = "";
      ctx.refresh();
    },
    "theme-toggle": async () => {
      const current = ctx.repo.getPrefs().theme || "system";
      const next = current === "dark" ? "light" : current === "light" ? "system" : matchMedia("(prefers-color-scheme: dark)").matches ? "light" : "dark";
      await ctx.repo.setPrefs({ theme: next });
      ctx.applyTheme(next);
      ctx.refresh();
    },
    "reload-update": async () => {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration?.waiting) {
        ctx.ui.reloadWhenControlled = true;
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
      } else location.reload();
    }
  };
}

export function commonSongActions() {
  return {
    favorite: async (target, ctx) => {
      await ctx.repo.toggleFav(target.dataset.id);
      ctx.refresh();
    }
  };
}

export async function updateProviderPrefs(ctx, change) {
  const prefs = ctx.repo.getPrefs();
  const existing = prefs.ai?.providers || DEFAULT_PROVIDER_ORDER.map((id, order) => ({ id, enabled: true, order }));
  const normalized = DEFAULT_PROVIDER_ORDER.map((id, order) => {
    const item = existing.find((entry) => (typeof entry === "string" ? entry : entry.id) === id);
    return { id, enabled: item ? typeof item === "string" || item.enabled !== false : true, order: item?.order ?? order };
  });
  await ctx.repo.setPrefs({ ai: { providers: change(normalized).map((item, order) => ({ ...item, order })) } });
  ctx.refresh();
}
