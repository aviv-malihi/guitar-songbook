import { createLogger, downloadLogFile, installGlobalErrorLogging } from "/logging.js";

const token = document.querySelector('meta[name="songbook-editor-token"]').content;
const elements = {
  branch: document.querySelector("#branch-select"),
  switchBranch: document.querySelector("#switch-branch"),
  fetch: document.querySelector("#fetch-remote"),
  reviewPush: document.querySelector("#review-push"),
  status: document.querySelector("#status-line"),
  search: document.querySelector("#song-search"),
  addSong: document.querySelector("#add-new-song"),
  songList: document.querySelector("#song-list"),
  songCount: document.querySelector("#song-count"),
  editor: document.querySelector("#editor"),
  dialog: document.querySelector("#review-dialog"),
  reviewTitle: document.querySelector("#review-title"),
  reviewSummary: document.querySelector("#review-summary"),
  reviewDiff: document.querySelector("#review-diff"),
  diffText: document.querySelector("#diff-text"),
  confirmReview: document.querySelector("#confirm-review"),
  toast: document.querySelector("#toast")
};

const logger = createLogger({
  storage: null,
  onEntry: async (entry) => {
    const response = await fetch("/api/log", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Songbook-Editor-Token": token
      },
      body: JSON.stringify(entry),
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`Log request failed (${response.status}).`);
  }
});
installGlobalErrorLogging(logger);

let state = null;
let selectedId = "";
let savedSong = null;
let draft = null;
let isCreating = false;
let categoryFilter = "all";
let review = null;
let reviewMode = "";
let toastTimer = 0;
const optionalFields = new Set([
  "easyKey", "altHeader", "stdHeader", "aiProvider", "capo", "notes",
  "videoUrl", "backingUrl", "lyrics", "tabs", "createdAt", "updatedAt"
]);

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.method === "POST") {
    headers["Content-Type"] = "application/json";
    headers["X-Songbook-Editor-Token"] = token;
  }
  let response;
  try {
    response = await fetch(url, { ...options, headers, cache: "no-store" });
  } catch (error) {
    logger.error("Catalogue editor API request failed", error, {
      method: options.method || "GET",
      path: url
    });
    throw error;
  }
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || `Request failed (${response.status}).`);
    error.details = body.details;
    logger.warn("Catalogue editor API returned an error", {
      method: options.method || "GET",
      path: url,
      status: response.status,
      message: error.message,
      details: error.details
    });
    throw error;
  }
  return body;
}

function setStatus(message, isError = false) {
  elements.status.replaceChildren();
  elements.status.classList.toggle("error", isError);
  elements.status.textContent = message;
}

function showToast(message, isError = false) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle("error", isError);
  elements.toast.classList.add("visible");
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("visible"), 4500);
}

function reportError(error) {
  const banner = document.querySelector("#editor-error");
  if (banner) {
    banner.replaceChildren();
    banner.classList.add("error-box");
    const message = document.createElement("div");
    message.textContent = error.message;
    banner.append(message);
    if (error.details?.errors?.length) {
      const list = document.createElement("ul");
      list.className = "validation-list";
      for (const item of error.details.errors) {
        const row = document.createElement("li");
        row.textContent = `${item.field}: ${item.msg}`;
        list.append(row);
      }
      banner.append(list);
    }
    return;
  }
  showToast(error.message, true);
}

function isDirty() {
  return Boolean(savedSong && draft && JSON.stringify(readDraft()) !== JSON.stringify(savedSong));
}

function updateDirtyState() {
  const dirty = isDirty();
  const label = document.querySelector("#dirty-label");
  if (label) label.classList.toggle("visible", dirty);
  const saveButton = document.querySelector("#save-song");
  if (saveButton) saveButton.disabled = !dirty;
  const discardButton = document.querySelector("#discard-song");
  if (discardButton) discardButton.disabled = !dirty;
  elements.switchBranch.disabled = !state?.git.canSwitch || dirty;
}

