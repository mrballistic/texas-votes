---
name: Texas Votes Atlas
description: Texas as solid blocks standing on the desert, lit by one sun at two hours.
colors:
  dusk-ink: "#f4effb"
  dusk-ink-soft: "#c5b9dd"
  dusk-sky-ink: "#fff6ee"
  dusk-panel: "#231a42"
  dusk-panel-raised: "#30255a"
  dusk-line: "#483a70"
  dusk-go: "#ffc65c"
  dusk-go-ink: "#2a1408"
  dusk-link: "#ffd58a"
  dusk-strip-1: "#c98bd0"
  dusk-strip-2: "#ffa585"
  dusk-alarm: "#ff9c93"
  dusk-dem-0: "#3e4d92"
  dusk-dem-1: "#3f69c4"
  dusk-dem-2: "#3f86ee"
  dusk-dem-3: "#4da2ff"
  dusk-dem-4: "#7cc0ff"
  dusk-rep-0: "#5c2f50"
  dusk-rep-1: "#86304e"
  dusk-rep-2: "#b2344a"
  dusk-rep-3: "#e0434d"
  dusk-rep-4: "#ff5b54"
  dusk-no-data: "#4b4460"
  dusk-tie: "#8d84a6"
  day-ink: "#22183d"
  day-ink-soft: "#5a4d78"
  day-sky-ink: "#1b1238"
  day-panel: "#fdfbff"
  day-panel-raised: "#f1ebf8"
  day-line: "#d9d2e6"
  day-go: "#ffb648"
  day-go-ink: "#2a1405"
  day-link: "#5a2a9c"
  day-strip-1: "#b9a6ee"
  day-strip-2: "#ffb49a"
  day-alarm: "#a3182f"
  day-dem-0: "#b0bff0"
  day-dem-1: "#809be8"
  day-dem-2: "#5078de"
  day-dem-3: "#2b57c9"
  day-dem-4: "#143a9f"
  day-rep-0: "#f0b5b5"
  day-rep-1: "#e88a8c"
  day-rep-2: "#da5a61"
  day-rep-3: "#c5303f"
  day-rep-4: "#9c1530"
  day-no-data: "#c9c2d3"
  day-tie: "#847a99"
typography:
  display:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "2.625rem"
    fontWeight: 750
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 750
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  title:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  year:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 750
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  figure:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.5
  small:
    fontFamily: "'Schibsted Grotesk Variable', system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  radius: "6px"
  inner: "4px"
  tag: "3px"
  rail: "2px"
  round: "50%"
spacing:
  gutter: "28px"
  gutter-phone: "14px"
  control-gap: "8px"
  group-inset: "3px"
  header: "64px"
  strip: "116px"
  panel-width: "380px"
components:
  segment:
    textColor: "{colors.dusk-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.inner}"
    padding: "0 12px"
    height: "38px"
  segment-selected:
    backgroundColor: "{colors.dusk-go}"
    textColor: "{colors.dusk-go-ink}"
  segment-selected-day:
    backgroundColor: "{colors.day-go}"
    textColor: "{colors.day-go-ink}"
  play:
    backgroundColor: "{colors.dusk-go-ink}"
    textColor: "{colors.dusk-go}"
    rounded: "{rounded.round}"
    size: "56px"
  select:
    backgroundColor: "{colors.dusk-panel}"
    textColor: "{colors.dusk-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.radius}"
    padding: "0 38px 0 14px"
    height: "44px"
  place-panel:
    backgroundColor: "{colors.dusk-panel}"
    textColor: "{colors.dusk-ink}"
    rounded: "{rounded.radius}"
    padding: "22px 24px"
    width: "380px"
  place-panel-day:
    backgroundColor: "{colors.day-panel}"
    textColor: "{colors.day-ink}"
  map-name:
    textColor: "{colors.dusk-ink}"
    rounded: "{rounded.tag}"
    padding: "1px 7px"
  result-rail:
    backgroundColor: "{colors.dusk-line}"
    rounded: "{rounded.rail}"
    height: "10px"
  note:
    backgroundColor: "{colors.dusk-panel-raised}"
    rounded: "{rounded.inner}"
    padding: "8px 10px"
---

# Design System: Texas Votes Atlas

