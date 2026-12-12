// Builds paperhurts.dev into dist/.
//
//   node scripts/build.mjs           render from the committed projects.json and toys.json
//   node scripts/build.mjs --fetch   refresh both from the GitHub API first
//
// A project card appears for every public paperhurts repo tagged with the
// topic in projects.config.json. The config only pins order and polishes copy.
// Repos tagged with the toy topic live on the toys site instead: they get no
// card, and a redirect stub at dist/<name>/ so old paperhurts.dev links follow them.

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const OWNER = "paperhurts";
const root = new URL("../", import.meta.url);
const at = (p) => new URL(p, root);
const config = JSON.parse(await readFile(at("projects.config.json"), "utf8"));
const ACCENTS = ["", "violet", "pink"];

async function gh(path) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "paperhurts-dev-build" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub ${path}: HTTP ${res.status}`);
  return res.json();
}

/** The fields the build keeps from a GitHub repo, sorted by name. */
const keep = (list) =>
  list
    .filter((r) => !r.private && !r.archived)
    .map((r) => ({ name: r.name, description: r.description, language: r.language, url: r.html_url, hasPages: r.has_pages, created: r.created_at }))
    .sort((a, b) => a.name.localeCompare(b.name));

/** Public, unarchived repos carrying the topic. */
async function fetchRepos(topic) {
  const q = encodeURIComponent(`user:${OWNER} topic:${topic} fork:true`);
  return keep((await gh(`/search/repositories?q=${q}&per_page=100`)).items);
}

/** Every public repo of the owner, for the Pages check. */
async function fetchAllRepos() {
  const all = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`/users/${OWNER}/repos?type=owner&per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}