function currentSong() {
  return state?.catalog.songs.find((song) => song.id === selectedId) || null;
}

function createField(label, key, options = {}) {
  const wrapper = document.createElement("label");
  wrapper.className = `field${options.span ? ` span-${options.span}` : ""}`;
  const title = document.createElement("span");
  title.textContent = label;
  wrapper.append(title);
  let input;
  if (options.type === "textarea") {
    input = document.createElement("textarea");
    input.rows = options.rows || 3;
    if (options.maxLength) input.maxLength = options.maxLength;
    if (options.lyrics) input.classList.add("lyrics-input");
    if (options.monospace) input.classList.add("guitar-tabs-input");
    if (options.direction) input.dir = options.direction;
    if (options.spellcheck !== undefined) input.spellcheck = options.spellcheck;
  } else if (options.type === "select") {
    input = document.createElement("select");
    for (const [value, text] of options.choices) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      input.append(option);
    }
  } else {
    input = document.createElement("input");
    input.type = options.type || "text";
    if (options.maxLength) input.maxLength = options.maxLength;
    if (options.min !== undefined) input.min = String(options.min);
    if (options.max !== undefined) input.max = String(options.max);
    if (options.step !== undefined) input.step = String(options.step);
  }
  input.dataset.field = key;
  input.value = options.value ?? "";
  wrapper.append(input);
  return wrapper;
}

function makeSection(title) {
  const section = document.createElement("section");
  section.className = "form-section";
  const heading = document.createElement("h3");
  heading.textContent = title;
  section.append(heading);
  return section;
}

function makeGrid(className = "") {
  const grid = document.createElement("div");
  grid.className = `field-grid ${className}`.trim();
  return grid;
}

