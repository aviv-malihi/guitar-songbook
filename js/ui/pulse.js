import { parseStrum } from "../core/strum.js";

export function createPulse() {
  let audio = null;
  let interval = null;
  let nextAt = 0;
  let stepIndex = 0;
  let config = null;
  let timers = new Set();
  const clock = () => audio ? audio.currentTime : performance.now() / 1000;

  function click(at, step, accent) {
    if (!audio || !config.sound) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.value = accent ? 1568 : step.dir === "up" ? 1175 : 880;
    const volume = accent ? .7 : step.dir === "up" ? .25 : .5;
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + .003);
    gain.gain.exponentialRampToValueAtTime(.0001, at + .07);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + .09);
  }

  function pump() {
    if (!config?.steps.length) return;
    while (nextAt < clock() + .12) {
      const index = stepIndex % config.steps.length;
      const at = nextAt;
      click(at, config.steps[index], index === 0);
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (config) config.onStep(index);
      }, Math.max(0, (at - clock()) * 1000));
      timers.add(timer);
      nextAt += config.stepSec;
      stepIndex++;
    }
  }

  function stop() {
    clearInterval(interval);
    interval = null;
    timers.forEach(clearTimeout);
    timers.clear();
    config = null;
  }

  return {
    start({ song, bpm = song?.bpm || 90, practice = 100, sound = true, onStep = () => {} }) {
      stop();
      const steps = parseStrum(song?.strum || "");
      if (!steps.length) return false;
      config = { steps, sound, onStep, stepSec: Math.max(.09, 30 / (bpm * practice / 100)) };
      try {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (Audio) {
          audio ||= new Audio();
          if (audio.state === "suspended") audio.resume();
        }
      } catch {
        audio = null;
      }
      stepIndex = 0;
      nextAt = clock() + .05;
      pump();
      interval = setInterval(pump, 25);
      return true;
    },
    stop,
    setSound(on) { if (config) config.sound = on; },
    get running() { return Boolean(interval); }
  };
}
