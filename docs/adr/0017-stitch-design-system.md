# 0017. The UI follows the Stitch design system

Status: accepted
Date: 2026-12-20

## Context

The first screens used a dark terminal theme: background `#0e1116`, accent `#6ea8fe`, and IBM Plex Mono for numbers. The approved screens are the light purple Stitch mockups in `mockups/stitch/`. The live tokens follow those screens. The written design system and the chart tests had kept the dark colors after the screens changed.

## Decision

finmon uses one design system, the Stitch light theme. Screens read CSS tokens from `frontend/src/design-system/tokens.css` and the primitives in `frontend/src/design-system/`. Pages do not introduce a second palette or a third-party component kit. Charts read the same tokens for candles, volume, grid, axis, and drawings.

`docs/design-system.md` is the written token list, and it matches `tokens.css`. A later visual change updates the tokens, that document, and the screens together. The dark theme is not a second theme.

## Consequences

The app background is `#f9f9f9` and the accent is `#5b3fd4`. Up stays green and down stays red. The Stitch mockups are the visual reference. Build spec: `docs/design-system.md`.
