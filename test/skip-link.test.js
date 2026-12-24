import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import Eleventy from "@11ty/eleventy";

// Every page starts with a skip link to its <main>, so a keyboard or screen
// reader user can pass the sites strip and the header in one step. It is off
// screen until it has focus, so the design does not change.

const root = fileURLToPath(new URL("..", import.meta.url));
const css = await readFile(new URL("../src/assets/css/main.css", import.meta.url), "utf8");

test("the skip link is the first focusable element on every page and points at <main>", async () => {
  const eleventy = new Eleventy(`${root}src`, `${root}_site`, { configPath: `${root}eleventy.config.js`, quietMode: true });
  // Redirect stubs for old micro.blog URLs (src/legacy-redirects.njk) are not pages.
  const pages = (await eleventy.toJSON()).filter((page) => page.outputPath?.endsWith(".html") && !page.content.includes('http-equiv="refresh"'));
  assert.ok(pages.length > 3);
  for (const page of pages) {
    const body = page.content.slice(page.content.indexOf("<body"));
    const focusable = body.match(/<(?:a|button|input|select|textarea|audio|video|iframe)\b[^>]*>|<[a-z]+\b[^>]*\btabindex=[^>]*>/);
    assert.equal(focusable?.[0], '<a class="skip-link" href="#main">', `${page.url}: first focusable element`);
    assert.equal(page.content.match(/class="skip-link"/g).length, 1, `${page.url}: one skip link`);
    assert.equal(page.content.match(/<main id="main"/g)?.length, 1, `${page.url}: one <main id="main"> for it to reach`);
    assert.ok(body.indexOf('class="skip-link"') < body.indexOf('class="sites-strip"'), `${page.url}: before the strip`);
  }
});

test("the skip link is off screen until it has focus", () => {
  const rule = css.match(/\n\.skip-link \{([^}]*)\}/)?.[1] ?? "";
  assert.match(rule, /position: absolute;/);
  assert.match(rule, /top: -100%;/, "out of view, and out of the page's flow");
  assert.doesNotMatch(rule, /display: none|visibility: hidden/, "still reachable by the keyboard");
  const focus = css.match(/\n\.skip-link:focus \{([^}]*)\}/)?.[1] ?? "";
  assert.match(focus, /top: var\(--space-2\);/, "it comes into view when focused");
  // White on the accent fill, as the buttons are.
  assert.match(rule, /background: var\(--accent\);/);
  assert.match(rule, /color: #fff;/);
});