## Overview

**Creative North Star: "Marfa Light, Violet Sunset"**

Texas is a set of solid, matte blocks standing on open desert. Height is votes cast, and color is who won and by how much. A sky crosses the top of every page, and the content sits on the ground below it.

Dusk and day are one place at two hours, not a dark skin and a light skin. Dusk runs from indigo through magenta to a burning horizon over plum ground. Day is a lavender sky over pale pink sand. Changing the theme moves the light: sky, ground, shadow direction, shadow length and edge color travel together from one hour to the other.

The sky and the blocks carry the drama. Panels, controls and tables are flat, plain and quiet so that the results stay readable. The visitor's saved choice sets the hour; without one, the device's light or dark preference does.

**Key Characteristics:**
- One violet sunset sky, in two themes named dusk and day.
- Extruded blocks with cast shadows; flat interface surfaces without them.
- Red and blue reserved for the two main parties; gold for the current choice.
- One typeface at several weights, with proportional figures.
- Motion that settles quickly, and becomes an instant change when reduced motion is on.

## Colors

Violet neutrals and sunset gold surround two strictly reserved party ramps. Names below omit the theme: each exists as a `dusk-` and a `day-` token.

### Primary
- **Sunset gold** (`go`, dusk `#ffc65c`, day `#ffb648`): the selected option, the current election in the turnout bars, text selection, and the warm end of the timeline. Text on it is always `go-ink`. At dusk it is also the focus ring and the filled button.
- **Link** (`link`, dusk `#ffd58a`, day `#5a2a9c`): text actions and small interactive icons. At day the violet also takes the focus ring and the filled button, because gold does not stand out on a white panel.

### Secondary
- **Timeline sunset** (`strip-1`, `strip-2`, then `go`): one horizontal gradient, `linear-gradient(90deg, strip-1, strip-2 45%, go)`, used only for the election timeline. All text on it is `go-ink`, or cream (`#fff4e2`) on a `go-ink` fill.
- **Alarm** (`alarm`, dusk `#ff9c93`, day `#a3182f`): the text of a failure message, beside a Retry or Reload action. At day it is very close to the strongest Republican step, so it is only ever text, never a fill.

### Party ramps
Each main party has five steps for its lead over second place: under 5 points, 5 to 15, 15 to 30, 30 to 50, and 50 or more. The number in the token is the step, from 0 to 4.

- **Democratic blue** (`dem-0` to `dem-4`) and **Republican red** (`rep-0` to `rep-4`): blocks, seats, bars and lines. At dusk a stronger lead is brighter; at day it is darker. Step 3 is the party's single color for bars, lines and swatches.
- **Smaller parties**: Libertarian (`#d9b98a` dusk, `#8a5f1c` day), Independent (`#45c7c0`, `#0b7f74`), Green (`#5fc79a`, `#1f7a53`), and one neutral for all others (`#b3a9cc`, `#6a6080`). Their steps mix from a neutral ground (`#3a2f5c`, `#efe8f4`) at 40, 55, 70, 85 and 100 percent.
- **Candidates in primaries and runoffs**: eight colors in order of statewide votes, with the eighth shared by everyone after it. Party color would say nothing there. The list avoids red and blue.
  - Dusk: `#2fc4b2`, `#f79a4b`, `#a48bff`, `#f07fc0`, `#9ccc52`, `#f3d36b`, `#c79a7a`, `#9a90b5`.
  - Day: `#0b7f74`, `#b8560b`, `#5b3fc4`, `#b8297f`, `#4a7a10`, `#8f6b00`, `#7a4a2a`, `#6a6080`.
- **No votes** (`no-data`) and **Tie** (`tie`): violet grays. Each gets its own labeled swatch in the legend when it occurs.

### Neutral
- **Ink** (`ink`) and **Soft ink** (`ink-soft`): body text, and supporting text such as dates, sources and vote counts.
- **Sky ink** (`sky-ink`): text that sits directly on the sky.
- **Panel** (`panel`), **Raised panel** (`panel-raised`) and **Line** (`line`): the surface, the inset or hover surface, and rules and empty bar rails.

### Sky and ground
These are gradients, not tokens.

