# Programming for Visual Artists

[![Check course site](https://github.com/tiagomartinspinto/aalto-programming-visual-artists/actions/workflows/quality.yml/badge.svg)](https://github.com/tiagomartinspinto/aalto-programming-visual-artists/actions/workflows/quality.yml)
[![Deploy course site to GitHub Pages](https://github.com/tiagomartinspinto/aalto-programming-visual-artists/actions/workflows/pages.yml/badge.svg)](https://github.com/tiagomartinspinto/aalto-programming-visual-artists/actions/workflows/pages.yml)

Aalto University course materials maintained by Tiago Martins Pinto.

The live site shows the current academic year. Earlier years are kept in this repository as a record.

**Authorship and responsibility:** This site and its course materials are authored and maintained by Tiago Martins Pinto. The materials may be used in teaching at Aalto University, but this is a personal teaching site and course archive, not an official Aalto University publication. Responsibility for the content rests with the author.

**Public repository warning:** This repository is public. Do not commit grades, unpublished third-party work, personal data, or internal university material. Anyone can read everything committed here, including files that are not on the live site.

Live site: [tiagomartinspinto.github.io/aalto-programming-visual-artists](https://tiagomartinspinto.github.io/aalto-programming-visual-artists/)

## What is here

- [years/2026-2027/](years/2026-2027/) is the current year: seven sessions, thirteen sketches, the Lab and the projects.
- [archive/](archive/) holds 2024-2025 and 2025-2026. They are not on the live site.
- [MAINTAINING.md](MAINTAINING.md) explains how to change the site and start a new year.
- [PROJECT_DIRECTION.md](PROJECT_DIRECTION.md) and [DESIGN.md](DESIGN.md) explain why it is the way it is.
- [ARCHITECTURE.md](ARCHITECTURE.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), [CHANGELOG.md](CHANGELOG.md) and [SECURITY.md](SECURITY.md) cover the rest.

## Working on it

```bash
npm run build
```

writes the generated pages and the public copy in `_site/`. Then

```bash
npm run check
```

checks links, course data and page requirements. Neither needs anything installed besides Node 22.

## Attribution And Licensing

Reused examples and teaching libraries should stay attributed in the relevant page, source folder, or maintenance notes. Prefer local copies of teaching libraries when they are needed for a stable classroom experience.

## Publishing

GitHub Pages publishes `_site/` through the workflow in `.github/workflows/pages.yml` when `main` changes. The Pages source in the repository settings must be "GitHub Actions"; see [MAINTAINING.md](MAINTAINING.md#publishing).
