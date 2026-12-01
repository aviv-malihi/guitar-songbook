import { setHtml, html } from "./html.js";

let activeDialog = null;

function open(content, { labelledBy, returnFocus = document.activeElement } = {}) {
  const host = document.querySelector("#dialogs");
  setHtml(host, html`<dialog class="dialog" aria-labelledby="${labelledBy}">${content}</dialog>`);
  const dialog = host.querySelector("dialog");
  activeDialog = dialog;
  dialog.addEventListener("close", () => {
    if (activeDialog === dialog) activeDialog = null;
    returnFocus?.focus?.();
  }, { once: true });
  dialog.showModal();
  return dialog;
}

function settle(dialog, value) {
  dialog.returnValue = value;
  dialog.close(value);
}

export function confirm({ title = "Please confirm", message, confirmText = "Continue", cancelText = "Cancel", danger = false } = {}) {
  const id = "confirm-title";
  const dialog = open(html`
    <div class="dialog-body">
      <h2 id="${id}">${title}</h2>
      <p>${message}</p>
      <div class="dialog-actions">
        <button class="button" type="button" data-dialog-value="cancel">${cancelText}</button>
        <button class="button ${danger ? "button-danger" : "button-primary"}" type="button" data-dialog-value="confirm">${confirmText}</button>
      </div>
    </div>`, { labelledBy: id });
  return new Promise((resolve) => {
    dialog.addEventListener("click", (event) => {
      const button = event.target.closest("[data-dialog-value]");
      if (button) {
        const value = button.dataset.dialogValue === "confirm";
        settle(dialog, value ? "confirm" : "cancel");
        resolve(value);
      }
    });
    dialog.addEventListener("cancel", () => resolve(false), { once: true });
    dialog.querySelector("[data-dialog-value='cancel']").focus();
  });
}

export function consent({ provider, sends, loadsScript = false }) {
  const id = "consent-title";
  const dialog = open(html`
    <div class="dialog-body">
      <p class="eyebrow">Privacy check</p>
      <h2 id="${id}">Send to ${provider}?</h2>
      <p>This sends the artist, song name and your notes to ${provider} to generate chords. Nothing else is sent.</p>
      <p class="muted">${sends ? "Artist, song, notes and the songbook prompt are included." : "Only the songbook prompt is included."}</p>
      ${loadsScript ? html`<p class="notice">This provider loads its script from puter.com after you consent.</p>` : ""}
      <div class="dialog-actions dialog-actions-wrap">
        <button class="button" type="button" data-consent="cancel">Cancel</button>
        <button class="button" type="button" data-consent="once">Send once</button>
        <button class="button button-primary" type="button" data-consent="always">Always allow</button>
      </div>
    </div>`, { labelledBy: id });
  return new Promise((resolve) => {
    dialog.addEventListener("click", (event) => {
      const button = event.target.closest("[data-consent]");
      if (!button) return;
      settle(dialog, button.dataset.consent);
      resolve(button.dataset.consent);
    });
    dialog.addEventListener("cancel", () => resolve("cancel"), { once: true });
    dialog.querySelector("[data-consent='cancel']").focus();
  });
}

export function prompt({ title = "Enter a value", label = "Name", value = "", confirmText = "Save" } = {}) {
  const id = "prompt-title";
  const dialog = open(html`
    <form class="dialog-body" method="dialog">
      <h2 id="${id}">${title}</h2>
      <label>${label}<input name="value" value="${value}" maxlength="100" required></label>
      <div class="dialog-actions">
        <button class="button" type="button" data-prompt-cancel>Cancel</button>
        <button class="button button-primary" type="submit">${confirmText}</button>
      </div>
    </form>`, { labelledBy: id });
  return new Promise((resolve) => {
    dialog.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = new FormData(event.currentTarget).get("value");
      settle(dialog, result);
      resolve(result);
    });
    dialog.querySelector("[data-prompt-cancel]").addEventListener("click", () => {
      settle(dialog, "");
      resolve("");
    });
    dialog.addEventListener("cancel", () => resolve(""), { once: true });
    dialog.querySelector("input").focus();
  });
}

export function closeDialog() {
  activeDialog?.close();
}
