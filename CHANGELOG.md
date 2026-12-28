# Changelog

## 2026-12-28 (class dates)

- Added the 2027 class dates and times to the home page, the session pages and the project studio section. Session dates come from `date` and `classTime` in `course-data.js`; the studio dates are written in the home and projects pages.
- Session 3 (9 March) is self-study: its page has a timed plan and its slides, and Session 4 starts with the questions from it. It counts for attendance, with no classroom and no set time.
- Gave the projects dates and made the briefs smaller: Brief 1 is due 16 March, Brief 2 is shown on 24 March (or 6 April) and the final project on 14 April. Briefs are studies made mostly in class, and the final project can be a brief taken further. Briefs are handed in on MyCourses.

## 2026-12-28 (redesign, one live year)

- Reworked every page while keeping the terminal look: words on the left, drawings on graph paper on the right, one main button per sketch. One stylesheet (`assets/site.css`) replaces six older ones.
- The home page is now the course page, with a live sketch, the seven sessions with running previews, the projects and a p5.js/Processing table. The old 2026-2027 address forwards to it. All other 2026-2027 addresses are unchanged.
- Worksheets are now pages, with the sketch running beside the steps and code shown as code. They are generated from the same text files, whose steps are unchanged; code words are marked with backticks. The text files stay at their old addresses.
- Code words in the session and sketch texts are shown as code. "Session 04" is "Session 4" in worksheets and sketch comments too.
- Session pages group the Lab, worksheet, sketch and Processing links by sketch. The Lab links to the worksheet.
- Removed from the pages: search, tags, difficulty, durations, related sketches, the current-session panel, empty slide panels and "last updated" lines.
- 2024-2025 and 2025-2026 moved unchanged to `archive/2024-2026/` with the shared files they use. They are no longer meant to be on the live site.
- Project timing now reads the same everywhere: Brief 1 after Session 2, extendable to after Session 3; Brief 2 after Session 5, extendable to after Session 6. The old year page said "after Sessions 01-03" and "04-06".
- Session and sketch pages are generated from `course-data.js` by `tools/build-pages.mjs`. `tools/build-site.mjs` collects only the public files in `_site/`. Checks, browser tests, the new-year tool and both workflows were updated to match, and `COURSE_INDEX.md` is no longer generated.
- The Lab accepts sketches with a variable named `p`, reports errors from `async` functions, places sliders on the canvas, and explains pasted ``` marks, HTML pages, Processing code and blocked files from other websites.
- Shortened the worksheet, session and project texts. Steps and requirements are the same.
- Added rules for using AI to the projects page, and one AI step each to the Hover Grid, Shapes Function, Noise Grid and Particles Follow worksheets: check an answer, find every change, repair code in the wrong language, and write a precise request. All of them also work without an AI tool.
- Previews stay still until Play for visitors who prefer reduced motion.
- What the sketches and Processing files do is unchanged, and saved Lab edits still load.

## 2026-11-28 (Lab classroom fixes)

- The Lab now calls every p5.js event callback a sketch defines (`mouseReleased`, `mouseDragged`, `keyReleased`, `touchStarted`, `windowResized`, and the rest), with the same error reporting as `setup()` and `draw()`.
- Mouse, touch, and keyboard input now reaches a sketch only from the preview (keys also work while nothing on the page has focus), so typing in the editor or clicking buttons no longer triggers it.
- Edits are kept in the browser per academic year and sketch, and can be downloaded. Saved edits are loaded into the editor but not run until the student presses Run, so an endless loop cannot lock the page on reload. Reset to course version asks before deleting edits.
- Sketch descriptions start with a capital letter, and the Lab no longer scrolls sideways on 320px screens.
- All changes are in the shared `assets/lab.js` and `assets/ascii-skin.css`; no year folder changed.

## 2026-11-28 (404 page recovery)

- Fixed the 404 page at nested missing URLs, where it loaded unstyled and its recovery links led to further 404s. Its local paths now start with the GitHub Pages project path.
- Added 2026-2027 to the 404 page navigation and recovery links. `npm run check` now fails if a year is missing there or a 404 link is relative or broken.
- The local static server now answers under the project path and serves `404.html` for missing files.

## 2026-11-28 (year page text and empty slides)

- Replaced maintainer-facing scaffold text on the 2026-2027 year page, and in the `new:year` template, with student-facing text.
- A year with no slide decks now hides the slides nav item, the Slides search filter, and the deck viewer, and keeps a single "no slide decks yet" message. Years with decks are unchanged.

## 2026-09-23 (shared design shell repair)

- Fixed the page header on every session, project, and Lab page in all three academic years: those pages use a bare `<header>` that the shared ASCII skin did not cover, so it kept its per-year dark translucent backdrop and rendered the black site title and `[DIR]` navigation at about 1.3:1 contrast. `assets/ascii-skin.css` now styles any page's own header (`body > header`) as the same white bordered bar as the home and year pages (21:1), and the Lab's current-location item gets the standard marker instead of a tinted one.
- Removed the remaining per-year accent tints from site chrome (Lab privacy notice, Lab current location, slide "Open PDF" links, historical session slide links, inline code chips, the sketch-page runtime rule). Colors inside sketches are untouched.
- Fixed web sketch cards clipping their right edge and text at narrow widths (and some at desktop): the preview's `aspect-ratio` plus `min-height` forced a 368px minimum width inside a narrower card. Fixed once in `assets/year-common.css`.
- Fixed the standalone sketch pages' title overflowing its side column at desktop (the skin's large H1 size applied inside the 260px aside).
- A pressed search filter now inverts (black ground, white text) instead of rendering with a thinner border than the unpressed filters; a Lab error status now gets a frame and heavy weight so it is recognizable without color, keeping its factual "Error: ..." text.
- Session/project content blocks, rhythm cards, and teaching diagrams now use the same 2px frame as the landing pages' content blocks; entry cards keep their heavy left rule and tags keep their thin border. Long project-brief prose is capped at about 80 characters per line (previously about 119).
- On phones the sticky header drops the ornamental `C:\PVA>` and `[DIR]` prefixes and tightens its spacing (at 390px: year page 175px to 131px, session pages 132px to 105px); every path segment and the current-location marker remain.
- Raised the smallest labels in the seven 2026-2027 teaching diagrams to a 15-unit minimum (a few labels repositioned in the recursion and particle diagrams to keep them clear of lines and edges) and reduced teaching-card padding on phones, so the smallest rendered label at 390px went from 8px to about 10.4px.
- No curriculum, Lab behavior, or dependency changes; `years/2024-2025/` and `years/2025-2026/` are byte-for-byte unchanged and inherit the fixes through the shared skin.

## 2026-09-09 (lab status contrast)

- Fixed a real accessibility defect found during a rendered-interface design review: the Lab's privacy notice ("Code edits run locally in your browser and are not uploaded.") rendered at roughly 1:1 contrast, effectively invisible, on all three academic years' Lab pages. The per-year `lab.css` colors for `.privacy-note`/`.file-warning`/`.load-message` were authored for a dark backdrop and never reconciled with the shared light ASCII skin. Fixed once in `assets/ascii-skin.css` so all three years inherit accessible text automatically; no year-specific `lab.css` file was touched, and `years/2024-2025/` and `years/2025-2026/` remain byte-for-byte unchanged.

## 2026-09-08 (teaching diagrams)

- Added seven lightweight, local SVG teaching cards to Sessions 01, 02, 04, 05, 06 (two), and 07, placed on the session pages next to the concepts they support: canvas coordinates, map() ranges, nested-loop rows/columns, function parameter flow, random() vs noise(), the recursion base case, and the particle/array lifecycle. No slide decks, no Session 08, no curriculum changes. Session 03 intentionally has no new visual.
- Fixed an accessibility bug found while rendering the diagrams: a stylesheet rule inside one SVG was overriding a white text label's fill, making it invisible.

## 2026-09-08 (projects and assessment)

- Added 2026-2027 project briefs, Final Project guidance, and a qualitative assessment framework, closing the last gap from the full-course review. Complexity is explicitly not the goal; noise() and recursion are explicitly optional in Project Brief 2. No grading percentages, deadlines, or submission mechanism were invented - none exist in the repository, so scheduling and grading weight remain teacher/institution decisions.
- Fixed the Session 06 bridge wording so it names noise's lineage (Session 02's map(), Session 04's grids) alongside recursion's (Session 05's functions).

## 2026-09-08 (session 7)

- Added 2026-2027 Session 7 covering arrays, objects and particle systems (Array of Dots, Particles Follow), completing the currently-planned core curriculum (Sessions 1-7). Each sketch has a Processing comparison, an independent worksheet, and a debugging moment.
- Discovered and fixed a real safety risk in Particles Follow: emission is now gated behind a named `MAX_PARTICLES` cap, since the worksheet's own suggested edits (slower fade, faster emission) could otherwise grow the particle count without bound. Verified with a stress test and a new pinned regression.
- Caught and corrected a misleading debugging-moment description during testing before committing (see PROJECT_STATUS.md).

## 2026-09-08 (sessions 5-6)

- Added 2026-2027 Sessions 5 and 6 covering functions/parameters/generative systems (Shapes Function) and noise/recursion (Noise Grid, Recursive Tree), each with a Processing comparison, an independent worksheet, and a debugging moment. Recursion is now first-class runnable material with an explicitly taught base case. 2026-2027 now has 6 sessions and 11 web sketches; Session 7 and the optional media session remain unbuilt.
- Discovered and fixed a real safety risk in Recursive Tree: an aggressive branch-length multiplier could make the length-based base case take an intractable number of calls to trigger. Added a call-count safety net independent of the length check, verified with a stress test and a new pinned regression.

## 2026-09-08 (sessions 3-4)

- Added 2026-2027 Sessions 3 and 4 covering conditionals/movement/state (Hover Color, Bouncing Ball Color) and loops/grids/waves (Loop Row, Hover Grid, Simple Waves), each with a Processing comparison, an independent worksheet, and a debugging moment. 2026-2027 now has 4 sessions and 8 web sketches; Sessions 5-7 and noise/recursion remain unbuilt.
- Extended the browser smoke suite with a generic check that every Lab sketch for the newest year loads and runs cleanly, and a pinned regression guarding Bouncing Ball's mutable state variables against the same const/let mistake class fixed in Mouse Shapes.

## 2026-09-08 (correction pass)

- Fixed a Mouse Shapes bug where `circleSize`/`squareSize` were declared `const` in the p5.js sketch while the worksheet instructed students to reassign them; both are now `let`.
- Added a short Color House instruction sheet with a plain-language variable definition, the only Session 2 sketch previously missing one.
- Added an explicit Session 1 -> Session 2 bridge to the Session 02 page, with one short echo in the Mouse Shapes worksheet.
- Reworded the Face Exercise debugging moment so it no longer promises one exact error string.
- Added a Mouse Shapes worksheet step asking students to focus on the background/mouseX relationship before the rest of the sketch, to reduce first-run overload.
- Fixed the Sketch Lab (`assets/lab.js`) so runtime errors thrown inside `draw()`, `setup()`, `preload()`, `mousePressed()`, or `keyPressed()` are now reported in the status bar instead of failing silently; removed a dead, unused `postMessage` error-reporting path from the same file.
- Added browser regression coverage for both the runtime-error reporting fix and the historical Mouse Shapes reassignment bug.

## 2026-09-08

- Hardened repository validation and browser smoke testing ahead of adding a new academic year: narrowed the legacy-content check to exact filenames/links instead of ordinary vocabulary, made year checks exact per year, strengthened `course-data.js` integrity checks, made the browser smoke suite discover published years automatically, and made `npm run smoke:browser` start its own local server. No visible site changes.
- Added the initial 2026-2027 academic-year scaffold and linked it from the course archive as the current year. It intentionally has no sessions, sketches, slides, or Lab yet.
- Added the first two 2026-2027 sessions (Drawing/Coordinates/Functions, Variables/Mouse/Mapping) with browser-first exercises, Processing comparisons, and a Sketch Lab. No slide decks yet.

## 2026-05-05

- Reworked the public site into a white, black-text ASCII / old-OS interface.
- Normalized favicons so every page uses the root `favicon.svg`.
- Removed duplicate year-level favicon and site preview assets.
- Preserved color in Processing works and PDF material.
- Improved landing page copy and reduced oversized headings.
- Fixed 2024-2025 web sketch previews by attaching p5 canvases to the sketch container.
- Extracted repeated inline CSS into shared stylesheet files.
- Added a matching `404.html` page.
- Centralized the ASCII skin in `assets/ascii-skin.css`.
- Fixed contrast in source-code panels.
- Added media and maintenance notes for future cleanup.
- Added accessibility polish for skip links, source-panel state, and Lab controls.
- Removed nested scrolling chrome from web sketch previews.
