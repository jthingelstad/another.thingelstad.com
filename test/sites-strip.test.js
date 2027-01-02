import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import Eleventy from "@11ty/eleventy";
import { checkStripAll } from "../scripts/sync-sites.mjs";

// The sites strip is a shared contract across Jamie's sites
// (thingelstad.com/AGENTS.md, "The sites strip"). These tests build the site
// in memory and pin the strip's links, order and current-site marker.

const root = fileURLToPath(new URL("..", import.meta.url));
const vendored = JSON.parse(await readFile(new URL("../src/_data/sites.json", import.meta.url), "utf8"));
const stripSites = vendored.sites.filter((site) => site.in_sites_strip);

async function buildPages() {
  const eleventy = new Eleventy(`${root}src`, `${root}_site`, {
    configPath: `${root}eleventy.config.js`,
    quietMode: true,
  });
  const results = await eleventy.toJSON();
  // Redirect stubs for old micro.blog URLs (src/legacy-redirects.njk) are not pages.
  return results.filter((page) => page.outputPath?.endsWith(".html") && !page.content.includes('http-equiv="refresh"'));
}

function stripOf(html) {
  const match = html.match(/<nav class="sites-strip"[\s\S]*?<\/nav>/);
  assert.ok(match, "page has no sites strip");
  return match[0];
}

function itemsOf(strip) {
  return [...strip.matchAll(/<li class="([^"]+)">\s*<a ([^>]*)>([^<]*)<\/a>/g)].map(([, classes, attrs, text]) => ({
    classes: classes.split(/\s+/),
    href: attrs.match(/href="([^"]*)"/)?.[1],
    current: /\baria-current="true"/.test(attrs),
    text,
  }));
}

const pages = await buildPages();

test("every HTML page opens its body with the skip link, then the sites strip", () => {
  assert.ok(pages.length > 0);
  for (const page of pages) {
    const body = page.content.match(/<body[^>]*>\s*([\s\S]*)/)?.[1] ?? "";
    // Only the skip link (test/skip-link.test.js) comes before the strip.
    assert.match(
      body,
      /^<a class="skip-link" href="#main">Skip to content<\/a>\s*<nav class="sites-strip" aria-label="Jamie Thingelstad">/,
      `${page.url} does not open with the skip link and the strip`,
    );
    assert.equal(page.content.match(/class="sites-strip"/g).length, 1, `${page.url} has more than one strip`);
  }
});