| Part | Dusk | Day |
|---|---|---|
| Sky behind the map | `#170f3d`, `#46278a` 40%, `#a4519f` 72%, `#f59a86` | `#8b9ff0`, `#c9c3f5` 55%, `#ffe3cf` |
| Ground | `#4b2c55` at the horizon, `#261a40`, `#150f2c` | `#f3d3bd` at the horizon, `#efe0de`, `#e6e1ef` |
| Page heading on Districts and Sources | `#170f3d`, `#35206f`, `#6d3789`, `#c0637f`, `#f59a86` | `#8b9ff0`, `#c9c3f5` 62%, `#ffe3cf` |

### Named Rules
**The Two Parties Rule.** The red and blue ramps mean Republican and Democratic. They never decorate, never mark a state, and never stand for a candidate in a primary or runoff.

**The Second Signal Rule.** Color never carries a party difference alone. Bars name the candidate and the party, tooltips add a party code, district names on the Districts page end in R or D, seat counts are written out, and the gap chart puts Republican advantage above the line and Democratic advantage below it. County and precinct blocks carry no mark of their own: the tooltip, the results panel and the data table name the winner. A new view needs a cue of its own.

**The Even Hand Rule.** Neither party gets the stronger color. At step 3 the contrast of the two against the panel stays within a ratio of 1.6, and neighboring steps are separated by the same minimum for both parties. Tests hold both limits.

## Typography

**Display and Body Font:** Schibsted Grotesk Variable, with system-ui and sans-serif as fallbacks. It is served with the site.

One sturdy grotesque does everything. Rank comes from size and weight, from 400 for body text to 750 for headings, with slightly tightened tracking on the largest sizes.

### Hierarchy
- **Display** (750, 2.625rem, 1.1): the contest name on Explore and the page title on Sources. The contest button tightens its line height to 1.02. Explore drops to 1.875rem on narrow screens and Sources to 2rem; the Districts title is 2.25rem, then 1.75rem.
- **Headline** (750, 1.75rem, 1.1): the place name at the top of the results panel, 1.375rem in the slimmer tablet panel.
- **Title** (700, 1.5rem, 1.1): section headings on Districts. Sources uses 1.625rem at 720, and "Over time" in the panel is 1.125rem.
- **Year** (750, 1.875rem, 1.1): the current election on the timeline, the loudest item on the strip.
- **Figure** (700, 1.375rem, 1.2): vote shares in the results panel.
- **Body** (400, 1rem, 1.5): running text, held to 56ch and opened to a line height of 1.6 on Sources.
- **Label** (600, 0.875rem): buttons, selects and segmented controls.
- **Small** (400, 0.8125rem): notes, sources and legends. Map names use this size at 600. The smallest text is 12px, on the legend scale and the trend chart axes.

### Named Rules
**The Plain Figures Rule.** Never turn on tabular figures (`tnum`). This typeface draws them as code-style digits, which look like another font. Columns of numbers align right and keep proportional figures.

**The Sixteen Pixel Field Rule.** On touch screens, selects and inputs are at least 1rem, or an iPhone zooms the page when one takes focus.

## Layout

Explore is one full-window scene. The map fills it, the header lies on the sky, the contest name sits at the upper left below the horizon, legend and controls are at the lower left, the results panel is on the right, and the timeline runs along the bottom. Districts and Sources are scrolling pages that open with a sky-colored heading.

The side gutter is 28px, and 14px on narrow screens. The header is 64px tall, the timeline 116px and the panel 380px wide. Controls are 8px apart, and grouped buttons have a 3px inset.

Breakpoints are in em, so they respond to the visitor's text size.

| Width | Explore |
|---|---|
| 80em and up | The full scene, with a 380px panel. |
| 60em to 80em | The panel narrows to 320px, and the legend moves to the lower right, over the Gulf. |
| Under 60em | The page scrolls: map (66svh, at least 560px), timeline, then a full-width panel. The legend moves to the upper right. |
| Under 43.75em | Map (60svh, at least 440px), timeline, controls, panel, then legend. A tapped place shows a short result card over the map. |

Header links and headings shrink below 47.5em. On Districts, two plans sit side by side and stack below 60em; below 43.75em a comparison table becomes one block for each measure.

