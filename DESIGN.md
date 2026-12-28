# Design

How the course site looks and behaves. Read
[PROJECT_DIRECTION.md](PROJECT_DIRECTION.md) first for why the project exists.
Exact sizes and breakpoints live in `assets/site.css`, the only stylesheet.

The look grew out of the site's original terminal skin, kept with the older
years in `archive/2024-2026/`. Change it by evolving that look, not by replacing
it.

## The idea

**The site is a terminal, and the drawings are what it prints.** Black Courier on
white, with the marks a programmer would recognize.

1. **Keep the marks.** `C:\PVA>` before the site name, `[DIR]` and `/` in the
   navigation, `/* title */`, `== heading ==`, `> subheading` and `[BUTTON]`.
   They are added in CSS and hidden from screen readers.
2. **Words on the left, drawing on the right**, on every page. In the Lab the
   words are the code. On a phone they stack.
3. **Drawings sit on graph paper.** Nothing else does.
4. **Color and motion belong to the sketches.** The page itself is black, white
   and one light gray for hover and the current page. One button pauses every
   preview.
5. **Say things once.** A sketch is listed under its session and nowhere else
   on a page. No tags, badges, counters or labels that are the same on every
   item.

## Type

Courier New, from the reader's own computer. Headings and buttons are heavy
capitals; prose is regular and in normal case. Code keeps its own case, because
capitals would change what it says. Keep prose under about 65 characters per
line.

## Parts

- **Header.** The course name, then Sessions, Projects and Lab. The same on
  every page; the current one is framed.
- **Session strip.** Numbers 1 to 7 on session pages. The current one is framed.
- **Frame.** A 2px black line. A thick left edge marks a session or a sketch.
- **Live code.** The home page sketch beside its own code. The code shown must
  always describe the picture beside it. A framed number can be changed.
- **Preview.** A small running sketch at its real proportions. A drawn pointer
  shows what the mouse does until a real one arrives.
- **Actions.** One framed button for the main thing to do (usually "Edit in the
  Lab"), then underlined links.
- **Plan.** Before, during and after class. It stays in view on wide screens.
- **Idea.** A teaching diagram with a title and one sentence. Black line work,
  with a text alternative. Only where the code alone does not show the idea.
- **Status line.** Under the Lab editor. An error starts with "Error", quotes
  the real message and gets a frame. A few pastes that are not p5.js code get a
  plain explanation instead.

## Do not add

Shadows, rounded corners, gradients, an accent color, a second typeface, icons,
decorative animation, frames inside frames, or files from other hosts.

## Every page must

- work at 320px wide without sideways scrolling; only code scrolls inside itself;
- show a visible focus outline on every control, and start with a skip link;
- have one main heading, with the others nested in order;
- never carry meaning by color alone;
- hold previews still until Play when the visitor prefers reduced motion;
- show its text without JavaScript.

Look at a changed page at desktop and phone width before calling it done.
If a change breaks a rule here, update this file and say why.
