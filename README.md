# paperhurts.dev

The studio homepage: plain HTML and CSS with self-hosted fonts and no third-party requests. The homepage itself has no JavaScript; the only script on the site is in the redirect stubs and the 404 page (see "Project addresses").

## Project addresses

This repo is the GitHub **user site** (`paperhurts.github.io`) with the custom domain `paperhurts.dev`. Any other repo with Pages on and no domain of its own is served at `paperhurts.dev/<repo>/`, so the rule is:

- **A repo with Pages on is a product, or has its own domain** (like `waterways.paperhurts.dev`, which keeps it).
- **Toys have Pages off** and live at `toys.paperhurts.com/<name>/`, built by the separate `toys` repo.

When a toy's Pages goes off, `paperhurts.dev/<name>/` falls through to this site. So the build writes a small redirect stub at `dist/<name>/index.html` for every public repo tagged **`paperhurts-toy`**, forwarding to `toys.paperhurts.com/<name>/` with the visitor's `?query` and `#hash` kept. It does the same for each entry in `redirects` in `projects.config.json` (old path on paperhurts.dev, no leading slash, ending in `/`, mapped to a full `https://` URL); that is how the old `paperhurts.dev/experiments/...` addresses are forwarded. Deeper links, like `paperhurts.dev/<name>/some/page.html`, are forwarded by `404.html`, which GitHub Pages serves for any unknown path; anything that hasn't moved gets a plain "not found" page.

A stub can be deployed before Pages goes off: while the toy's repo still has Pages on, its project site hides the stub. The stub takes over the moment Pages is turned off, so no link is ever dead.

A toy never gets a card here, even if it is also tagged `paperhurts-dev` or listed in `order`.

## Deciding what something is

Ask these questions in order whenever there's a new project, and again any time a project's status feels wrong:

1. **Is it a joke about real people or a real workplace, or does it use someone else's characters, world or brand directly?** → **unlisted toy.** Tag it `paperhurts-toy`, mark it `unlisted`, add `noindex`, and share it by direct link only.
2. **If a stranger emailed a bug report tomorrow, would Sid fix it?** → **product.** Tag it `paperhurts-dev`. Pages on, or its own `*.paperhurts.dev` subdomain.
3. **Anything else** (one-offs, gifts, jokes, "built in one evening", "made for Dad", art inspired by someone else's world) → **toy.** Tag it `paperhurts-toy`, Pages off.

**When unsure, start it as a toy.** Promoting a toy to a product only adds a promise. Demoting a product to a toy breaks one.

**Promoting a toy:** swap the `paperhurts-toy` tag for `paperhurts-dev`, take it out of `toys.config.json`, and give it a home: either turn Pages on or set up its own subdomain, like net-profit. Then remove its redirect stub from the paperhurts.dev build, because a stub would point away from the product.

**Demoting a product** (it's done, or Sid has stopped maintaining it): go the other way, using the Phase 4 steps below. The redirect stub keeps old links working.

## Add a project

For a product, tag the repo on GitHub with the topic **`paperhurts-dev`**. It must be public. The next build adds a card using the repo's description and main language:

```bash
gh repo edit paperhurts/<repo> --add-topic paperhurts-dev
gh workflow run deploy.yml -R paperhurts/paperhurts.github.io   # optional: publish now instead of waiting for the daily build
```

To pin its position or polish the card, add an entry to `projects.config.json`. You can set `label`, `blurb`, `url` (a live site instead of the repo page), and `privacy` (a privacy page on its Pages site, linked in the footer). `extra` holds cards that don't come from a tagged repo, such as the reader app.

For a toy, tag it **`paperhurts-toy`** instead and follow the `toys` repo's README. Leave its Pages off. Nothing needs adding here.

## Promote a toy

1. Swap the tags: remove `paperhurts-toy`, add `paperhurts-dev`.
2. Take it out of `toys.config.json` in the `toys` repo, and deploy `toys`.
3. Give it a home: turn Pages on for its repo (it is then served at `paperhurts.dev/<name>/`), or set up its own subdomain, like net-profit.
4. Deploy this repo. The redirect stub disappears by itself once the toy tag is gone, because stubs are only written for repos tagged `paperhurts-toy`. If the toy also has an entry in `redirects` (the old `experiments/...` ones do), delete that entry by hand.
5. Add an `order` or `cards` entry here if the card needs one.

## Demote a product (the Phase 4 steps)

Do these in this order. Each step keeps the old link working until the next one is safe.

1. In the product's repo, fix `og:url` and `og:image` to point at `https://toys.paperhurts.com/<name>/`, and change any root-relative paths (`/something`) to relative ones, since the toy moves to a new address.
2. Tag the repo `paperhurts-toy`, and add its entry in the `toys` repo's `toys.config.json`.
3. Deploy `toys`, and check that `https://toys.paperhurts.com/<name>/` works.
4. Deploy this repo (`gh workflow run deploy.yml -R paperhurts/paperhurts.github.io`). The stub is now in place underneath, hidden while Pages is still on. The build warns that the toy still has Pages on; that is expected at this step.
5. Turn Pages off on the toy's repo.
6. Check that `https://paperhurts.dev/<name>/` (try it with a `?query` and a `#hash`) lands on the new address.
7. Remove the `paperhurts-dev` tag, and delete any `order` and `cards` entries for it in `projects.config.json`.

## Warnings and the daily build

`npm run fetch` and the deploy workflow ask GitHub for fresh lists, write them to `projects.json` and `toys.json`, and print a `::warning::` (shown on the Actions run) when:

- a repo is tagged both `paperhurts-dev` and `paperhurts-toy` (it is treated as a toy; remove one tag);
- a toy's repo still has Pages on (its redirect stub is hidden until Pages is turned off);
- a public repo has Pages on, neither tag, no domain of its own, and isn't in `expected` or `extra` in the config. It is being served at `paperhurts.dev/<name>/` without anyone deciding it should be. Tag it, give it its own domain, or add it to `expected` if that's on purpose.

In CI, if GitHub can't be reached, the build fails and nothing is published, so the last good deploy stays up. (Building from the committed lists instead could quietly bring back months-old cards.) Locally, it warns and builds from the committed `projects.json` and `toys.json`.

The build also fails if a redirect target isn't an absolute `https://` URL, if a `redirects` path doesn't look like `name/` or `name/sub/`, or if a stub would overwrite a real page.

## Develop

```bash
npm run dev      # build from the committed projects.json and toys.json, and serve at http://localhost:5110
npm run fetch    # refresh projects.json and toys.json from the GitHub API, then build
```

There are no dependencies to install; Node 20+ runs everything. `src/` holds the page templates and CSS, including `404.html`. `scripts/build.mjs` fills in the project cards and privacy links, writes the redirect stubs and the 404 page's redirect table, and writes `dist/`. The local server, like GitHub Pages, answers unknown paths with `404.html`. `.github/workflows/deploy.yml` builds and publishes to Pages on push, daily, and on demand.
