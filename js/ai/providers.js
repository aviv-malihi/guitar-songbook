function httpMessage(status, data) {
  const detail = data?.error?.message ? String(data.error.message).slice(0, 160) : "";
  if (status === 400 && /api key/i.test(detail)) return "Google rejected the API key. Check it in Google AI Studio.";
  if (status === 400) return `Google rejected the request. ${detail}`;
  if (status === 401 || status === 403) return "This API key isn't allowed to use that model. Check the key's permissions.";
  if (status === 404) return "That model name wasn't found. Change the model in Gemini settings.";
  if (status === 429) return "The provider's rate or quota limit was reached. Wait a minute and try again.";
  return `The provider returned an error (${status}). ${detail}`;
}

async function postJson(url, headers, body, signal) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(httpMessage(response.status, data));
  return data;
}

function loadPuter(signal) {
  if (globalThis.puter) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js.puter.com/v2/";
    const cleanup = () => signal?.removeEventListener("abort", abort);
    const abort = () => {
      script.remove();
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };
    script.onload = () => { cleanup(); resolve(); };
    script.onerror = () => { cleanup(); reject(new Error("Puter could not load its script.")); };
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    document.head.append(script);
  });
}

function extractPuterText(reply) {
  const message = reply?.message?.content ?? reply;
  if (typeof message === "string") return message;
  if (Array.isArray(message)) return message.map((part) => part.text || "").join("");
  return "";
}

export async function runProvider(id, { system, user, apiKey, model }, signal) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (id === "gemini") {
    if (!apiKey) throw new Error("A Gemini API key is required.");
    const usedModel = model || "gemini-3.5-flash";
    const data = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(usedModel)}:generateContent`,
      { "x-goog-api-key": apiKey },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", temperature: .2, maxOutputTokens: 8192 }
      },
      signal
    );
    if (data.promptFeedback?.blockReason) throw new Error("Google declined the request. Try adjusting the notes.");
    const text = (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("");
    if (!text) throw new Error("Gemini returned an empty response.");
    return { text, provider: "Gemini", model: usedModel };
  }
  if (id === "pollinations") {
    const data = await postJson("https://text.pollinations.ai/openai", {}, {
      model: "openai",
      jsonMode: true,
      private: true,
      messages: [{ role: "system", content: system }, { role: "user", content: user }]
    }, signal);
    const text = data.choices?.[0]?.message?.content || "";
    if (!text) throw new Error("Pollinations returned an empty response.");
    return { text, provider: "Pollinations", model: data.model || "openai" };
  }
  if (id === "puter") {
    await loadPuter(signal);
    const abort = new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }));
    const reply = await Promise.race([
      globalThis.puter.ai.chat(`${system}\n\n${user}`, { model: "gpt-4.1-nano" }),
      abort
    ]);
    const text = extractPuterText(reply);
    if (!text) throw new Error("Puter returned an empty response.");
    return { text, provider: "Puter", model: "gpt-4.1-nano" };
  }
  throw new Error(`Unknown AI provider: ${id}`);
}
