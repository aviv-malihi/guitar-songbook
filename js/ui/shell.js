import { filterSongs, sortSongs } from "../core/search.js";
import { html, setHtml } from "./html.js";

const tabs = [
  ["hebrew", "Hebrew"],
  ["english", "English"],
  ["favorites", "★"],
  ["setlists", "Setlists"]
];

export function initShell(ctx) {
  setHtml(document.querySelector("#topbar"), html`
    <button class="mobile-menu-button" type="button" aria-label="Open navigation" aria-expanded="false" data-action="drawer-open">☰</button>
    <a class="brand-cluster" href="#/" aria-label="Songbook home">
      <img class="brand-mark" src="./assets/icons/icon.svg" alt="">
      <span class="brand-copy"><span class="brand-name">SONGBOOK</span><span class="brand-owner">AVIV MALIHI</span></span>
    </a>
    <div class="top-search">
      <label class="sr-only" for="searchInput">Search songs, artists, keys and tunings</label>
      <div class="search-wrap"><span class="search-icon" aria-hidden="true">⌕</span><input id="searchInput" type="search" placeholder="Search songs, artists or keys…" autocomplete="off"></div>
    </div>
    <div class="topbar-actions">
      <button class="mobile-search-button topbar-button" type="button" aria-label="Open search" data-action="search-open">⌕</button>
      <a class="topbar-button" href="#/setlists"><span class="topbar-button-label">Setlists</span><span aria-hidden="true">♫</span></a>
      <a class="topbar-button" href="#/settings" aria-label="Settings">⚙</a>
      <button class="topbar-button theme-button" type="button" data-action="theme-toggle" aria-label="Toggle theme">◐</button>
    </div>`);
  updateShell(ctx);
}