test("the strip links the in_sites_strip sites in file order and marks Another Thing current", () => {
  const home = pages.find((page) => page.url === "/");
  const episode = pages.find((page) => /^\/\d{4}\/\d{2}\/\d{2}\/[^/]+\.html$/.test(page.url));
  assert.ok(home, "no home page");
  assert.ok(episode, "no episode page");

  for (const page of [home, episode]) {
    const items = itemsOf(stripOf(page.content));
    assert.deepEqual(
      items.map((item) => item.href),
      stripSites.map((site) => `${site.url}?ref=sites-strip-another`),
      `${page.url}: strip links`,
    );
    assert.ok(!items.some((item) => item.classes.includes("sites-strip__item--escape")), "Escaping Things is not in the strip");

    const current = items.filter((item) => item.current);
    assert.equal(current.length, 1, `${page.url}: exactly one current site`);
    assert.equal(current[0].href, "https://another.thingelstad.com/?ref=sites-strip-another");
    assert.equal(current[0].text, "Podcast", "this site reads as it does on every other site");
    assert.ok(current[0].classes.includes("sites-strip__item--another"));
    assert.ok(current[0].classes.includes("sites-strip__item--current"));

    for (const [index, item] of items.entries()) {
      const site = stripSites[index];
      assert.ok(item.classes.includes(`sites-strip__item--${site.id}`));
      assert.equal(item.text, site.strip_label.replace(/'/g, "&#39;"));
      if (site.id !== "another") {
        assert.ok(!item.classes.includes("sites-strip__item--current"));
      }
    }
  }
});

// All Things (strip_all) ends the strip on every site: after the list and
// outside it, with this site's ref, and never marked current here.
function allOf(strip) {
  const match = strip.match(/<\/ul>\s*<a class="sites-strip__all" ([^>]*)>([^<]*)<\/a>\s*<\/div>\s*<\/nav>$/);
  assert.ok(match, "All Things does not follow the list at the end of the strip");
  const [, attrs, text] = match;
  return { href: attrs.match(/href="([^"]*)"/)?.[1], title: attrs.match(/title="([^"]*)"/)?.[1], attrs, text };
}

test("All Things ends the strip on every page, after the list, with this site's ref", () => {
  assert.equal(vendored.strip_all.label, "All Things");
  for (const page of pages) {
    const strip = stripOf(page.content);
    const all = allOf(strip);
    assert.equal(all.href, "https://thingelstad.xyz/all/?ref=sites-strip-another", `${page.url}: All Things href`);
    assert.equal(all.text, vendored.strip_all.label);
    assert.equal(all.title, vendored.strip_all.description.replace(/'/g, "&#39;"));
    assert.doesNotMatch(all.attrs, /aria-current/, `${page.url}: All Things is never current here`);
    assert.equal((strip.match(/<a /g) ?? []).length, stripSites.length + 1, `${page.url}: strip links`);
  }
});

test("sites.json must carry strip_all with a label, a description and an HTTPS url", () => {
  checkStripAll(vendored.strip_all);
  assert.throws(() => checkStripAll(undefined), /has no strip_all/);
  for (const field of ["label", "url", "description"]) {
    assert.throws(() => checkStripAll({ ...vendored.strip_all, [field]: "" }), new RegExp(`strip_all has no ${field}`));
  }
  assert.throws(() => checkStripAll({ ...vendored.strip_all, url: "http://thingelstad.xyz/all/" }), /must be HTTPS/);
});

test("All Things takes the strip's ink link style, and on phones the list scrolls beside it", async () => {
  const css = await readFile(new URL("../src/assets/css/main.css", import.meta.url), "utf8");
  // .sites-strip a gives every strip link the ink, weight, underline and focus ring; nothing overrides it for All Things.
  assert.match(css, /\.sites-strip a \{[^}]*color: var\(--strip-ink\);[^}]*\}/);
  assert.match(css, /\.sites-strip a:focus-visible \{[^}]*outline: 2px solid var\(--strip-ink\);[^}]*outline-offset: 3px;/);
  const allRules = [...css.matchAll(/([^{}]*\.sites-strip__all[^{}]*)\{([^}]*)\}/g)];
  for (const [, , body] of allRules) assert.doesNotMatch(body, /color|text-decoration/, "All Things keeps the strip link values");

  const phone = css.match(/@media \(max-width: 40rem\) \{\s*\.sites-strip__inner[\s\S]*?\n\}/)?.[0] ?? "";
  assert.ok(phone, "no phone strip rule");
  const rule = (selector) => phone.match(new RegExp(`${selector.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  assert.doesNotMatch(rule(".sites-strip__inner"), /overflow/, "the inner row no longer scrolls");
  assert.match(rule(".sites-strip__inner"), /white-space: nowrap/);
  const list = rule(".sites-strip__list");
  for (const decl of ["flex: 1 1 auto", "min-width: 0", "margin: -6px", "padding: 6px", "overflow-x: auto"]) {
    assert.ok(list.includes(`${decl};`), `phone list: ${decl}`);
  }
  assert.match(rule(".sites-strip__all"), /flex: none/);
  assert.match(rule(".sites-strip__label"), /display: none/);
});

test("vendored sites.json matches the shared copy", async (t) => {
  const sourceUrl = new URL(process.env.SITES_SOURCE || "../shared/sites.json", pathToFileURL(root));
  const shared = await readFile(sourceUrl, "utf8").catch(() => null);
  if (shared === null) {
    t.skip(`${fileURLToPath(sourceUrl)} is not checked out here (CI checks out only this repo); npm run sites:check covers it locally`);
    return;
  }
  const current = await readFile(new URL("../src/_data/sites.json", import.meta.url), "utf8");
  assert.equal(current, shared, "Vendored sites.json is stale. Run npm run sites:sync.");
});

// Jamie's h-card, rel=me and the ?ref=another-<placement> links follow
// thingelstad.com/AGENTS.md ("Jamie on every site", "Links between the sites").
const otherSites = stripSites.filter((site) => site.id !== "another");

test("the home and About family lists are every other strip site, tagged with a ref", () => {
  const home = pages.find((page) => page.url === "/");
  const about = pages.find((page) => page.url === "/about/");
  assert.ok(about, "no About page");

  const cards = home.content.match(/<ul class="family__list">[\s\S]*?<\/ul>/)?.[0] ?? "";
  assert.deepEqual(
    [...cards.matchAll(/href="([^"]*)"/g)].map(([, href]) => href),
    otherSites.map((site) => `${site.url}?ref=another-family`),
  );
  assert.doesNotMatch(home.content, /small family|two other/);

  const list = about.content.match(/<h2>Jamie's other sites<\/h2>\s*<ul>[\s\S]*?<\/ul>/)?.[0] ?? "";
  assert.deepEqual(
    [...list.matchAll(/href="([^"]*)"/g)].map(([, href]) => href),
    otherSites.map((site) => `${site.url}?ref=another-about`),
  );
});

test("every page names Jamie with the shared h-card and carries rel=me", () => {
  for (const page of pages) {
    const card = page.content.match(/<a class="h-card"[^>]*>[\s\S]*?<\/a>/)?.[0];
    assert.ok(card, `${page.url} has no h-card`);
    assert.match(card, new RegExp(`href="${vendored.owner.url}" rel="me author"`), `${page.url}: identity link carries no ref`);
    assert.match(card, new RegExp(`<img class="u-photo" src="${vendored.owner.avatar}"`));
    assert.match(card, /<span class="p-name">Jamie Thingelstad<\/span>/);
    // An explicit url: u-photo turns off the url mf2 would imply from the href.
    assert.match(card, new RegExp(`<data class="u-url" value="${vendored.owner.url}"><\/data>`));
    assert.match(card, /<data class="p-note" value="[^"]+"><\/data>/);

    const head = page.content.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? "";
    for (const url of vendored.owner.rel_me) {
      assert.ok(head.includes(`<link rel="me" href="${url}">`), `${page.url}: rel=me ${url}`);
    }
  }
});

test("the episode page's Thingy link keeps the encoded explore URL and adds the ref", () => {
  const episode = pages.find((page) => /^\/\d{4}\/\d{2}\/\d{2}\/[^/]+\.html$/.test(page.url));
  const href = episode.content.match(/href="(https:\/\/thingy\.thingelstad\.com\/chat\/[^"]*)"/)?.[1];
  assert.ok(href, "no Explore with Thingy link");
  const url = new URL(href.replace(/&amp;/g, "&"));
  assert.equal(url.searchParams.get("explore"), `https://another.thingelstad.com${episode.url}`);
  assert.equal(url.searchParams.get("ref"), "another-episode");
});

// Colours: the strip's marks are the contract's (light, then dark under
// prefers-color-scheme), and the site's own accent is Another Thing crimson
// (shared/tokens.css), with no trace of the orange-red it replaced.
test("the strip and the site use the contract's colours, and the old orange-red is gone", async () => {
  const css = await readFile(new URL("../src/assets/css/main.css", import.meta.url), "utf8");
  const favicon = await readFile(new URL("../src/assets/images/favicon.svg", import.meta.url), "utf8");

  const light = css.match(/\.sites-strip \{[\s\S]*?\n\}/)?.[0] ?? "";
  const dark = css.match(/@media \(prefers-color-scheme: dark\) \{\s*\.sites-strip \{[\s\S]*?\}/)?.[0] ?? "";
  const marks = {
    weekly: ["#1a5eb6", "#78acf2"],
    another: ["#b3123f", "#f58aa3"],
    thingy: ["#b5461a", "#f3a274"],
    xyz: ["#1d7348", "#74d3a0"],
  };
  for (const [id, [lightValue, darkValue]] of Object.entries(marks)) {
    assert.match(light, new RegExp(`--strip-${id}:\\s*${lightValue};`), `strip ${id} (light)`);
    assert.match(dark, new RegExp(`--strip-${id}:\\s*${darkValue};`), `strip ${id} (dark)`);
    assert.ok(css.includes(`.sites-strip__item--${id} a { color: var(--strip-${id}); }`), `strip ${id} rule`);
  }

  assert.match(css, /--accent:\s*#b3123f;/);
  assert.match(css, /--accent-text:\s*#f58aa3;/);
  for (const old of ["#e84a30", "#c63a20", "#f08c76", "#f06845", "accent-warm"]) {
    assert.ok(!css.toLowerCase().includes(old), `main.css still has ${old}`);
    assert.ok(!favicon.toLowerCase().includes(old), `favicon.svg still has ${old}`);
  }
  assert.match(favicon, /<rect [^>]*fill="#b3123f"/, "favicon is a crimson tile");

  const home = pages.find((page) => page.url === "/");
  assert.match(home.content, /<link rel="icon" href="\/assets\/images\/favicon\.svg\?v=\d+" type="image\/svg\+xml">/);
});
