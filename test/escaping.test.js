import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import Eleventy from "@11ty/eleventy";

// An episode's title and summary are escaped exactly once in HTML and not at
// all in the plain-text files. The build reads this test's own fixture episode
// (test/fixtures/episodes/), whose title and summary carry ' & " and <, so no
// real episode is needed to prove it. node --test runs each file in its own
// process, so the variable reaches no other test.

const root = fileURLToPath(new URL("..", import.meta.url));
process.env.EPISODES_DIR = `${root}test/fixtures/episodes`;

const TITLE = `What's next & "why"`;
const SUMMARY = `It's a "test" of Q&A, and 1 < 2`;
// Nunjucks' escape: & < > " ' become entities, once.
const TITLE_HTML = "What&#39;s next &amp; &quot;why&quot;";
const SUMMARY_HTML = "It&#39;s a &quot;test&quot; of Q&amp;A, and 1 &lt; 2";

const eleventy = new Eleventy(`${root}src`, `${root}_site`, { configPath: `${root}eleventy.config.js`, quietMode: true });
const results = await eleventy.toJSON();
const at = (url) => {
  const page = results.find((result) => result.url === url);
  assert.ok(page, `no ${url} in the build`);
  return page.content;
};

test("an episode page escapes its title and summary once", () => {
  const html = at("/2026/01/15/whats-next-and-why.html");
  assert.ok(html.includes(`<title>${TITLE_HTML} · Another Thing</title>`), html.match(/<title>.*<\/title>/)?.[0]);
  assert.ok(html.includes(`<meta name="description" content="${SUMMARY_HTML}">`));
  assert.ok(html.includes(`<meta property="og:title" content="${TITLE_HTML}">`));
  assert.ok(html.includes(`<meta property="og:description" content="${SUMMARY_HTML}">`));
  assert.ok(html.includes(`<h1 class="episode__title p-name">${TITLE_HTML}</h1>`));
  assert.ok(html.includes(`<p class="episode__summary p-summary">${SUMMARY_HTML}</p>`));
});

test("no HTML page escapes anything twice or leaves the title raw", () => {
  const pages = results.filter((result) => result.outputPath?.endsWith(".html"));
  assert.ok(pages.length > 3);
  for (const page of pages) {
    assert.doesNotMatch(page.content, /&amp;(?:amp|quot|lt|gt|#39|#x27|apos);/, `${page.url} is escaped twice`);
    assert.ok(!page.content.includes(TITLE), `${page.url} prints the title unescaped`);
    assert.ok(!page.content.includes(SUMMARY), `${page.url} prints the summary unescaped`);
  }
});

test("the plain-text episode file and llms.txt carry the words as written", () => {
  const episode = at("/2026/01/15/whats-next-and-why.txt");
  assert.ok(episode.startsWith(`# ${TITLE}\n`), episode.slice(0, 80));
  assert.ok(episode.includes(`## Summary\n\n${SUMMARY}\n`));

  const llms = at("/llms.txt");
  assert.ok(llms.includes(`- [Episode 1: ${TITLE}](https://another.thingelstad.com/2026/01/15/whats-next-and-why.txt): ${SUMMARY}\n`));
  assert.ok(llms.includes(`- [Episode 1: ${TITLE}](https://another.thingelstad.com/2026/01/15/whats-next-and-why.html)\n`));

  for (const text of [episode, llms]) assert.doesNotMatch(text, /&(?:amp|quot|lt|gt|#39|apos);/);
});
