import { buildExport, parseImport, planMerge } from "../core/backup.js";
import { html, setHtml } from "./html.js";
import { toast } from "./toasts.js";

export async function previewImport(ctx, file) {
  const incoming = parseImport(await file.text(), file.size);
  const local = await ctx.repo.exportAll();
  local.prefs = ctx.repo.getPrefs();
  local.knownIds = ctx.catalog.songs.map((song) => song.id);
  const { report } = planMerge(local, incoming, "merge");
  ctx.ui.importData = incoming;
  ctx.ui.importReport = report;
  const host = document.querySelector("#importPreview");
  if (host) setHtml(host, html`<div class="import-preview">
    <h3>Import preview</h3><p>${report.added} added · ${report.updated} updated · ${report.skipped} skipped · ${report.invalid} invalid</p>
    ${incoming.invalid?.length ? html`<details><summary>Invalid songs</summary><ul>${incoming.invalid.map((item) => html`<li>${item.title || item.id || "Unknown"}: ${item.errors.join(", ")}</li>`)}</ul></details>` : ""}
    <div class="button-row"><button class="button button-primary" type="button" data-action="apply-import" data-mode="merge">Merge</button><button class="button" type="button" data-action="apply-import" data-mode="replace">Replace library</button><button class="button" type="button" data-action="cancel-import">Cancel</button></div>
  </div>`);
}

export async function applyImport(ctx, mode) {
  if (!ctx.ui.importData) return;
  if (mode === "replace" && !(await ctx.confirm({
    title: "Replace this library?",
    message: "The current library, setlists and preferences will be replaced. Your local Gemini key will remain on this device.",
    confirmText: "Replace",
    danger: true
  }))) return;
  const report = await ctx.repo.importAll(ctx.ui.importData, mode);
  ctx.ui.importData = null;
  ctx.ui.importReport = null;
  ctx.refresh();
  toast(`Import complete: ${report.added} added, ${report.updated} updated, ${report.skipped} skipped, ${report.invalid} invalid.`);
}

export function cancelImport(ctx) {
  ctx.ui.importData = null;
  ctx.ui.importReport = null;
  const host = document.querySelector("#importPreview");
  if (host) setHtml(host, "");
}

export async function exportLibrary(ctx) {
  const data = await ctx.repo.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `songbook-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  toast("Backup downloaded.");
}

export async function resetLibrary(ctx) {
  const answer = await ctx.prompt({ title: "Reset local data", label: 'Type "RESET" to continue', value: "" });
  if (answer !== "RESET") return;
  await ctx.repo.resetAll();
  ctx.ui.query = "";
  ctx.ui.searchReturnHash = "";
  ctx.ui.navIds = null;
  ctx.applyTheme("system");
  ctx.router.navigate("/");
  toast("Local library data reset.");
}
