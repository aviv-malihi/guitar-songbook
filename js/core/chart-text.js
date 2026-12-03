function escapeField(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/\|/g, "\\|");
}

function unescapeField(value) {
  return value.replace(/\\([\\|n])/g, (_, escaped) => escaped === "n" ? "\n" : escaped);
}

function splitColumns(source, expected) {
  const parts = [];
  let start = 0;
  for (let index = 0; index < source.length; index++) {
    if (source[index] === "\\" && ["\\", "|", "n"].includes(source[index + 1])) {
      index++;
      continue;
    }
    if (source[index] === "|" && parts.length < expected - 1) {
      parts.push(unescapeField(source.slice(start, index)).trim());
      start = index + 1;
    }
  }
  parts.push(unescapeField(source.slice(start)).trim());
  return parts;
}

export function formatChart(rows, layout) {
  return (rows || []).map((row) => layout === "open"
    ? `${row.section}: ${escapeField(row.original)} | ${escapeField(row.pentatonic)}`
    : `${row.section}: ${escapeField(row.original)} | ${escapeField(layout === "alt" ? row.standard : row.easy)} | ${escapeField(row.pentatonic)}`
  ).join("\n");
}

export function parseChart(text, layout) {
  const rows = [];
  const errors = [];
  const expected = layout === "open" ? 2 : 3;
  String(text ?? "").split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const colon = line.indexOf(":");
    if (colon < 1) {
      errors.push({ line: index + 1, msg: "Expected “Section: chords | …”." });
      return;
    }
    const section = line.slice(0, colon).trim();
    const source = line.slice(colon + 1).trim();
    const parts = splitColumns(source, expected);
    if (!section || parts.length !== expected || parts.some((part) => !part)) {
      errors.push({ line: index + 1, msg: `Expected a section and ${expected} non-empty columns.` });
      return;
    }
    rows.push(layout === "open"
      ? { section, original: parts[0], pentatonic: parts[1] }
      : { section, original: parts[0], [layout === "alt" ? "standard" : "easy"]: parts[1], pentatonic: parts[2] });
  });
  return { rows, errors };
}
