const RAW = Symbol("songbook.raw");
const SAFE_HTML = new Set();
const SAFE_LIMIT = 2048;

export function escape(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function renderValue(value) {
  if (value === null || value === undefined || value === false) return "";
  if (Array.isArray(value)) return value.map(renderValue).join("");
  if (value && value[RAW] === true) return value.value;
  if (typeof value === "string" && SAFE_HTML.has(value)) return value;
  return escape(value);
}

export function html(strings, ...values) {
  const result = strings.reduce((result, part, index) =>
    result + part + (index < values.length ? renderValue(values[index]) : ""), "");
  SAFE_HTML.add(result);
  if (SAFE_HTML.size > SAFE_LIMIT) SAFE_HTML.delete(SAFE_HTML.values().next().value);
  return result;
}

export function raw(value) {
  const result = String(value ?? "");
  SAFE_HTML.add(result);
  return { [RAW]: true, value: result };
}

export function setHtml(element, content) {
  element.innerHTML = String(content ?? "");
}

export function attrs(values = {}) {
  return Object.entries(values).map(([key, value]) => value === false || value == null
    ? ""
    : value === true ? ` ${key}` : ` ${key}="${escape(value)}"`).join("");
}