/** Where a project Pages site really lives: the user site's domain (paperhurts.dev) unless the repo has a domain of its own. */
async function servedAt(name) {
  const res = await fetch(`https://${OWNER}.github.io/${name}/`, { redirect: "manual" });
  const location = res.headers.get("location");
  return location ? new URL(location).host : null;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// JSON for an inline <script>: escaping < > & means no value can close the script tag.
const js = (v) => JSON.stringify(v).replace(/[<>&]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** A redirect target must be an absolute https URL; anything else is a typo or worse, so stop the build. */
function target(url, from) {
  let u;
  try { u = new URL(url); } catch { u = null; }
  if (!u || u.protocol !== "https:" || u.username || u.password) throw new Error(`Redirect for ${from} must be an absolute https URL, got ${JSON.stringify(url)}`);
  return u.href;
}

// Runs in the browser, in the stubs and in 404.html; written as a plain function so it can be tested in Node.
// Adds the rest of the old path (404 page only), then the visitor's ?query and #hash, to the new address.
function forwardUrl(to, rest, search, hash) {
  const u = new URL(to);
  if (rest && u.pathname.endsWith("/")) u.pathname += rest.replace(/^\/+/, "");
  if (search.length > 1) u.search = u.search ? `${u.search}&${search.slice(1)}` : search;
  if (hash.length > 1) u.hash = hash;
  return u.href;
}

const stubHtml = (to) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Moved to ${esc(to.replace(/^https:\/\//, ""))}</title>
<link rel="canonical" href="${esc(to)}">
<meta http-equiv="refresh" content="1; url=${esc(to)}">
<script>${forwardUrl}
location.replace(forwardUrl(${js(to)}, "", location.search, location.hash));</script>
</head>
<body style="font: 18px/1.5 Georgia, serif; background: #0c0a14; color: #e8e4f0; padding: 2em">
<p>This has moved to <a style="color: #00e5ff" href="${esc(to)}">${esc(to)}</a>.</p>
</body>
</html>
`;

/** Cards in display order: pinned ones first, then newly tagged repos, oldest first. Toys never get a card. */
function cardList(repos, toyNames) {
  const byName = new Map(repos.map((r) => [r.name, r]));
  const extra = new Map((config.extra ?? []).map((e) => [e.name, e]));
  const card = (name) => {
    if (toyNames.has(name)) return null;
    const e = extra.get(name);
    if (e) return { ...e, pages: null };
    const r = byName.get(name);
    if (!r) return null;
    const c = config.cards?.[name] ?? {};
    return {
      name,
      label: c.label ?? (r.language ? r.language.toLowerCase() : "project"),
      blurb: c.blurb ?? r.description ?? "",
      // The repo page, unless the config points somewhere better (a live site).
      url: c.url ?? r.url,
      // Project Pages sites live under the user site's domain (see pagesHost in the config).
      pages: r.hasPages ? new URL(`${name}/`, config.pagesHost).href : null,
      privacy: c.privacy,
    };
  };
  const pinned = (config.order ?? []).map(card);
  for (const [i, name] of (config.order ?? []).entries()) {
    if (toyNames.has(name)) console.warn(`note: ${name} is in the config order but is tagged "${config.toyTopic}", so it has no card here (it lives on the toys site)`);
    else if (!pinned[i]) console.warn(`note: ${name} is in the config order but isn't tagged "${config.topic}" (or isn't public), so it's hidden`);
  }
  const rest = repos.filter((r) => !config.order?.includes(r.name)).sort((a, b) => a.created.localeCompare(b.created)).map((r) => card(r.name));
  return [...pinned, ...rest].filter(Boolean);
}

const cardHtml = (c, i) => `<a class="${["card", ACCENTS[i % 3]].filter(Boolean).join(" ")}" href="${esc(c.url)}">
          <span class="card-label">${String(i + 1).padStart(2, "0")} — ${esc(c.label)}</span>
          <div class="card-body">
            <span class="card-title">${esc(c.name)}</span>
            <span class="card-blurb">${esc(c.blurb)}</span>
          </div>
        </a>`;

const privacyHtml = (cards) =>
  cards.filter((c) => c.privacy && c.pages).map((c) => `<a href="${esc(new URL(c.privacy, c.pages).href)}">${esc(c.name)}</a>`).join("\n        ");

/** Things a person should look at. Only run with fresh GitHub data, so stale committed lists never cause noise. */
async function warnings(repos, toys, allRepos) {
  const productNames = new Set(repos.map((r) => r.name));
  for (const t of toys) {
    if (productNames.has(t.name)) console.warn(`::warning::${t.name} is tagged both "${config.topic}" and "${config.toyTopic}"; it is treated as a toy (no card). Remove one tag.`);
    if (t.hasPages) console.warn(`::warning::${t.name} is a toy but its repo still has Pages on, so its redirect stub is hidden until Pages is turned off.`);
  }
  // A Pages site with no tag and no domain of its own is served at paperhurts.dev/<name>/ without anyone having decided it should be.
  const known = new Set([...(config.expected ?? []), ...(config.extra ?? []).map((e) => e.name), `${OWNER}.github.io`]);
  const untagged = allRepos.filter((r) => r.has_pages && !known.has(r.name) && !r.topics?.includes(config.topic) && !r.topics?.includes(config.toyTopic));
  for (const r of untagged) {
    try {
      if ((await servedAt(r.name)) === new URL(config.pagesHost).host) {
        console.warn(`::warning::${r.name} has Pages on and is served at ${config.pagesHost}${r.name}/, but it is tagged neither "${config.topic}" nor "${config.toyTopic}". Tag it, give it its own domain, or add it to "expected".`);
      }
    } catch (err) {
      console.warn(`::warning::Couldn't check where ${r.name}'s Pages site is served (${err.message}).`);
    }
  }
}

/** The product and toy lists: fresh from GitHub with --fetch, else the committed copies. Null means don't build. */
async function loadLists() {
  if (process.argv.includes("--fetch")) {
    try {
      // One at a time: nothing is left in flight if one fails, and both lists are written together or not at all.
      const repos = await fetchRepos(config.topic);
      const allRepos = await fetchAllRepos();
      // Toys come from the repo listing, not from search: the search index can trail a new tag by minutes,
      // and when a toy moves, its stub has to be published before its Pages is turned off.
      const toys = keep(allRepos.filter((r) => r.topics?.includes(config.toyTopic)));
      const fetchedAt = new Date().toISOString();
      await writeFile(at("projects.json"), JSON.stringify({ fetchedAt, topic: config.topic, repos }, null, 2) + "\n");
      await writeFile(at("toys.json"), JSON.stringify({ fetchedAt, topic: config.toyTopic, repos: toys }, null, 2) + "\n");
      console.log(`fetched ${repos.length} tagged repos: ${repos.map((r) => r.name).join(", ")}`);
      console.log(`fetched ${toys.length} toys: ${toys.map((r) => r.name).join(", ") || "none"}`);
      await warnings(repos, toys, allRepos);
      return { repos, toys };
    } catch (err) {
      // In CI, publishing from the committed lists could quietly undo months of changes; failing keeps the last good deploy up.
      if (process.env.CI) {
        console.error(`::error::Couldn't reach GitHub (${err.message}); not deploying.`);
        return null;
      }
      console.warn(`::warning::Couldn't reach GitHub (${err.message}); building from the committed projects.json and toys.json.`);
    }
  }
  const read = async (file) => JSON.parse(await readFile(at(file), "utf8")).repos;
  return { repos: await read("projects.json"), toys: await read("toys.json") };
}

async function build({ repos, toys }) {
  const toyNames = new Set(toys.map((t) => t.name));
  const cards = cardList(repos, toyNames);
  if (!cards.length) throw new Error("No project cards; refusing to publish an empty portfolio.");

  // Old path (no leading slash, ending in /) to new URL: every toy, plus the config's redirects.
  const toysHost = target(config.toysHost, "toysHost");
  const moved = {};
  for (const t of toys) moved[`${t.name}/`] = target(new URL(`${encodeURIComponent(t.name)}/`, toysHost).href, t.name);
  for (const [from, to] of Object.entries(config.redirects ?? {})) moved[from] = target(to, from);
  for (const from of Object.keys(moved)) {
    if (!/^[\w.-]+\/([\w.-]+\/)*$/.test(from) || from.split("/").some((seg) => /^\.+$/.test(seg))) throw new Error(`Redirect path ${JSON.stringify(from)} must look like "name/" or "name/sub/"`);
  }

  await rm(at("dist"), { recursive: true, force: true });
  await mkdir(at("dist"), { recursive: true });
  for (const page of ["index.html", "add-ons.html"]) {
    let html = await readFile(at(`src/${page}`), "utf8");
    html = html.replace("<!-- @cards -->", cards.map(cardHtml).join("\n        "));
    html = html.replace("<!-- @privacy -->", privacyHtml(cards));
    await writeFile(at(`dist/${page}`), html);
  }
  const fonts = (await readFile(at("src/fonts.css"), "utf8")).replaceAll("../fonts/", "fonts/");
  await writeFile(at("dist/site.css"), fonts + "\n" + (await readFile(at("src/site.css"), "utf8")));
  await cp(at("fonts"), at("dist/fonts"), { recursive: true });
  for (const f of ["og-image.png", "CNAME"]) await cp(at(f), at(`dist/${f}`));
  await writeFile(at("dist/projects.json"), JSON.stringify(cards.map(({ name, label, blurb, url }) => ({ name, label, blurb, url })), null, 2) + "\n");

  // Redirect stubs. Never overwrite a real page of this site.
  for (const [from, to] of Object.entries(moved)) {
    if (existsSync(at(`dist/${from}index.html`))) throw new Error(`Redirect stub for ${from} would overwrite dist/${from}index.html`);
    await mkdir(at(`dist/${from}`), { recursive: true });
    await writeFile(at(`dist/${from}index.html`), stubHtml(to));
  }
  // GitHub Pages serves 404.html for unknown paths, so deeper links (/<name>/page.html) are forwarded from there.
  // Longest prefix first, so experiments/kept/ wins over experiments/.
  const table = Object.fromEntries(Object.entries(moved).sort(([a], [b]) => b.length - a.length));
  const moved404 = `<script>${forwardUrl}
const moved = ${js(table)};
const path = location.pathname.replace(/^\\/+/, "");
const from = Object.keys(moved).find((p) => (path + "/").startsWith(p));
if (from) location.replace(forwardUrl(moved[from], path.slice(from.length), location.search, location.hash));</script>`;
  await writeFile(at("dist/404.html"), (await readFile(at("src/404.html"), "utf8")).replace("<!-- @moved -->", moved404));

  console.log(`built dist/ with ${cards.length} project cards: ${cards.map((c) => c.name).join(", ")}`);
  console.log(`wrote ${Object.keys(moved).length} redirect stubs: ${Object.keys(moved).join(", ") || "none"}`);
}

// ---------- main ----------
const lists = await loadLists();
// exitCode rather than process.exit(): exiting with a fetch socket still open crashes Node on Windows.
if (lists) await build(lists);
else process.exitCode = 1;
