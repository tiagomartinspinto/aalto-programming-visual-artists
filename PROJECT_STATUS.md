# Project Status

Current state and remaining work. For identity and principles see
[PROJECT_DIRECTION.md](PROJECT_DIRECTION.md); for past changes see
[CHANGELOG.md](CHANGELOG.md).

## State

- The 2026-2027 course is complete: Sessions 1-7, thirteen sketches with
  worksheets and Processing versions, two project briefs, a final project and
  a qualitative assessment framework.
- The site was redesigned in December 2026 and shows only 2026-2027. The two
  earlier years are in `archive/2024-2026/`.

## To do

- **Before the redesign is published:** set Settings > Pages > Source to
  "GitHub Actions". On 28 December 2026 it was "Deploy from a branch", which
  publishes the whole repository, archive included.
- **Teacher decisions:** scheduling and deadlines for each project stage, how
  work is submitted, and any grading scale beyond the published framework.
- **Licence** for the original teaching material. None exists yet.
- **Playwright update** proposed by Dependabot (1.60.0 to 1.62.1).

## Ideas, not commitments

- An optional workshop on images as data (`pixels[]`, invert, grayscale,
  threshold) with a small bundled file. No camera, microphone or FFT. The
  archived 2024-2025 Session 07 is a starting point.
- Bringing back Spiral Spins or Particles with Noise as optional sketches.

## Known limits

- The Lab page allows `unsafe-eval` because it runs the code students write.
- The Lab does not run saved edits on its own, so an endless loop cannot lock
  the page after a reload.