export function updateShell(ctx) {
  const currentSong = ctx.route?.name === "song" ? ctx.route.id : null;
  const currentTab = ctx.ui.sidebarTab || (ctx.route?.category || (ctx.route?.name === "setlists" || ctx.route?.name === "setlist" ? "setlists" : "hebrew"));
  const counts = Object.fromEntries(["hebrew", "english"].map((category) => [
    category, ctx.repo.list().filter((song) => song.category === category).length
  ]));
  const all = ctx.repo.list();
  const theme = ctx.repo.getPrefs().theme || "system";
  const themeText = theme[0].toUpperCase() + theme.slice(1);
  const themeIcon = theme === "dark" ? "☾" : "☀";
  const baseSongs = ctx.ui.query
    ? filterSongs(all, { query: ctx.ui.query })
    : currentTab === "favorites"
      ? all.filter((song) => ctx.repo.isFav(song.id))
      : ["hebrew", "english"].includes(currentTab)
        ? all.filter((song) => song.category === currentTab)
        : [];
  const ordered = sortSongs(baseSongs, "artist");
  setHtml(document.querySelector("#sidebar"), html`
    <div class="sidebar-tabs" role="tablist" aria-label="Song library">
      ${tabs.map(([id, label]) => html`<button type="button" class="sidebar-tab" role="tab" id="tab-${id}" aria-selected="${currentTab === id}" aria-controls="sidebarScroll" data-action="sidebar-tab" data-tab="${id}">
        ${label}${counts[id] !== undefined ? html` <span class="tab-count">${counts[id]}</span>` : ""}
      </button>`)}
    </div>
    <div class="sidebar-tools">
      <div class="sidebar-controls">
        <button type="button" class="chip" aria-pressed="${ctx.ui.favoritesOnly}" data-action="filter-favorites">★</button>
        <select class="select-control" aria-label="Filter layout" data-filter-layout>
          <option value="">All layouts</option><option value="easy" ${ctx.ui.layoutFilter === "easy" ? "selected" : ""}>Easy</option><option value="open" ${ctx.ui.layoutFilter === "open" ? "selected" : ""}>Open</option><option value="alt" ${ctx.ui.layoutFilter === "alt" ? "selected" : ""}>Alt tuning</option>
        </select>
        <button type="button" class="chip" aria-pressed="${ctx.ui.mineOnly}" data-action="filter-mine">Mine</button>
      </div>
    </div>
    <div id="sidebarScroll" class="sidebar-scroll" role="tabpanel" aria-labelledby="tab-${currentTab}">
      ${currentTab === "setlists" && !ctx.ui.query ? html`<div class="sidebar-song-list">${ctx.repo.listSetlists().map((list) => html`<a class="sidebar-song" href="#/setlist/${encodeURIComponent(list.id)}" data-sidebar-close>${list.name}<small>${list.songIds.length} songs</small></a>`)}</div>`
        : ordered.length ? html`<div class="sidebar-song-list">${ordered.map((song) => html`
          <a class="sidebar-song ${currentSong === song.id ? "selected" : ""}" href="#/song/${encodeURIComponent(song.id)}" data-song-id="${song.id}" aria-current="${currentSong === song.id ? "page" : "false"}" data-sidebar-close>
            <span class="${song.category === "hebrew" ? "hebrew-text" : ""}">${song.name}</span><small>${song.artist} · ${song.key}</small>
          </a>`)}
        </div>` : html`<p class="muted sidebar-empty">${ctx.ui.query ? "No matching songs." : currentTab === "favorites" ? "Star a song to find it here." : "No songs in this list."}</p>`}
    </div>
    <div class="sidebar-add">
      <div class="sidebar-add-menu">
        <a class="button button-primary" href="#/new">＋ Add song</a>
      <div class="add-shortcuts">
          <a class="button" href="#/new/ai">AI</a>
          <a class="button" href="#/new">Manual</a>
          <a class="button" href="#/settings">Import</a>
        </div>
      </div>
    </div>
    <div class="sidebar-footer">
      <button class="sidebar-link theme-in-drawer" type="button" data-action="theme-toggle">◐ Theme</button>
      <a class="sidebar-link" href="#/trash">Trash</a><a class="sidebar-link" href="#/settings">Settings</a>
    </div>`);
  const input = document.querySelector("#searchInput");
  if (input && input.value !== ctx.ui.query) input.value = ctx.ui.query || "";
  const themeButton = document.querySelector(".theme-button");
  if (themeButton) {
    themeButton.textContent = themeIcon;
    themeButton.setAttribute("aria-label", `Theme: ${themeText}`);
    themeButton.title = `Theme: ${themeText}`;
  }
  const drawerTheme = document.querySelector(".theme-in-drawer");
  if (drawerTheme) {
    drawerTheme.textContent = `${themeIcon} Theme: ${themeText}`;
    drawerTheme.setAttribute("aria-label", `Theme: ${themeText}`);
  }
  document.querySelector("#sidebar").inert = matchMedia("(max-width: 899px)").matches && !document.querySelector("#sidebar").classList.contains("open");
}

export function setDrawerOpen(open) {
  const sidebar = document.querySelector("#sidebar");
  const wasOpen = sidebar?.classList.contains("open");
  const backdrop = document.querySelector("#sidebarBackdrop");
  const menu = document.querySelector("[data-action='drawer-open']");
  sidebar?.classList.toggle("open", open);
  backdrop?.classList.toggle("open", open);
  if (menu) menu.setAttribute("aria-expanded", String(open));
  if (sidebar) sidebar.inert = matchMedia("(max-width: 899px)").matches && !open;
  const stage = document.querySelector("#stage");
  if (stage) stage.inert = matchMedia("(max-width: 899px)").matches && open;
  if (wasOpen === open) return;
  if (open) sidebar?.querySelector(".sidebar-tab")?.focus();
  else if (wasOpen) menu?.focus();
}

export function closeDrawer() {
  setDrawerOpen(false);
}

export function trapDrawerFocus(event) {
  const sidebar = document.querySelector("#sidebar");
  if (event.key !== "Tab" || !sidebar?.classList.contains("open")) return;
  const items = [...sidebar.querySelectorAll("a, button, input, select, [tabindex='0']")].filter((item) => !item.disabled && !item.hidden);
  if (!items.length) return;
  const first = items[0];
  const last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