**The compact panel.** On a window at least 60em wide and at most 60em tall, the results panel tightens so that a place's whole history fits. Vertical padding becomes 14px, gaps between bars go from 10px to 6px, bar rails from 10px to 8px, the share chart from 168px to 106px, and the turnout chart from 84px to 54px. Text sizes do not change.

### Named Rules
**The Own Ground Rule.** A name on the map stays on the ground it names. City names stand on top of their own blocks. County and district names lie on their own area, and appear only when that area is large enough on screen to hold them. A county name hides when a taller block would stand in front of it or under it. No name covers another name. On Explore, names also stay clear of the heading, the legend and the panel.

**The Clear Ground Rule.** Heading and legend sit straight on the ground while the state is framed. Once the visitor moves in and blocks can pass beneath them, both gain a panel surface at 94% opacity.

**The Thumb Rule.** On touch screens every control is at least 44px tall. With a mouse, dense controls may shrink: 38px for map controls, 36px for tabs and 32px for election types.

## Elevation & Depth

Real depth belongs to the map. Interface surfaces are flat, and separate by tone: `panel` on the scene, then `panel-raised` inside a panel. Tooltips and menus add a 1px `line` border.

### The sun
There is one sun for each theme. Its light is white in both, because tinted light turns Democratic blue gray.

| | Dusk | Day |
|---|---|---|
| Direction, clockwise from north | 325° | 290° |
| Shadow length for each unit of height | 0.85 | 0.5 |
| Light intensity | 0.34 | 0.26 |
| Shadow | near-black plum at 50% | mauve at 30% |
| Block edges | dark plum at 75% | warm white at 70% |
| Selection outline and district lines | cream | near-black violet |

Overlapping shadows darken the ground only once. Edges are hairlines about 0.8px wide, a hovered block gets about 1.8px, and the selected block about 3.2px. District lines are drawn on roofs and ground, never down the side of a block.

Height uses the same scale in every election, so growth between elections is real growth. All blocks shrink at the same rate as the visitor zooms in. The tilted view is pitched 48° and turned 12° counterclockwise; the flat view is straight down with north up.

### Motion

| Change | Time | Behavior |
|---|---|---|
| Opening | 1100ms | The map starts flat, then tilts as the blocks rise, once. |
| Rise (Flat to 3D) | 800ms | Blocks and camera share one easing and move as one. |
| Lay flat (3D to Flat) | 600ms | Lying down is quicker than standing up. |
| New election or contest | 900ms | Every block changes height and color from wherever it is now. |
| Theme turn | 900ms | Sky, ground, sun, shadows and timeline cross together. |
| Fly to a place | 1400ms | Also used by Reset view. |
| Zoom and pan buttons | 250ms, 200ms | |
| Result bars | 700ms | Bars scale from the left. |
| Timeline marker | 500ms | 140ms while the visitor drags it. |
| Press | 120ms | Buttons scale to 0.95. |

Most changes start fast and settle. Interface movement uses `cubic-bezier(0.16, 1, 0.3, 1)`; the theme turn eases at both ends with `cubic-bezier(0.45, 0, 0.2, 1)`.

During a theme turn, panels change over 160ms after a 270ms wait. Their text switches at 350ms, halfway through that change, so it never fades through its own background.

**With reduced motion on,** blocks, camera, sun and sky go straight to their final state: no opening, rise, morph or theme fade. Fly-to moves become jumps, CSS transitions take no time, and the Play button is not shown. On a phone, tapping the result card jumps to the full results instead of scrolling.

### Named Rules
**The One Sun Rule.** Light, shadow and edges come from the theme's one sun. Never light, shade or outline a block by hand.

**The Flat Panel Rule.** Panels, menus, dialogs and buttons cast no shadow. Use a surface tone or a 1px line.

## Shapes

Corners are slightly softened. Surfaces such as panels, control groups, selects, menus and dialogs use 6px. What sits inside them uses 4px: segmented buttons, tabs, list items and notes. Names on the map use 3px and bar rails 2px. Only the Play button, the timeline marker and the info buttons are round.

Data marks stay square: blocks, seats, legend steps, tooltip swatches and turnout bars have no rounding. On small screens the results panel runs edge to edge and loses its corners.

Icons are Material Design Icons as inline SVG, in the color of the text beside them. An icon alone always has a spoken name.

