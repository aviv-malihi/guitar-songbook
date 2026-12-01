import { DEFAULT_GEMINI_MODEL, DEFAULT_PROVIDER_ORDER, PROVIDER_TIMEOUT, PROVIDERS } from "../config.js";
import { buildUserPrompt, MASTER_PROMPT, parseAiReply } from "../core/ai-parse.js";
import { runProvider } from "../ai/providers.js";

export async function startAi(ctx) {
  const data = ctx.ui.aiAdd || {};
  const artist = String(data.artist || "").trim();
  const name = String(data.name || "").trim();
  if (!name || name.length > 100 || artist.length > 80 || String(data.notes || "").length > 500) {
    ctx.ui.aiAdd.error = "Enter a song name, and keep artist and notes within their length limits.";
    ctx.refresh();
    return;
  }
  const prefs = ctx.repo.getPrefs();
  const settings = prefs.ai?.providers || DEFAULT_PROVIDER_ORDER.map((id, order) => ({ id, enabled: true, order }));
  const candidates = settings.map((item, index) => typeof item === "string"
    ? { id: item, enabled: true, order: index }
    : { id: item.id, enabled: item.enabled !== false, order: item.order ?? index })
    .filter((item) => item.enabled && PROVIDERS.some((provider) => provider.id === item.id))
    .sort((a, b) => a.order - b.order)
    .filter((item) => item.id !== "gemini" || prefs.ai?.key);
  if (!candidates.length) {
    ctx.ui.aiAdd.error = "Enable a provider in Settings. Gemini also requires an API key.";
    ctx.refresh();
    return;
  }
  const user = {
    artist,
    name,
    category: data.category === "hebrew" ? "hebrew" : "english",
    notes: String(data.notes || "").trim()
  };
  const userPrompt = buildUserPrompt(user);
  const consentPrefs = { ...(prefs.ai?.consent || {}) };
  let elapsed;
  try {
    ctx.ui.aiAdd.error = "";
    ctx.ui.aiAdd.progress = "";
    ctx.ui.aiAdd.awaitingApproval = "";
    ctx.refresh();
    for (let index = 0; index < candidates.length; index++) {
      const { id } = candidates[index];
      const provider = PROVIDERS.find((item) => item.id === id);
      if (!consentPrefs[id]) {
        ctx.ui.aiAdd.awaitingApproval = provider.name;
        ctx.refresh();
        const answer = await ctx.consent({ provider: provider.name, sends: true, loadsScript: id === "puter" });
        ctx.ui.aiAdd.awaitingApproval = "";
        if (answer === "cancel") {
          ctx.ui.aiAdd.error = "Request cancelled before anything was sent.";
          ctx.refresh();
          return;
        }
        if (answer === "always") {
          consentPrefs[id] = true;
          await ctx.repo.setPrefs({ ai: { consent: consentPrefs } });
        }
      }
      ctx.ui.aiAdd.elapsed = 0;
      ctx.ui.aiAdd.progress = provider.name;
      ctx.ui.aiAdd.error = "";
      ctx.refresh();
      clearInterval(elapsed);
      elapsed = setInterval(() => {
        ctx.ui.aiAdd.elapsed = (ctx.ui.aiAdd.elapsed || 0) + 1;
        const target = document.querySelector("#aiElapsed");
        if (target) target.textContent = `${ctx.ui.aiAdd.elapsed} s`;
      }, 1000);
      const controller = new AbortController();
      const run = { controller, cancelledByUser: false };
      ctx.runningAi = run;
      const timeoutMs = Number(globalThis.__SONGBOOK_TEST__?.providerTimeout) || PROVIDER_TIMEOUT;
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await runProvider(id, {
          system: MASTER_PROMPT,
          user: userPrompt,
          apiKey: prefs.ai?.key || "",
          model: prefs.ai?.model || DEFAULT_GEMINI_MODEL
        }, controller.signal);
        clearTimeout(timeout);
        const parsed = parseAiReply(response.text, user);
        parsed.song.aiProvider = `${response.provider} (${response.model})`;
        parsed.song.source = "ai";
        parsed.song.verified = false;
        ctx.ui.draft = parsed.song;
        ctx.ui.draftPending = true;
        ctx.ui.editorDirty = false;
        ctx.ui.aiWarnings = parsed.warnings;
        ctx.ui.aiAdd.progress = "";
        ctx.router.navigate("/new");
        return;
      } catch (error) {
        clearTimeout(timeout);
        clearInterval(elapsed);
        if (run.cancelledByUser) {
          ctx.ui.aiAdd.error = "Request cancelled.";
          break;
        }
        const next = candidates[index + 1];
        const reason = controller.signal.aborted ? "The provider timed out." : error.message;
        if (!next) {
          ctx.ui.aiAdd.error = `${provider.name} failed: ${reason} Use the manual route or try again later.`;
          break;
        }
        const nextProvider = PROVIDERS.find((item) => item.id === next.id);
        const accepted = await ctx.confirm({
          title: `${provider.name} could not generate a chart`,
          message: `${reason} Try ${nextProvider.name} next?`,
          confirmText: "Try next provider"
        });
        if (!accepted) {
          ctx.ui.aiAdd.error = "Request stopped. You can use the manual AI route instead.";
          break;
        }
      } finally {
        clearInterval(elapsed);
        if (ctx.runningAi === run) ctx.runningAi = null;
      }
    }
  } finally {
    clearInterval(elapsed);
    ctx.ui.aiAdd.awaitingApproval = "";
    ctx.ui.aiAdd.progress = "";
    ctx.refresh();
  }
}

export function cancelAi(ctx) {
  if (!ctx.runningAi) return;
  ctx.runningAi.cancelledByUser = true;
  ctx.runningAi.controller.abort();
}
