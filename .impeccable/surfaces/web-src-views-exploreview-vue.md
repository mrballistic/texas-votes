---
version: 1
slug: "web-src-views-exploreview-vue"
primary_target: "web/src/views/ExploreView.vue"
related_targets: []
---

# Explore

Mode: Operate. Audience: Dana, the curious Texan; then Marcus. Job: see how a place voted, how many votes stand behind the color, and how that changed.

Confirmed by the owner on 2026-12-26: the Marfa light direction, then color scheme 2 (violet sunset) for dusk and day. References: `.impeccable/mocks/decision/assigned.html` for arrangement, `.impeccable/mocks/color/2-dusk.html` and `2-day.html` for color, horizon, ground and shadow.

## Direction contract

- **THESIS:** Texas is a set of solid blocks standing on the desert at sundown, where height is votes cast. It refuses the flat red map that makes land look like voters.
- **OWN-WORLD:** Indigo to magenta sky, burning horizon, plum ground, long shadows; by day a lavender sky over pale pink sand. Matte solids, gold for "where you are" only, a timeline strip in the sunset's colors, Schibsted Grotesk.
- **STORY:** The visitor sees that a few towers hold most votes, picks a place, reads its result and its history, then moves through elections and watches blocks rise, fall and change color.
- **FIRST VIEWPORT:** Sky band across the top holding the navigation; the state fills the center and left; contest title at upper left under the horizon; view controls and legend at lower left; the place panel at right; the timeline strip across the bottom with Play first.
- **FORM:** Grounded direction 4 of 7. seed:d5e75e7038e747b7
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

## Signature interaction and motion

- Changing the election morphs every block's height and color together over about 900 ms.
- Switching theme moves the sun: sky, ground, light and shadow direction change together.
- Opening tilts once from flat to 3D. Reduced motion: every one of these is an instant change.

## Constraints

Shadows need a custom layer; the map library has none. Trim shapes to the coast. Light must be white or the blue goes gray.