function renderRows() {
  const host = document.querySelector("#rows-list");
  if (!host) return;
  host.replaceChildren();
  for (const [index, row] of (draft.rows || []).entries()) {
    const card = document.createElement("section");
    card.className = "row-card";
    const heading = document.createElement("div");
    heading.className = "row-heading";
    const title = document.createElement("h4");
    title.textContent = `Chart row ${index + 1}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-row";
    remove.dataset.action = "remove-row";
    remove.dataset.index = String(index);
    remove.textContent = "Remove row";
    heading.append(title, remove);
    const grid = makeGrid();
    const fields = [
      { label: "Section", key: "section", maxLength: 80 },
      { label: "Original chords", key: "original", maxLength: 200, multiline: true },
      { label: "Easy chords", key: "easy", maxLength: 200, multiline: true },
      { label: "Standard-tuning chords", key: "standard", maxLength: 200, multiline: true },
      { label: "Pentatonic", key: "pentatonic", maxLength: 120 }
    ];
    for (const { label, key, maxLength, multiline } of fields) {
      const field = createField(label, key, {
        value: row[key] || "",
        maxLength,
        ...(multiline ? { type: "textarea", rows: 3 } : {})
      });
      field.querySelector("[data-field]").dataset.rowIndex = String(index);
      field.querySelector("[data-field]").dataset.rowField = key;
      grid.append(field);
    }
    card.append(heading, grid);
    host.append(card);
  }
}

function renderEditor() {
  elements.editor.replaceChildren();
  if (!savedSong) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Choose a song to edit.";
    elements.editor.append(empty);
    return;
  }

  const heading = document.createElement("div");
  heading.className = "editor-heading";
  const titleBlock = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = isCreating ? "Add new song" : draft.name || "Untitled song";
  const id = document.createElement("div");
  id.className = "muted song-id";
  id.textContent = isCreating
    ? "Leave song ID blank to generate it from the artist and title."
    : `ID: ${draft.id || ""}`;
  const dirtyLabel = document.createElement("div");
  dirtyLabel.id = "dirty-label";
  dirtyLabel.className = "dirty-label";
  dirtyLabel.textContent = "Unsaved edits";
  titleBlock.append(title, id, dirtyLabel);
  const actions = document.createElement("div");
  actions.className = "editor-actions";
  const discard = document.createElement("button");
  discard.id = "discard-song";
  discard.type = "button";
  discard.className = "button subtle";
  discard.dataset.action = "discard";
  discard.textContent = isCreating ? "Reset" : "Discard";
  const save = document.createElement("button");
  save.id = "save-song";
  save.type = "button";
  save.className = "button primary";
  save.dataset.action = "save";
  save.textContent = isCreating ? "Add song" : "Save song";
  actions.append(discard, save);
  heading.append(titleBlock, actions);

  const error = document.createElement("div");
  error.id = "editor-error";
  const form = document.createElement("div");
  form.className = "song-form";

  const basic = makeSection("Song details");
  const basicGrid = makeGrid();
  const basics = [
    ["Category", "category", { type: "select", choices: [["hebrew", "Hebrew"], ["english", "English"]] }],
    ["Artist", "artist", { maxLength: 80 }],
    ["Song name", "name", { maxLength: 100 }],
    ["Key", "key"],
    ["Tuning", "tuning", { maxLength: 60 }],
    ["Tempo (BPM)", "bpm", { type: "number", min: 30, max: 260 }],
    ["Time signature", "time", { maxLength: 6 }],
    ["Strumming pattern", "strum", { maxLength: 60, span: "two" }],
    ["Chart layout", "layout", { type: "select", choices: [["easy", "Easy"], ["open", "Open"], ["alt", "Alternate tuning"]] }],
    ["Easy-version key", "easyKey"],
    ["Alternate-tuning header", "altHeader"],
    ["Standard-tuning header", "stdHeader"],
    ["Capo fret", "capo", { type: "number", min: 0, max: 11 }],
    ["Notes", "notes", { type: "textarea", rows: 2, span: "three" }]
  ];
  for (const [label, key, options = {}] of basics) {
    basicGrid.append(createField(label, key, { ...options, value: draft[key] ?? "" }));
  }
  basic.append(basicGrid);

  const charts = makeSection("Chord chart rows");
  const rowsList = document.createElement("div");
  rowsList.id = "rows-list";
  rowsList.className = "rows-list";
  const rowsActions = document.createElement("div");
  rowsActions.className = "rows-actions";
  const addRow = document.createElement("button");
  addRow.type = "button";
  addRow.className = "button subtle";
  addRow.dataset.action = "add-row";
  addRow.textContent = "Add chart row";
  const rowHint = document.createElement("span");
  rowHint.className = "hint";
  rowHint.textContent = "Rows are shown in this order. Press Enter in a chord field to start a new progression line.";
  rowsActions.append(addRow, rowHint);
  charts.append(rowsList, rowsActions);

  const media = makeSection("Links and lyrics");
  const mediaGrid = makeGrid("two");
  mediaGrid.append(
    createField("Official YouTube video", "videoUrl", { value: draft.videoUrl || "", maxLength: 300 }),
    createField("YouTube backing track", "backingUrl", { value: draft.backingUrl || "", maxLength: 300 }),
    createField("Lyrics", "lyrics", { type: "textarea", rows: 12, span: "two", lyrics: true, direction: "auto", value: draft.lyrics || "" })
  );
  media.append(mediaGrid);

  const tablature = makeSection("Guitar tabs");
  const tabsGrid = makeGrid();
  tabsGrid.append(createField("Tablature and riffs (spaces are preserved)", "tabs", {
    type: "textarea",
    rows: 16,
    span: "three",
    maxLength: 20000,
    direction: "ltr",
    spellcheck: false,
    monospace: true,
    value: draft.tabs || ""
  }));
  tablature.append(tabsGrid);

  const metadata = makeSection("Catalogue metadata");
  const metadataGrid = makeGrid();
  metadataGrid.append(
    createField(isCreating ? "Song ID (optional)" : "Song ID", "id", { value: draft.id || "", maxLength: 128 }),
    createField("Source", "source", { type: "select", choices: [["builtin", "Built-in"], ["user", "User"], ["ai", "AI"]], value: draft.source || "builtin" }),
    createField("Created at (timestamp)", "createdAt", { type: "number", step: 1, value: draft.createdAt ?? "" }),
    createField("Updated at (timestamp)", "updatedAt", { type: "number", step: 1, value: draft.updatedAt ?? "" }),
    createField("AI provider", "aiProvider", { value: draft.aiProvider || "" })
  );
  const verifiedLabel = document.createElement("label");
  verifiedLabel.className = "check-field";
  const verified = document.createElement("input");
  verified.type = "checkbox";
  verified.dataset.field = "verified";
  verified.checked = Boolean(draft.verified);
  const verifiedText = document.createElement("span");
  verifiedText.textContent = "Verified";
  verifiedLabel.append(verified, verifiedText);
  metadataGrid.append(verifiedLabel);
  metadata.append(metadataGrid);

  form.append(basic, charts, media, tablature, metadata);
  elements.editor.append(heading, error, form);
  renderRows();
  updateDirtyState();
}

function renderList() {
  const query = elements.search.value.trim().toLocaleLowerCase();
  const songs = state.catalog.songs.filter((song) => {
    if (categoryFilter !== "all" && song.category !== categoryFilter) return false;
    return !query || `${song.name} ${song.artist} ${song.id}`.toLocaleLowerCase().includes(query);
  });
  elements.songCount.textContent = `${songs.length} / ${state.catalog.songs.length}`;
  elements.songList.replaceChildren();
  for (const song of songs) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `song-item${song.id === selectedId ? " selected" : ""}`;
    button.dataset.songId = song.id;
    const name = document.createElement("strong");
    name.textContent = song.name;
    const details = document.createElement("span");
    details.textContent = `${song.artist || "Unknown artist"} · ${song.key}`;
    button.append(name, details);
    elements.songList.append(button);
  }
}

function renderGit() {
  const git = state.git;
  elements.branch.replaceChildren();
  for (const branch of git.branches) {
    const option = document.createElement("option");
    option.value = branch;
    option.textContent = branch;
    option.selected = branch === git.branch;
    elements.branch.append(option);
  }
  elements.branch.disabled = !git.branches.length;
  const changedNote = git.status.length
    ? ` · ${git.status.length} worktree change${git.status.length === 1 ? "" : "s"}`
    : " · clean worktree";
  const aheadNote = git.upstream
    ? ` · ${git.ahead} ahead / ${git.behind} behind`
    : "";
  const switchNote = git.clean ? "" : " · branch switching locked until clean";
  setStatus(`${git.branch}${changedNote}${aheadNote} · app ${state.appVersion}${switchNote}`);
  elements.switchBranch.disabled = !git.canSwitch || isDirty();
  elements.fetch.disabled = !git.pushTarget?.remote;
  elements.fetch.textContent = git.pushTarget?.remote ? `Fetch ${git.pushTarget.remote}` : "Fetch";
  elements.reviewPush.disabled = !git.canPush;
  elements.reviewPush.textContent = git.ahead ? `Review push (${git.ahead})` : "Review push";
}

function render() {
  renderList();
  renderEditor();
  renderGit();
}

async function refreshState({ preserveDraft = false } = {}) {
  const previousId = selectedId;
  state = await api("/api/state");
  selectedId = state.catalog.songs.some((song) => song.id === previousId)
    ? previousId
    : state.catalog.songs[0]?.id || "";
  if (!preserveDraft || !draft || !savedSong) {
    savedSong = state.catalog.songs.find((song) => song.id === selectedId) || null;
    draft = savedSong ? structuredClone(savedSong) : null;
  }
  render();
}

function setFieldValue(target, key, value, shouldDelete) {
  if (shouldDelete) {
    delete target[key];
    return;
  }
  target[key] = value;
}

function readDraft() {
  if (!draft || !savedSong) return draft;
  const next = structuredClone(draft);
  for (const input of elements.editor.querySelectorAll("[data-field]")) {
    const field = input.dataset.field;
    if (field === "verified") {
      if (!input.checked && !Object.hasOwn(savedSong, "verified")) delete next.verified;
      else next.verified = input.checked;
      continue;
    }
    if (input.dataset.rowField) continue;
    const value = input.type === "number" && input.value !== "" ? Number(input.value) : input.value;
    setFieldValue(next, field, value, input.value === "" && optionalFields.has(field));
  }
  const rowInputs = elements.editor.querySelectorAll("[data-row-index][data-row-field]");
  const rowCount = elements.editor.querySelectorAll(".row-card").length;
  next.rows = Array.from({ length: rowCount }, (_, index) => {
    const row = structuredClone(draft.rows[index] || {});
    for (const input of rowInputs) {
      if (Number(input.dataset.rowIndex) !== index) continue;
      const key = input.dataset.rowField;
      setFieldValue(row, key, input.value, ["easy", "standard"].includes(key) && input.value === "");
    }
    return row;
  });
  return next;
}

async function selectSong(id) {
  if (id === selectedId) return;
  if (isDirty() && !window.confirm("Discard your unsaved edits and open another song?")) return;
  isCreating = false;
  selectedId = id;
  savedSong = currentSong();
  draft = savedSong ? structuredClone(savedSong) : null;
  render();
}

function addNewSong() {
  if (isDirty() && !window.confirm("Discard your unsaved edits and start a new song?")) return;
  isCreating = true;
  selectedId = "";
  savedSong = {
    id: "",
    category: "english",
    artist: "",
    name: "",
    key: "C",
    tuning: "Standard",
    bpm: 100,
    time: "4/4",
    strum: "↓ ↓ ↑ ↑ (D D U U)",
    layout: "open",
    rows: [{ section: "Verse", original: "", pentatonic: "—" }],
    source: "builtin",
    createdAt: 0,
    updatedAt: 0
  };
  draft = structuredClone(savedSong);
  elements.search.value = "";
  categoryFilter = "all";
  document.querySelectorAll(".filter-button").forEach((filter) => {
    filter.classList.toggle("selected", filter.dataset.category === "all");
  });
  render();
}

async function saveSong() {
  draft = readDraft();
  if (!isCreating && draft.id !== selectedId && !window.confirm("Changing a song ID may break saved links and setlists. Continue?")) return;
  const button = document.querySelector("#save-song");
  button.disabled = true;
  try {
    const result = await api("/api/save", {
      method: "POST",
      body: JSON.stringify({ originalId: selectedId, song: draft, catalogHash: state.catalogHash })
    });
    selectedId = result.song.id;
    isCreating = false;
    await refreshState();
    if (result.warnings?.length) {
      logger.warn("Song saved with warnings", { songId: result.song.id, warnings: result.warnings });
      showToast(`Saved with warnings: ${result.warnings.join(" · ")}`);
    } else {
      logger.info("Song saved", { songId: result.song.id, changed: result.changed });
      showToast(result.changed ? `Saved. App version is now ${result.version}.` : "No file changes to save.");
    }
  } catch (error) {
    logger.error("Song save failed", error, { songId: selectedId });
    reportError(error);
    button.disabled = false;
  }
}

function discardSong() {
  if (!savedSong) return;
  draft = structuredClone(savedSong);
  renderEditor();
  renderGit();
}

function makeList(title, values) {
  const heading = document.createElement("h3");
  heading.textContent = title;
  const list = document.createElement("ul");
  for (const value of values) {
    const item = document.createElement("li");
    item.textContent = value;
    list.append(item);
  }
  return [heading, list];
}

function renderReviewSummary() {
  elements.reviewSummary.replaceChildren();
  if (!review) return;
  if (reviewMode === "commit") {
    const [heading, list] = makeList("Files this commit will include", review.files);
    elements.reviewSummary.append(heading, list);
    const note = document.createElement("p");
    note.className = "review-note";
    note.textContent = "Only these catalogue files are committed. Other changed paths are left untouched. If one of these files already had local edits, the full file diff shown here will be included.";
    elements.reviewSummary.append(note);
    const label = document.createElement("label");
    label.className = "commit-message";
    label.append(document.createTextNode("Commit message"));
    const input = document.createElement("input");
    input.id = "commit-message";
    input.maxLength = 120;
    input.value = `Update song: ${savedSong?.name || "catalogue"}`;
    label.append(input);
    elements.reviewSummary.append(label);
  } else {
    const meta = document.createElement("p");
    meta.textContent = `Destination: ${review.remote}/${review.branch} · Compared with ${review.base}`;
    elements.reviewSummary.append(meta);
    if (review.commits) {
      const [heading, list] = makeList("Commits to push", review.commits.split(/\r?\n/));
      elements.reviewSummary.append(heading, list);
    }
    const note = document.createElement("p");
    note.className = "review-note";
    note.textContent = "The diff tab shows the committed changes relative to the last fetched remote state. Uncommitted worktree edits are not pushed.";
    elements.reviewSummary.append(note);
  }
}

async function openReview(mode) {
  if (isDirty()) {
    showToast("Save or discard the current song edits before reviewing Git changes.", true);
    return;
  }
  if (mode === "commit" && state.git.changedTargetFiles.length === 0) {
    showToast("No catalogue files have changes to commit.", true);
    return;
  }
  reviewMode = mode;
  try {
    review = await api(`/api/review/${mode}`);
    elements.reviewTitle.textContent = mode === "commit" ? "Review commit" : "Review push";
    elements.diffText.textContent = review.diff || "No diff to show.";
    renderReviewSummary();
    document.querySelectorAll("[data-review-tab]").forEach((tab) => {
      const selected = tab.dataset.reviewTab === "summary";
      tab.setAttribute("aria-selected", String(selected));
    });
    elements.reviewSummary.hidden = false;
    elements.reviewDiff.hidden = true;
    elements.confirmReview.textContent = mode === "commit" ? "Run tests & commit" : "Push reviewed commits";
    elements.confirmReview.disabled = !review.hasChanges;
    elements.dialog.showModal();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function confirmReview() {
  if (!review) return;
  elements.confirmReview.disabled = true;
  try {
    let result;
    if (reviewMode === "commit") {
      const message = document.querySelector("#commit-message").value;
      result = await api("/api/git/commit", {
        method: "POST",
        body: JSON.stringify({ message, reviewHash: review.reviewHash })
      });
      elements.dialog.close();
      await refreshState();
      showToast("Tests passed. The reviewed catalogue files were committed.");
      if (!result.testOutput) setStatus("Commit created; test output was empty.");
    } else {
      await api("/api/git/push", {
        method: "POST",
        body: JSON.stringify({ reviewHash: review.reviewHash })
      });
      elements.dialog.close();
      await refreshState();
      showToast("Push completed.");
    }
  } catch (error) {
    showToast(error.message, true);
    elements.confirmReview.disabled = false;
  }
}

async function switchBranch() {
  if (!state?.git.canSwitch || isDirty()) return;
  const branch = elements.branch.value;
  if (branch === state.git.branch) return;
  if (!window.confirm(`Switch to ${branch}? Branch switching is only allowed with a clean worktree.`)) return;
  elements.switchBranch.disabled = true;
  try {
    state = await api("/api/git/switch", { method: "POST", body: JSON.stringify({ branch }) });
    isCreating = false;
    selectedId = state.catalog.songs[0]?.id || "";
    savedSong = state.catalog.songs[0] || null;
    draft = savedSong ? structuredClone(savedSong) : null;
    render();
  } catch (error) {
    showToast(error.message, true);
    await refreshState();
  }
}

async function fetchRemote() {
  const remote = state?.git.pushTarget?.remote;
  if (!remote) return;
  elements.fetch.disabled = true;
  try {
    state = await api("/api/git/fetch", { method: "POST", body: JSON.stringify({ remote }) });
    render();
    showToast(`Fetched ${remote}.`);
  } catch (error) {
    showToast(error.message, true);
    elements.fetch.disabled = false;
  }
}

async function downloadDiagnostics() {
  const button = document.querySelector("#download-logs");
  button.disabled = true;
  try {
    await logger.flush();
    const { content } = await api("/api/logs/export", {
      method: "POST",
      body: JSON.stringify({})
    });
    const date = new Date().toISOString().replace(/[:.]/g, "-");
    downloadLogFile(content, `songbook-catalog-editor-${date}.log`);
    showToast("Diagnostics log downloaded.");
  } catch (error) {
    logger.error("Could not export catalogue editor diagnostics", error);
    showToast(`Could not download diagnostics: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

elements.search.addEventListener("input", renderList);
elements.addSong.addEventListener("click", addNewSong);
elements.songList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-song-id]");
  if (button) selectSong(button.dataset.songId);
});
document.querySelector(".category-filters").addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  categoryFilter = button.dataset.category;
  document.querySelectorAll(".filter-button").forEach((filter) => {
    filter.classList.toggle("selected", filter === button);
  });
  renderList();
});
elements.editor.addEventListener("input", updateDirtyState);
elements.editor.addEventListener("change", updateDirtyState);
elements.editor.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  if (button.dataset.action === "save") saveSong();
  if (button.dataset.action === "discard") discardSong();
  if (button.dataset.action === "add-row") {
    draft = readDraft();
    draft.rows.push({ section: "", original: "", pentatonic: "—" });
    renderEditor();
    updateDirtyState();
  }
  if (button.dataset.action === "remove-row") {
    draft = readDraft();
    draft.rows.splice(Number(button.dataset.index), 1);
    renderEditor();
    updateDirtyState();
  }
});
elements.branch.addEventListener("change", () => {
  elements.switchBranch.disabled = !state?.git.canSwitch || isDirty() || elements.branch.value === state?.git.branch;
});
elements.switchBranch.addEventListener("click", switchBranch);
elements.fetch.addEventListener("click", fetchRemote);
elements.reviewPush.addEventListener("click", () => openReview("push"));
document.querySelector("#download-logs").addEventListener("click", downloadDiagnostics);
document.querySelector("#close-review").addEventListener("click", () => elements.dialog.close());
document.querySelector("#cancel-review").addEventListener("click", () => elements.dialog.close());
elements.confirmReview.addEventListener("click", confirmReview);
document.querySelectorAll("[data-review-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    const summarySelected = tab.dataset.reviewTab === "summary";
    document.querySelectorAll("[data-review-tab]").forEach((item) => {
      item.setAttribute("aria-selected", String(item === tab));
    });
    elements.reviewSummary.hidden = !summarySelected;
    elements.reviewDiff.hidden = summarySelected;
  });
});

const reviewCommitButton = document.createElement("button");
reviewCommitButton.id = "review-commit";
reviewCommitButton.type = "button";
reviewCommitButton.className = "button subtle";
reviewCommitButton.textContent = "Review commit";
document.querySelector(".git-toolbar").insertBefore(reviewCommitButton, elements.reviewPush);
reviewCommitButton.addEventListener("click", () => openReview("commit"));

refreshState().catch((error) => {
  logger.error("Could not load catalogue editor state", error);
  setStatus(`Could not load catalogue: ${error.message}`, true);
});
