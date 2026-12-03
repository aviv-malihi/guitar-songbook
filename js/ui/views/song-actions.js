import { toast } from "../toasts.js";
import { printSong } from "../print.js";
import { newId } from "../../core/song.js";
import { openChordDiagram } from "../chord-diagram.js";

export const songViewActions = {
  "chord-diagram": (target) => openChordDiagram(target.dataset.chord, target, target.dataset.tuning),
  transpose: async (target, ctx) => {
    const id = target.dataset.id;
    await ctx.repo.setTranspose(id, ctx.repo.getTranspose(id) + Number(target.dataset.step));
    ctx.refresh();
  },
  "transpose-reset": async (target, ctx) => {
    await ctx.repo.setTranspose(target.dataset.id, 0);
    ctx.refresh();
  },
  "song-mode": async (target, ctx) => {
    ctx.ui.modeBySong[target.dataset.id] = target.dataset.mode;
    await ctx.repo.setPrefs({ displayMode: target.dataset.mode });
    ctx.refresh();
  },
  sound: async (_target, ctx) => {
    const sound = ctx.repo.getPrefs().sound === false;
    await ctx.repo.setPrefs({ sound });
    ctx.pulse.setSound(sound);
    ctx.refresh();
  },
  practice: (target, ctx) => {
    const id = target.dataset.id;
    ctx.ui.practice[id] = Math.max(50, Math.min(150, (ctx.ui.practice[id] || 100) + Number(target.dataset.step)));
    ctx.refresh();
  },
  "practice-reset": (target, ctx) => {
    ctx.ui.practice[target.dataset.id] = 100;
    ctx.refresh();
  },
  pulse: (target, ctx) => {
    const id = target.dataset.id;
    if (ctx.ui.pulseSong === id) {
      ctx.pulse.stop();
      ctx.ui.pulseSong = "";
      ctx.refresh();
      return;
    }
    const song = ctx.repo.get(id);
    ctx.ui.pulseSong = id;
    ctx.refresh();
    ctx.pulse.start({
      song,
      practice: ctx.ui.practice[id] || 100,
      sound: ctx.repo.getPrefs().sound !== false,
      onStep(index) {
        document.querySelectorAll(".strum-beat").forEach((beat, beatIndex) => beat.classList.toggle("active-step", beatIndex === index));
      }
    });
  },
  "stage-mode": (_target, ctx) => ctx.stageMode.enter(),
  "stage-exit": (_target, ctx) => ctx.stageMode.exit(),
  "stage-font": async (target, ctx) => ctx.stageMode.font(Number(target.dataset.step)),
  "auto-scroll": (target, ctx) => {
    ctx.stageMode.toggleScroll();
    target.textContent = ctx.stageMode.scrolling ? "Ⅱ Pause" : "▶ Scroll";
  },
  "edit-song": (target, ctx) => {
    ctx.ui.draftRouteKey = "";
    ctx.router.navigate(`/song/${encodeURIComponent(target.dataset.id)}/edit`);
  },
  duplicate: async (target, ctx) => {
    const duplicate = await ctx.repo.duplicate(target.dataset.id);
    if (!duplicate) return;
    toast("Song duplicated.");
    ctx.router.navigate(`/song/${encodeURIComponent(duplicate.id)}/edit`);
  },
  "trash-song": async (target, ctx) => {
    const id = target.dataset.id;
    await ctx.repo.trash(id);
    toast("Song moved to Trash.", { undo: () => ctx.repo.restore(id).then(ctx.refresh) });
    ctx.router.navigate("/");
  },
  "add-to-setlist": async (target, ctx) => {
    const lists = ctx.repo.listSetlists();
    let list = lists[0];
    if (!list) {
      const name = await ctx.prompt({ title: "Create a setlist", label: "Setlist name", value: "Tonight" });
      if (!name) return;
      list = await ctx.repo.saveSetlist({ id: newId(name), name, songIds: [] });
    }
    await ctx.repo.saveSetlist({ ...list, songIds: [...list.songIds, target.dataset.id] });
    toast(`Added to ${list.name}.`);
  },
  "print-song": (target, ctx) => {
    ctx.stopSongEffects();
    printSong(ctx.repo.get(target.dataset.id), ctx.ui.modeBySong[target.dataset.id] || ctx.repo.getPrefs().displayMode || "both");
  }
};
