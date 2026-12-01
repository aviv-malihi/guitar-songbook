export async function registerServiceWorker({ ui, onUpdate, onWarning }) {
  if (!("serviceWorker" in navigator)) return;
  try {
    const url = new URL("../../sw.js", import.meta.url);
    const scope = new URL("../../", import.meta.url).pathname;
    const registration = await navigator.serviceWorker.register(url, { scope });
    if (!registration) return;
    let controlled = Boolean(navigator.serviceWorker.controller);
    let activeWorker = registration.active;
    let updateShown = false;
    const notifyUpdate = () => {
      if (updateShown || !controlled) return;
      const installing = registration.installing;
      const waiting = registration.waiting;
      const activeChanged = registration.active && activeWorker && registration.active !== activeWorker;
      const updateReady = Boolean(waiting || activeChanged
        || (installing?.state === "installed" && activeWorker && registration.active !== installing));
      if (!updateReady) return;
      updateShown = true;
      onUpdate();
    };
    const watchInstall = (worker) => {
      if (!worker) return;
      worker.addEventListener("statechange", notifyUpdate);
      notifyUpdate();
    };
    registration.addEventListener("updatefound", () => {
      watchInstall(registration.installing);
      notifyUpdate();
    });
    watchInstall(registration.installing);
    notifyUpdate();
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (ui.reloadWhenControlled) return location.reload();
      notifyUpdate();
      controlled = true;
      if (registration.active) activeWorker = registration.active;
    });
    document.addEventListener("visibilitychange", notifyUpdate);
    window.addEventListener("focus", notifyUpdate);
  } catch {
    onWarning("Offline mode isn't available in this browser.");
  }
}
