import { APP_VERSION, DEFAULT_GEMINI_MODEL, PROVIDERS, REPO_URL } from "../../config.js";
import { MASTER_PROMPT } from "../../core/ai-parse.js";
import { html } from "../html.js";
import { clearLogEntries, downloadStoredLogs } from "../../core/logging.js";
import { updateProviderPrefs } from "../shared-actions.js";
import { cancelImport, applyImport, exportLibrary, previewImport, resetLibrary } from "../backup-flow.js";
import { toast } from "../toasts.js";
import { printBook } from "../print.js";

export function render(ctx) {
  const prefs = ctx.repo.getPrefs();
  const ai = prefs.ai || {};
  const providers = ai.providers || PROVIDERS.map(({ id, enabled }, order) => ({ id, enabled, order }));
  const providerOrder = (id) => providers.findIndex((item) => (typeof item === "string" ? item : item.id) === id);
  const orderedProviders = [...PROVIDERS].sort((a, b) =>
    (providerOrder(a.id) < 0 ? PROVIDERS.findIndex((item) => item.id === a.id) : providerOrder(a.id)) -
    (providerOrder(b.id) < 0 ? PROVIDERS.findIndex((item) => item.id === b.id) : providerOrder(b.id))
  );
  const hidden = ctx.catalog.songs.filter((song) => ctx.repo.status(song.id).hidden).length;
  const counts = {
    hebrew: ctx.repo.list().filter((song) => song.category === "hebrew").length,
    english: ctx.repo.list().filter((song) => song.category === "english").length
  };
  return html`
    <header class="view-header"><p class="eyebrow">Your preferences</p><h1>Settings</h1><p class="muted">Settings and data stay in this browser unless you export them.</p></header>
    <section class="settings-section">
      <h2>Display</h2>
      <div class="form-grid">
        <label class="form-field">Theme<select data-pref="theme"><option value="system" ${prefs.theme === "system" || !prefs.theme ? "selected" : ""}>System</option><option value="light" ${prefs.theme === "light" ? "selected" : ""}>Light</option><option value="dark" ${prefs.theme === "dark" ? "selected" : ""}>Dark</option></select></label>
        <label class="form-field">Default chord display<select data-pref="displayMode"><option value="original" ${prefs.displayMode === "original" ? "selected" : ""}>Original</option><option value="easy" ${prefs.displayMode === "easy" ? "selected" : ""}>Easy / Standard</option><option value="both" ${prefs.displayMode === "both" ? "selected" : ""}>Both</option></select></label>
        <label class="form-field">Stage font size<input type="number" data-pref="stageFont" min="18" max="48" value="${prefs.stageFont || 28}"></label>
        <label class="form-field">Auto-scroll speed<input type="number" data-pref="autoscrollSpeed" min="1" max="10" value="${prefs.autoscrollSpeed || 3}"></label>
      </div>
      <button class="chip" type="button" data-action="toggle-sound" aria-pressed="${prefs.sound !== false}">Pulse sound <span>${prefs.sound === false ? "Off" : "On"}</span></button>
    </section>
    <section class="settings-section">
      <h2>AI providers</h2>
      <p class="muted">Requests always require consent unless you have enabled “Always allow” for that provider.</p>
      <div class="provider-settings">${orderedProviders.map(({ id, name }) => {
        const value = providers.find((item) => (typeof item === "string" ? item : item.id) === id);
        const enabled = value ? typeof value === "string" || value.enabled !== false : true;
        return html`<div class="provider-row">
          <label><input type="checkbox" data-provider-enabled="${id}" ${enabled ? "checked" : ""}> ${name}</label>
          <button class="icon-button" type="button" data-action="provider-order" data-provider="${id}" data-step="-1" aria-label="Move ${name} up">↑</button>
          <button class="icon-button" type="button" data-action="provider-order" data-provider="${id}" data-step="1" aria-label="Move ${name} down">↓</button>
          ${ai.consent?.[id] ? html`<button class="button" type="button" data-action="revoke-consent" data-provider="${id}">Revoke consent</button>` : ""}
        </div>`;
      })}</div>
      <label class="form-field">Gemini API key<input type="password" autocomplete="off" data-pref-ai="key" value="${ai.key || ""}" placeholder="Session only unless remembered"></label>
      <label class="verified-check"><input type="checkbox" data-pref-ai="keyRemembered" ${ai.keyRemembered ? "checked" : ""}> Remember on this device</label>
      <p class="notice">A remembered key is stored unencrypted in this browser. Do not use a shared device.</p>
      <label class="form-field">Gemini model<input data-pref-ai="model" value="${ai.model || DEFAULT_GEMINI_MODEL}"></label>
      <button class="button" type="button" data-action="forget-key">Forget key</button>
      <details><summary>Master prompt</summary><pre class="prompt-box">${MASTER_PROMPT}</pre><button class="button" type="button" data-action="copy-master-prompt">Copy master prompt</button></details>
    </section>
    <section class="settings-section">
      <h2>Library and backup</h2>
      <p>${counts.hebrew} Hebrew · ${counts.english} English · ${ctx.repo.list().length} total songs</p>
      <div class="button-row">
        <button class="button" type="button" data-action="export-library">Export JSON</button>
        <label class="button file-button">Import JSON<input type="file" accept="application/json,.json" data-import-file></label>
        <button class="button" type="button" data-action="restore-hidden">Restore hidden built-in songs (${hidden})</button>
      </div>
      <div id="importPreview"></div>
    </section>
    <section class="settings-section">
      <h2>Diagnostics</h2>
      <p class="muted">Recent technical events are kept on this device (up to 500 entries). Download the log when reporting a problem.</p>
      <div class="button-row">
        <button class="button" type="button" data-action="export-diagnostics">Download debug log</button>
        <button class="button button-quiet" type="button" data-action="clear-diagnostics">Clear log</button>
      </div>
    </section>
    <section class="settings-section">
      <h2>About</h2>
      <p>Songbook ${APP_VERSION} · ${ctx.storageKind} storage</p>
      ${REPO_URL ? html`<p><a href="${REPO_URL}" target="_blank" rel="noreferrer">Project repository</a></p>` : ""}
      <button class="button" type="button" data-action="print-book">Print full book</button>
    </section>
    <section class="settings-section">
      <h2>Reset data</h2>
      <p class="muted">This clears local edits, preferences, setlists and hidden/trash state.</p>
      <button class="button button-danger" type="button" data-action="reset-library">Reset all local data</button>
    </section>`;
}

