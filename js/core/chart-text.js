export function formatChart(rows, layout) {
  return (rows || []).map((row) => layout === "open"
    ? `${row.section}: ${row.original} | ${row.pentatonic}`
    : `${row.section}: ${row.original} | ${layout === "alt" ? row.standard : row.easy} | ${row.pentatonic}`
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
    const parts = [];
    let remainder = source;
    for (let i = 0; i < expected - 1; i++) {
      const separator = remainder.indexOf("|");
      if (separator < 0) break;
      parts.push(remainder.slice(0, separator).trim());
      remainder = remainder.slice(separator + 1).trim();
    }
    parts.push(remainder.trim());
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
