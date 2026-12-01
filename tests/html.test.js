import { test } from "node:test";
import assert from "node:assert/strict";
import { escape, html, raw } from "../js/ui/html.js";

test("html escapes interpolation and handles arrays, null, false, and numbers", () => {
  assert.equal(html`<p>${`<&"'`}</p>`, "<p>&lt;&amp;&quot;&#39;</p>");
  assert.equal(html`<ul>${[1, null, false, 2].map((value) => html`<li>${value}</li>`)}</ul>`, "<ul><li>1</li><li></li><li></li><li>2</li></ul>");
  assert.equal(html`${0}${null}${undefined}${false}${true}`, "0true");
  assert.equal(escape("A&B"), "A&amp;B");
});

test("raw marks explicitly trusted HTML for composition", () => {
  const fragment = raw("<strong>trusted</strong>");
  assert.equal(html`<div>${fragment}</div>`, "<div><strong>trusted</strong></div>");
  assert.equal(html`<section>${html`<em>${"<tag>"}</em>`}</section>`, "<section><em>&lt;tag&gt;</em></section>");
});
