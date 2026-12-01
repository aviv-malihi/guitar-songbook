import { html } from "../html.js";
import { buildManualPrompt as makePrompt, parseAiReply } from "../../core/ai-parse.js";
import { startAi, cancelAi } from "../ai-run.js";
import { toast } from "../toasts.js";

export function render(ctx) {
  const state = ctx.ui.aiAdd || {};
  const ctxPrompt = { artist: state.artist || "", name: state.name || "", category: state.category || "english", notes: state.notes || "" };
  return html`
    <header class="view-header">
      <p class="eyebrow">AI-assisted add</p>
      <h1>Add a song with AI</h1>
      <p>AI providers are contacted only after you approve each request.</p>
    </header>
    <section class="editor-form ai-add-form">
      ${state.error ? html`<p class="form-errors" role="alert">${state.error}</p>` : ""}
      ${state.awaitingApproval ? html`<div class="progress-panel" role="status">Waiting for your approval to contact ${state.awaitingApproval}…</div>` : ""}
      ${state.progress ? html`<div class="progress-panel" role="status"><strong>Asking ${state.progress}…</strong><p id="aiElapsed">${state.elapsed || 0} s</p><button class="button" type="button" data-action="ai-cancel">Cancel request</button></div>` : ""}
      <div class="form-grid">
        <label class="form-field">Language<select data-ai-field="category"><option value="english" ${ctxPrompt.category === "english" ? "selected" : ""}>English</option><option value="hebrew" ${ctxPrompt.category === "hebrew" ? "selected" : ""}>Hebrew</option></select></label>
        <label class="form-field">Artist<input data-ai-field="artist" maxlength="80" value="${ctxPrompt.artist}"></label>
        <label class="form-field">Song name<input data-ai-field="name" maxlength="100" value="${ctxPrompt.name}"></label>
        <label class="form-field">Notes<textarea data-ai-field="notes" maxlength="500">${ctxPrompt.notes}</textarea></label>
      </div>
      <div class="button-row"><button class="button button-primary" type="button" data-action="ai-start" ${state.progress ? "disabled" : ""}>Ask AI</button><button class="button" type="button" data-action="show-manual">Manual AI route</button></div>
      ${state.manual ? html`
        <section class="ai-manual">
          <h2>Use any AI chat</h2>
          <p>Copy this prompt, ask an AI, then paste its JSON reply below.</p>
          <pre class="prompt-box">${makePrompt(ctxPrompt)}</pre>
          <div class="button-row"><button class="button" type="button" data-action="copy-prompt">Copy prompt</button><button class="button" type="button" data-action="parse-pasted">Open pasted reply</button></div>
          <label class="form-field">Paste reply<textarea class="paste-reply" data-ai-reply>${state.reply || ""}</textarea></label>
        </section>` : ""}
      <p class="muted">The artist, song title, notes, and prompt are sent to the provider you approve. No song is saved until you confirm it in the editor.</p>
      <a href="#/new" class="button">Add song manually instead</a>
    </section>`;
}

export const view = {
  render,
  mount() { return () => {}; },
  actions: {
    "ai-start": (_target, ctx) => startAi(ctx),
    "ai-cancel": (_target, ctx) => cancelAi(ctx),
    "show-manual": (_target, ctx) => { ctx.ui.aiAdd.manual = !ctx.ui.aiAdd.manual; ctx.refresh(); },
    "copy-prompt": async (_target, ctx) => {
      const state = ctx.ui.aiAdd;
      try {
        await navigator.clipboard.writeText(makePrompt({
          artist: state.artist || "",
          name: state.name || "",
          category: state.category || "english",
          notes: state.notes || ""
        }));
        toast("Prompt copied.");
      } catch {
        toast("Clipboard access is unavailable; select and copy the prompt.");
      }
    },
    "parse-pasted": (target, ctx) => {
      const state = ctx.ui.aiAdd;
      try {
        const result = parseAiReply(state.reply || "", {
          artist: state.artist || "", name: state.name || "",
          category: state.category || "english", notes: state.notes || ""
        });
        result.song.aiProvider = "Manual (pasted)";
        ctx.ui.draft = result.song;
        ctx.ui.draftPending = true;
        ctx.ui.aiWarnings = result.warnings;
        ctx.router.navigate("/new");
      } catch (error) {
        ctx.ui.aiAdd.error = error.message;
        ctx.refresh();
      }
    }
  },
  input(target, _event, ctx) {
    if (target.matches("[data-ai-field]")) ctx.ui.aiAdd[target.dataset.aiField] = target.value;
    else if (target.matches("[data-ai-reply]")) ctx.ui.aiAdd.reply = target.value;
  },
  change() {}
};
