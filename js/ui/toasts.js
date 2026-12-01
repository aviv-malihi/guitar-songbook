import { setHtml, html } from "./html.js";

let timer;
export function toast(message, { undo, duration = 5000 } = {}) {
  const host = document.querySelector("#toasts");
  setHtml(host, html`
    <div class="toast" role="status">
      <span>${message}</span>
      ${undo ? html`<button type="button" class="toast-undo" data-toast-undo>Undo</button>` : ""}
      <button type="button" class="toast-close" aria-label="Dismiss notification" data-toast-close>×</button>
    </div>`);
  clearTimeout(timer);
  timer = setTimeout(() => setHtml(host, ""), duration);
  host.onclick = (event) => {
    if (event.target.closest("[data-toast-undo]")) undo?.();
    if (event.target.closest("[data-toast-undo], [data-toast-close]")) {
      clearTimeout(timer);
      setHtml(host, "");
    }
  };
}
