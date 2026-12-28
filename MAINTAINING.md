# Maintaining This Course Site

Read [PROJECT_DIRECTION.md](PROJECT_DIRECTION.md) before changing the
curriculum or structure, and [DESIGN.md](DESIGN.md) before changing how pages
look. [ARCHITECTURE.md](ARCHITECTURE.md) lists which files are generated.

## Everyday changes

1. Edit the text in `years/YYYY-YYYY/course-data.js`, a sketch, a worksheet, or
   the projects page.
2. Run `npm run build`. It rewrites the generated pages and `_site/`.
3. Run `npm run check`.
4. Look at the changed pages. After a change to the Lab, previews or
   stylesheet, also run `npm run smoke:browser` (see below).
5. Commit the edited files together with the generated pages.

## Writing text and worksheets

Put `backticks` around code words in `course-data.js` and in worksheets. The
pages show them as code.

A worksheet is a plain text file, and `npm run build` makes the page from it:

- The first two lines (course and sketch) are for people reading the file; the
  page has its own title.
- `---` on a line of its own starts a new section.
- A section can begin with `STEP 1 - Title`, `DEBUGGING MOMENT - Title` or
  `OPTIONAL STRETCH - Title`.
- Lines indented by two spaces are a code example, unless they are a numbered
  list or end with a question mark.
- A paragraph beginning "In Processing," is shown as a side note.

## Adding a session

Add an entry to `sessions` in `course-data.js` with `id`, `title`,
`description` (home page), `intro` (session page), `before`, `during` and
`after`. Optional: `sketchNote`, `ideas` (teaching diagrams) and `slides`, a
path such as `slides/session-01.pdf`, which adds a link to the session page.
Also optional: `date` (`2027-03-02`) and `selfStudy`, a list of timed steps shown
instead of "During class".
Update the "Seven sessions" heading in `index.html` if the number changes.

## Adding a sketch

1. Put the p5.js code in `web/SKETCH-ID/sketch.js`. Its `setup()` should call
   `canvas.parent("sketch")`.
2. Put the Processing file and the worksheet text in
   `source/session-XX/SKETCH-ID/`.
3. Add an entry to `sketches` in `course-data.js`. The `try` text continues the
   sentence "You can ...". Set `demo` to `"move"` or `"click"` if the sketch
   waits for the mouse, so its preview shows something.

## Starting a new academic year

1. Run `npm run new:year -- YYYY-YYYY`. It creates the folder with the Lab, a
   draft of the projects page and an empty `course-data.js`. The public site
   does not change.
2. Add sessions and sketches as above. Adapt earlier material rather than
   copying it whole. The projects page still has last year's dates: change them
   there and on the home page.
3. When the year is ready, set `liveYear` in `tools/live-site.mjs` and update
   the year in `README.md`.
4. Move the previous year out of `years/` into `archive/`. It then needs its
   own copy of `assets/`, `favicon.svg` and the home page to keep working, as in
   `archive/2024-2026/`.
5. Run `npm run build` and `npm run check`.

Links to the previous year stop working on the live site, and edits students
saved in its Lab are no longer reachable. Do this after its course has ended.

## Checks

- `npm run check` confirms that generated pages are up to date, links work,
  public pages never link to unpublished files, course data is complete, and
  pages have the required accessibility and privacy features. It warns about
  large media.
- `npm run smoke:browser` opens the built site in a real browser. Install it
  first with `npm ci` and `npx playwright install chromium`. Set `PVA_SITE_URL`
  to test the live site instead.

Both run on GitHub for every pull request.

## Publishing

`.github/workflows/pages.yml` publishes `_site/` when `main` changes. This needs
**Settings > Pages > Build and deployment > Source** to be **GitHub Actions**.
If the source is "Deploy from a branch", GitHub publishes the whole repository
instead, including `archive/`, the docs and the tools.

## What not to commit

Grades, private data, unpublished third-party work, local scratch files or
temporary exports. See [SECURITY.md](SECURITY.md). Keep media only when a public
page or a self-contained exercise needs it.
