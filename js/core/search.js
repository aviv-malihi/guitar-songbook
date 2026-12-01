const norm = (value) => String(value ?? "").normalize("NFKD")
  .replace(/[\u0591-\u05C7\u0300-\u036f]/g, "").toLowerCase()
  .replace(/['’`\u05F3\u05F4"]/g, "").replace(/[^\p{L}\p{N}#]+/gu, " ").trim();

export function normalizeText(value) {
  return norm(value);
}

export function matchSong(song, query) {
  const haystack = norm([song.artist, song.name, song.title, song.key, song.tuning].join(" "));
  const flat = haystack.replace(/ /g, "");
  return norm(query).split(" ").filter(Boolean).every((term) => haystack.includes(term) || flat.includes(term));
}

export function sortSongs(songs, by = "artist") {
  const collators = {
    hebrew: new Intl.Collator("he", { sensitivity: "base", numeric: true }),
    english: new Intl.Collator("en", { sensitivity: "base", numeric: true })
  };
  const compare = (a, b, field) => collators[a.category === "hebrew" ? "hebrew" : "english"].compare(String(a[field] ?? ""), String(b[field] ?? ""));
  const valueCompare = (a, b) => {
    if (by === "bpm") return Number(a.bpm || 0) - Number(b.bpm || 0);
    if (by === "recent") return Number(b.createdAt || 0) - Number(a.createdAt || 0);
    if (by === "key") return compare(a, b, "key");
    if (by === "name") return compare(a, b, "name");
    return compare(a, b, "artist") || compare(a, b, "name");
  };
  return [...songs].sort((a, b) => {
    const language = (a.category === "hebrew" ? 0 : 1) - (b.category === "hebrew" ? 0 : 1);
    return language || valueCompare(a, b) || compare(a, b, "artist") || compare(a, b, "name");
  });
}

export function filterSongs(songs, { query = "", favoritesOnly = false, favIds = [], layout, mineOnly = false } = {}) {
  const favorites = favIds instanceof Set ? favIds : new Set(favIds);
  return songs.filter((song) =>
    (!query || matchSong(song, query)) &&
    (!favoritesOnly || favorites.has(song.id)) &&
    (!layout || song.layout === layout) &&
    (!mineOnly || song.source !== "builtin")
  );
}
