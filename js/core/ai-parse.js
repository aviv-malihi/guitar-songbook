import { DEFAULT_STRUM } from "../config.js";
import { validateSong } from "./song.js";
export { MASTER_PROMPT } from "./master-prompt.js";
import { MASTER_PROMPT } from "./master-prompt.js";

export function buildUserPrompt({ artist, name, category, notes }) {
  return `Add one song to the songbook using all the rules above. Do NOT create a Word document. Reply with ONLY one JSON object (no markdown, no commentary) shaped like this:
{
  "key": "Fm",
  "tuning": "Standard",
  "bpm": 130,
  "time": "4/4",
  "strum": "${DEFAULT_STRUM}",
  "layout": "easy",
  "easyKey": "Am",
  "altHeader": "",
  "stdHeader": "",
  "rows": [
    { "section": "Intro", "original": "C7 - Ab - Db - Fm x2", "easy": "E7 - C - F - Am x2", "standard": "", "pentatonic": "Fm | Pos 1, 4 (Easy: Am)" }
  ]
}
Field rules:
- layout "easy": barre-chord song. Fill "easyKey" and every row's "easy". Leave "altHeader", "stdHeader" and "standard" empty.
- layout "open": already open chords. Leave "easyKey", "altHeader", "stdHeader", "easy", "standard" empty.
- layout "alt": alternate tuning. The "key" ends with " (Shapes)" (for example "Am (Shapes)"). Fill "altHeader" (for example "Original (Eb Tuning - Shapes)"), "stdHeader" (for example "Standard Tuning (Key: Abm)") and every row's "standard".
- Keys look like Am, F# or Bb. Chords only, never lyrics. Join chords with " - ", use a new line between progression phrases (encode it as \\n in JSON), repeats as x2 or x4, and a final single chord as "-> Am". Do not use spaced "/" or "|" as progression separators; slash chords such as "D/F#" stay intact.
- Use sections such as Intro, Verse, Pre-Chorus, Chorus, Bridge, Outro. Keep the pentatonic text in the style of the example.
- If you are unsure of the exact recording, give the most commonly played version.

Song: ${name}
Artist: ${artist || "(unknown)"}
Language: ${category === "hebrew" ? "Hebrew" : "English"}${notes ? `\nExtra notes from the user: ${notes}` : ""}`;
}

export function buildManualPrompt(ctx) {
  return `${MASTER_PROMPT}\n\n---\n\n${buildUserPrompt(ctx)}`;
}

export function parseAiReply(text, ctx) {
  const value = String(text ?? "").replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let raw;
  try {
    raw = JSON.parse(value);
  } catch {
    const start = value.indexOf("{");
    const end = value.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("The AI reply wasn't valid chord data.");
    try {
      raw = JSON.parse(value.slice(start, end + 1));
    } catch {
      throw new Error("The AI reply wasn't valid chord data.");
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("The AI reply was not a song object.");
  const result = validateSong({
    ...raw,
    artist: ctx.artist,
    name: ctx.name,
    category: ctx.category,
    source: "ai",
    verified: false
  });
  if (result.errors.length) throw new Error(result.errors[0].msg);
  return result;
}
