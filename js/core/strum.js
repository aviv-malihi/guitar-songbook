export function parseStrum(strumRaw) {
  const paren = String(strumRaw || "").match(/\(([DU\s]+)\)/i);
  const letters = paren
    ? paren[1].trim().split(/\s+/).map((c) => c.toUpperCase())
    : (String(strumRaw || "").match(/[↓↑]/g) || []).map((a) => a === "↑" ? "U" : "D");
  return letters.map((letter) => ({
    dir: letter === "U" ? "up" : "down",
    arrow: letter === "U" ? "↑" : "↓",
    letter
  }));
}
