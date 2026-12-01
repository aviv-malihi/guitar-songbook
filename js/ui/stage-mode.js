export function createStageMode(repo) {
  let active = false;
  let wakeLock = null;
  let frame = 0;
  let last = 0;
  let paused = false;
  let scrolling = false;
  let speed = 3;
  let keyHandler;
  let visibilityHandler;

  async function acquireWakeLock() {
    if (!active || !navigator.wakeLock?.request) return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch {
      wakeLock = null;
    }
  }

  function scrollFrame(time) {
    if (!active || paused) {
      frame = requestAnimationFrame(scrollFrame);
      return;
    }
    if (last) scrollBy(0, Math.min(10, speed) * ((time - last) / 1000) * 5);
    last = time;
    frame = requestAnimationFrame(scrollFrame);
  }

  function stopScroll() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    scrolling = false;
  }

  function exit() {
    active = false;
    stopScroll();
    document.body.classList.remove("stage-mode-active");
    const stage = document.querySelector(".song-sheet");
    stage?.style.removeProperty("--stage-font");
    const controls = document.querySelector("#stageControls");
    if (controls) controls.hidden = true;
    wakeLock?.release?.();
    wakeLock = null;
    removeEventListener("keydown", keyHandler);
    document.removeEventListener("visibilitychange", visibilityHandler);
  }

  return {
    async enter() {
      active = true;
      paused = false;
      const prefs = repo.getPrefs();
      const size = Math.max(18, Math.min(48, Number(prefs.stageFont) || 28));
      speed = Math.max(1, Math.min(10, Number(prefs.autoscrollSpeed) || 3));
      const sheet = document.querySelector(".song-sheet");
      sheet?.style.setProperty("--stage-font", `${size}px`);
      document.body.classList.add("stage-mode-active");
      const controls = document.querySelector("#stageControls");
      if (controls) controls.hidden = false;
      const wakeHint = document.querySelector("#wakeLockHint");
      if (wakeHint) wakeHint.textContent = navigator.wakeLock?.request ? "" : "Keep screen on is not supported here.";
      keyHandler = (event) => {
        if (!active) return;
        if (event.key === "Escape") this.exit();
        if (event.code === "Space" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
          event.preventDefault();
          this.togglePause();
        }
      };
      visibilityHandler = () => { if (!document.hidden && active && !wakeLock) acquireWakeLock(); };
      addEventListener("keydown", keyHandler);
      document.addEventListener("visibilitychange", visibilityHandler);
      await acquireWakeLock();
    },
    exit,
    async font(delta) {
      const sheet = document.querySelector(".song-sheet");
      if (!sheet) return;
      const current = Number.parseInt(getComputedStyle(sheet).getPropertyValue("--stage-font"), 10) || Number(repo.getPrefs().stageFont) || 28;
      const size = Math.max(18, Math.min(48, current + delta));
      sheet.style.setProperty("--stage-font", `${size}px`);
      await repo.setPrefs({ stageFont: size });
    },
    async setSpeed(value) {
      speed = Math.max(1, Math.min(10, Number(value) || 3));
      await repo.setPrefs({ autoscrollSpeed: speed });
    },
    toggleScroll() {
      if (scrolling) stopScroll();
      else {
        paused = false;
        scrolling = true;
        frame = requestAnimationFrame(scrollFrame);
      }
    },
    togglePause() { paused = !paused; },
    get active() { return active; },
    get paused() { return paused; },
    get scrolling() { return scrolling; }
  };
}