## Components

### Buttons
Plain and quiet until chosen.
- **Text action:** `link` color, underlined with a 0.2em offset, no fill. Used for Retry, Show all and View as table.
- **Icon button:** 44px square, no fill, 6px corners. Hover fills with `panel-raised`.
- **Filled button:** 600 weight, for recovery and dialog actions. Gold with `go-ink` at dusk, violet with white at day.
- **Play:** a 56px `go-ink` circle with a gold icon, 48px below 60em.
- **Press:** scale to 0.95 with a light tint of the text color.
- **Focus:** a 2px ring with a 2px offset, gold at dusk and violet at day. On the timeline the ring is `go-ink`.
- **Disabled:** no fill and lower opacity. A line of text says why precincts are unavailable.

### Segmented controls
A `panel` group with a 3px inset and 4px buttons inside. The chosen one fills with gold; the others stay unfilled. On the timeline the chosen one is `go-ink` with cream text, because the strip is already gold.

### Inputs
Selects are native, with the arrow replaced: panel fill, no border, 6px corners, 44px tall (48px on Districts). Search fields are outlined and compact, with the label in `ink-soft` at full opacity.

### Navigation
The header is transparent and lies on the sky. Links are 500 weight in `sky-ink`. The current page has a 3px underline; hovering another link draws 40% of one. The theme button shows the current hour by name, or only its icon on narrow screens.

### Results panel
The place name, votes cast, then one bar for each candidate: name and share on one line, a rail, then party and votes in small soft text. A chosen place adds its history as a chart or table. Source and the unofficial notice close every panel.

### Timeline (signature)
The strip runs through the colors of the sunset. Elections are ticks spaced by date, and a dark marker with a cream ring sits at the current one, with its year in large type. Special elections have shorter ticks. Elections without the current contest have fainter ones. It is one slider: drag it, tap it or use the arrow keys.

### Seat strip (signature)
One equal square-cornered block for each district, sorted by result, with a line at half the seats. It counts what a map of land cannot show. The count is also written above it.

### Legend
Five joined steps for each party that leads somewhere, with "Republican lead" or "Democratic lead" beside them and the lower edge of each step below. It ends with what height means.

### Charts
Lines are 2 to 2.5px, with points ringed in `panel` color. The current election is a larger point with a dashed rule or a gold bar. In the trend chart, smaller parties have dashes as well as colors, while the Democratic and Republican lines are both solid and differ only by color. The chart's table version and the spoken text for each election name them. Two district plans differ by solid and dotted lines. Every chart has a table version.

### Tooltip
A 1px-bordered panel with the place, up to three leaders, their shares and votes. It appears for a pointer that can hover, never for a touch.

## Do's and Don'ts

### Do:
- **Do** use the party ramps from `colors.ts` for any result, with step 3 for bars and lines.
- **Do** give every party difference a name, letter or position as well as a color.
- **Do** define every new color for both dusk and day, and keep text at a contrast of 4.5:1 or more on its surface.
- **Do** use gold with `go-ink` for the current choice, and `go-ink` on the timeline.
- **Do** say in words when numbers are estimates, unofficial or missing, next to the numbers.
- **Do** make each new animation an instant change under `prefers-reduced-motion`, including movement started from script.
- **Do** keep touch targets at 44px or more.
- **Do** write in sentence case with curly quotes.

### Don't:
- **Don't** use party red or blue for decoration, status, links or buttons.
- **Don't** turn on tabular figures.
- **Don't** add shadows to panels, menus or buttons. Cast shadows belong to blocks.
- **Don't** tint the map's light or give one block its own light.
- **Don't** change the height scale between elections.
- **Don't** let a name on the map rest on ground it does not name.
- **Don't** treat day as an inverted dusk. It has its own sun, sky and ramps.
- **Don't** add a second typeface, outside fonts, basemap tiles or emoji.

### Footer and cookie notice

The footer is one quiet line on `panel` in small soft ink: copyright, version and build, then Privacy, Terms and Cookie settings. On wide screens it sits under the timeline, 36px high.

The cookie notice is a card, not a modal. It never takes focus on a first visit, gives Decline and Accept the same weight, and covers no control on wide screens. On phones the page gains room to scroll clear of it.