export const view = {
  render,
  mount() { return () => {}; },
  actions: {
    "export-library": (_target, ctx) => exportLibrary(ctx),
    "apply-import": (target, ctx) => applyImport(ctx, target.dataset.mode),
    "cancel-import": (_target, ctx) => cancelImport(ctx),
    "restore-hidden": async (_target, ctx) => {
      const count = await ctx.repo.restoreHidden();
      ctx.refresh();
      toast(`${count} hidden built-in songs restored.`);
    },
    "reset-library": (_target, ctx) => resetLibrary(ctx),
    "export-diagnostics": (_target, ctx) => {
      try {
        downloadStoredLogs();
        toast("Debug log downloaded.");
      } catch (error) {
        ctx.logger.error("Could not export diagnostics", error);
        toast(`Could not download debug log: ${error.message}`);
      }
    },
    "clear-diagnostics": async (_target, ctx) => {
      if (!(await ctx.confirm({
        title: "Clear debug log?",
        message: "This removes the diagnostics log stored in this browser.",
        confirmText: "Clear log",
        danger: true
      }))) return;
      if (!clearLogEntries()) {
        toast("Could not clear the debug log.");
        return;
      }
      toast("Debug log cleared.");
    },
    "toggle-sound": async (_target, ctx) => {
      const sound = ctx.repo.getPrefs().sound === false;
      await ctx.repo.setPrefs({ sound });
      ctx.refresh();
    },
    "revoke-consent": async (target, ctx) => {
      const consent = { ...(ctx.repo.getPrefs().ai?.consent || {}) };
      consent[target.dataset.provider] = false;
      await ctx.repo.setPrefs({ ai: { consent } });
      ctx.refresh();
    },
    "forget-key": async (_target, ctx) => {
      await ctx.repo.setPrefs({ ai: { key: "", keyRemembered: false } });
      ctx.refresh();
      toast("Gemini key forgotten for this session.");
    },
    "provider-order": async (target, ctx) => updateProviderPrefs(ctx, (items) => {
      const index = items.findIndex((item) => item.id === target.dataset.provider);
      const next = [...items];
      const to = index + Number(target.dataset.step);
      if (to < 0 || to >= next.length) return next;
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    }),
    "copy-master-prompt": async (_target) => {
      try { await navigator.clipboard.writeText(MASTER_PROMPT); toast("Prompt copied."); }
      catch { toast("Clipboard access is unavailable; select and copy the prompt."); }
    },
    "print-book": (_target, ctx) => {
      ctx.stopSongEffects();
      printBook(ctx.repo.list());
    }
  },
  input() {},
  async change(target, ctx) {
    if (target.matches("[data-pref]")) {
      const field = target.dataset.pref;
      const value = target.type === "number" ? Number(target.value) : target.value;
      await ctx.repo.setPrefs({ [field]: value });
      if (field === "theme") ctx.applyTheme(value);
      ctx.refresh();
    } else if (target.matches("[data-pref-ai]")) {
      const field = target.dataset.prefAi;
      const value = target.type === "checkbox" ? target.checked : target.value;
      await ctx.repo.setPrefs({ ai: { [field]: value } });
      ctx.refresh();
    } else if (target.matches("[data-provider-enabled]")) {
      await updateProviderPrefs(ctx, (items) => items.map((item) =>
        item.id === target.dataset.providerEnabled ? { ...item, enabled: target.checked } : item));
    } else if (target.matches("[data-import-file]") && target.files?.[0]) {
      try { await previewImport(ctx, target.files[0]); }
      catch (error) { toast(error.message); }
      target.value = "";
    }
  }
};
