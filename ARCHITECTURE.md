# Repository Architecture

A static site with no framework. One academic year is public at a time; earlier
years are kept in the repository but not published.

```mermaid
flowchart TD
  Data["years/YYYY-YYYY/course-data.js<br>all session and sketch text"] --> Pages["tools/build-pages.mjs"]
  Pages --> Home["index.html<br>session list only"]
  Pages --> Sessions["sessions/session-XX/index.html"]
  Pages --> Sketches["web/SKETCH/index.html"]
  Data --> Lab["web/lab.html + assets/lab.js"]
  Live["tools/live-site.mjs<br>which year is public"] --> Pages
  Live --> Site["tools/build-site.mjs"]
  Site --> Output["_site/<br>what GitHub Pages publishes"]
```

## Where things are

| Path | What it is | Edit by hand? |
| --- | --- | --- |
| `index.html` | Home page | Yes, except between the `sessions` markers |
| `404.html` | Missing pages | Yes |
| `assets/site.css` | The only stylesheet | Yes |
| `assets/home.js` | The live sketch at the top of the home page | Yes |
| `assets/previews.js` | Pause and play for the small running sketches | Yes |
| `assets/sketch-page.js` | Canvas-only view and drawn pointer inside previews | Yes |
| `assets/lab.js` | The Lab | Yes |
| `years/YYYY-YYYY/course-data.js` | Text and links for sessions and sketches | Yes |
| `years/YYYY-YYYY/projects/`, `web/lab.html` | Projects page and Lab page | Yes |
| `years/YYYY-YYYY/web/SKETCH/sketch.js`, `source/` | Sketches, worksheet texts, Processing files | Yes |
| `years/YYYY-YYYY/sessions/`, `web/SKETCH/index.html`, `web/SKETCH/worksheet.html`, year `index.html` | Generated pages | No, run `npm run build` |
| `archive/` | Earlier years with their own old assets | No |
| `_site/` | Build output, not committed | No |

## Things that depend on each other

- The Lab saves student edits in the browser under `pva-lab:<year>:<sketch id>`.
  Changing the `year` value or a sketch id hides edits students already saved.
- `years/YYYY-YYYY/index.html` only forwards to the home page, for old links.
- `404.html` is served at any depth, so its links start with the project path
  `/aalto-programming-visual-artists/`. So does `tools/static-server.mjs`. If
  the repository is renamed or gets its own domain, update both.
- Previews run in sandboxed frames. They reach the page only through the
  `pva-pause` and `pva-play` messages.
- The Lab page is the only page that allows `unsafe-eval`, because it runs the
  code students write.
