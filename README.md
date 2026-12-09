# rajanghimire.com

Portfolio and blog of Rajan Ghimire — ML Engineer & AI Systems Builder.
React + Vite. The whole page is one halftone print: strictly black and
white, with a single WebGL canvas drawing the paper and the portrait.

## Layout

```
site/                 source (Vite root)
  index.html          document shell, meta tags, JSON-LD
  src/
    data.ts           all copy — edit here, not in the components
    styles.css        design tokens + every component's styles
    App.tsx           page assembly
    components/       Nav, Typewriter, shared primitives
    sections/         Hero, About, Work, Stack, Projects, Research,
                      Writing, Contact
    halftone/         the canvas: shader, engine, per-section looks
    assets/           portrait-tone.jpg — the portrait's tone map

content/              blog posts and their images (see "Writing a post")
scripts/              the blog + sitemap Vite plugins, and publish.mjs
img/, Resume_2026.pdf static files the document shell links to
dist/                 BUILD OUTPUT — the deployable site (git-ignored)
index.html, assets/,  BUILD OUTPUT — do not edit by hand
blog/, robots.txt,
sitemap.xml
```

`npm run build` typechecks, builds into `dist/`, copies the static files
in beside it, then publishes the build output back to the repo root. Two
consumers, one build:

- the VPS deploy (`.github/workflows/deploy.yml`) rsyncs `dist/`, which
  is why the static files have to be copied into it — `publicDir` is off
  and rsync runs with `--delete`;
- the repo also doubles as the GitHub Pages document root, so commit the
  root build output along with your source changes.

## Commands

```bash
npm install
npm run dev        # local dev server with HMR (serves /blog/ too)
npm run typecheck  # tsc --noEmit
npm run build      # typecheck, build to dist/, publish to the repo root
npm run preview    # serve the built output
```

## The halftone

`site/src/halftone/` is the page's one background effect. (The other
animation is the preloader, `components/Preloader.tsx`: a line drawing of
the portrait from `effects/`, drawn in CSS against a 000–100 counter.)

- **`shader.ts`** draws two things through one screen: the paper (black
  sheets, white sheets, and a ramp of growing dots where they meet) and
  the portrait. Output is ink or no ink — every grey is a dot, a rule or
  a square. The three screens are blended as threshold fields before the
  cut, so moving between them morphs the shapes instead of cross-fading.
- **`engine.ts`** reads the page every frame and eases toward it. Nothing
  is on a timeline; everything is a function of scroll position.
- **`looks.ts`** holds the print settings per section (screen, pitch,
  angle, contrast).
- **`assets/portrait-tone.jpg`** is a continuous-tone reconstruction of
  the three source halftones: R is white-ink coverage for a black ground,
  G is black-ink coverage for a white ground, B is the silhouette.

Three attributes connect a section to the canvas:

| Attribute            | On                | Effect                                             |
| -------------------- | ----------------- | -------------------------------------------------- |
| `data-scene="name"`  | a section         | selects that section's entry in `looks.ts`         |
| `data-slot`          | an empty element  | the portrait is fitted to this box, every frame    |
| `data-paper`         | a section         | the section is white (`"end"` for the last one)    |

The portrait appears twice, in About and in Contact, both times as the
line engraving. It is stroked in like a pen plot once its slot is on
screen, and wiped when the slot has scrolled right out of view.

So where the portrait sits is ordinary CSS — position the slot and the
canvas follows, at every breakpoint.

Everything above the canvas is laid over it with
`mix-blend-mode: difference`, which is why no section sets a background
or a text colour: white means "the opposite of what is printed
underneath". Two consequences worth knowing before editing
`styles.css`: black is transparent, and to fill something you paint it
`#fff` with `#000` contents.

Without WebGL the canvas steps aside and the page is plain white on
black. `prefers-reduced-motion` gets the finished print with no motion.

## Editing content

Everything visible on the page comes from `site/src/data.ts`: roles,
bullets, projects, publications, skills, contact links. Adding a project
is one entry in the `projects` array; its `kind` decides which tab it
lands under — `software` for models and pipelines, `engineering` for the
systems software around them.

## Writing a post

The blog lives at `/blog/` and is static HTML, rendered at build time by
`scripts/blog/` (a Vite plugin — no router, no client framework).

```
content/posts/<slug>.md   →  /blog/<slug>/     the filename is the URL
content/img/**            →  /blog/img/**
```

To publish, add a Markdown file with this front matter and run the build:

```markdown
---
title: "KV caching, from scratch"
date: 2026-01-31
description: "One line for the index, the homepage and link previews."
tags:
  - "PyTorch"
---

Body in Markdown. Images: ![alt](/blog/img/kv/kv.png)
```

- Posts are listed newest first; the homepage's Writing section shows the
  latest five and reads the same front matter (`virtual:posts`).
- Math is KaTeX, typeset at build time. It is found *after* Markdown has
  run, as Hugo + auto-render did for the older posts, so TeX is written
  Markdown-escaped: `\\\\` for a line break, `\\_` for an underscore.
- Fenced code is highlighted at build time (`python`, `bash`); anything
  else is shown plain. A one-column table with an image in the header row
  and a caption beneath it becomes a `<figure>`.
- Keep images under ~500 KB — they are copied as they are.
- `npm run dev` serves the blog too and reloads when a post changes.
- `blog/` at the repo root is build output (like `assets/`); edit
  `content/`, never `blog/`.
