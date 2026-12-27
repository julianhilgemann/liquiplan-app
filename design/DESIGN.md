# Liquiplan design system

The reference for anyone who changes how Liquiplan looks. It says what the system is made of, what each part is for, and which decisions are settled. Values are in `src/styles/tokens.css`; this file names roles and rules and repeats no value.

## Direction

One system, two themes, one timeline. The owner chose from three mockups (2026-12-17); their words are the criteria a change is judged by.

| Taken from | What | The owner's words |
| --- | --- | --- |
| A | The dark theme: black page, content straight on it, few surfaces, one main action in a strong colour (green in the mockup; blue since 2026-12-22) | "clean and minimalistic", "I like how the Optimieren button stands out in Green" |
| B | The light theme and the shape of every UI element: borderless white tiles with a large radius, pill buttons and tabs, the blue, bars with round ends, compact tiles such as "Als Nächstes" and "Liquidität gesichert bis" | "very round corners", "compactness of displayed informations", "the visual appeal of the UI Elements" |
| C | The timeline: balances, ladder and cash flow on one month axis with one cursor; the ladder and cash-flow pages | "the interactive timeline seems the most interesting feature" |
| The live app | Type, consistency, the full set of features | "Typography closer to what we currently have", "stay somewhat in that level of consistency" |

What each mockup got wrong, to be avoided:

- A: one line on a gradient reads as a stock-trading app, and it shows too little ("Granularity of displayed info is poor"). A chart shows the composition of the money, not one total.
- B, C: chart colours picked like a spreadsheet's defaults. Chart colours are designed as one palette (see Charts).
- C: grey bordered panels around everything ("bland"), monospaced figures ("Typography is poor").

## Layers

A view is put together from finished parts. A change is made at the lowest layer that can carry it, and a view that needs something new gets it by adding to a part, never by drawing its own.

| Layer | File | Holds |
| --- | --- | --- |
| Tokens | `src/styles/tokens.css` | every colour, radius, spacing, type size, control height and shadow; the only place such a value is a number |
| Atoms | `base.css`, `controls.css` | one thing: a button, a field, a segmented control, a disclosure, a chevron, a pill |
| Molecules | `molecules.css` | a few atoms doing one job, used in every view (table below) |
| Organisms | `organisms.css` | the larger pieces a page is laid out with: ground, inset and the distance between what stands in them |
| Views | the other stylesheets, `src/markup/`, `src/app/views/` | which organisms and molecules stand where, and the drawing that exists only there (the ladder's bars, the month dots, the timeline) |

A colour is written once with both themes side by side, `--x: var(--if-light, <light>) var(--if-dark, <dark>)`. `node scripts/contrast.mjs` computes every listed pair of text and ground. Charts are ECharts options and SVG that read tokens with `A.css('--token')` when they draw. The gallery (`node scripts/gallery.mjs`, then `dist/gallery.html`) shows atoms, molecules and organisms as the code has them; a part exists when it has a specimen there.

## Parts

The whole vocabulary. When two places do the same job they use the same part.

| Molecule | Job | Anatomy |
| --- | --- | --- |
| `.head` | the top of a card, a page, a sheet | title; `.sub`, one line about it, always **below** the title; `.tools` in the title's row at the right (on a phone below) |
| `.fig` (`.sm`, `.hero`) | one figure | `.lab`, `.val`, `.sub`, always in this order |
| `.figs` | several figures in a row | `.fig.sm` in equal columns |
| `.kvs` > `.kv` (`.lg`, `.plain`, `.wrap`) | rows of a name and a value | `.key`?, `.k` with an optional `<small>`, `.v`; hairline above each row |
| `.legend`, `.key` (`.ln`, `.dash`) | which colour is which | a round key for areas and bars, a stroke for lines, everywhere |
| `.pager` | back, what is shown, on | round icon buttons with a `.chev` |
| `.steps` > `.step`, `.mark` | a list of chapters or steps | `.no`, `.tt`, `.meta` or `.mark` |
| `.group-l` | the small line above a group of rows | text |
| `.note` (`.warn`, `.err`) | a message that needs notice | text on a fill; an explanation that is always there is a `.sub`, not a note |

| Organism | Job | Rule |
| --- | --- | --- |
| `.card` (`.list`) | one section, one chapter, one menu | `--inset` on all sides, `--stack` between its parts; `.parts`: a card of several parts (the comparison) has `--part` between them, and the head stays with the first |
| `.tile` (`.hero`, `.inverse`, `.bad`) | one answer of the overview | `.fig` at the top, `.foot` (a small chart) at the bottom; tiles in a row have one height; same inset as a card, so its text stands on one edge with the sections below; "Als Nächstes" takes the opposite tone only when there is something to do; from 13 years on the month dots stand in two columns of years where there is room |
| `.frame` (`.tall`) | what scrolls on its own inside a card: table, ladder, action list | no outline: hairlines between rows; `.tall` cuts its content off below and fades there (`.more-b`), with no line at its end |
| `.inset` | content grouped inside a card or the drawer: an entry, a deposit's details, a table of contents | a quiet ground, no outline; never nested |
| `.page` | a full-page mode | `.page-head`, `.page-grid` with `.page-menu` and `.page-main`, `.page-foot` (`.stay` keeps back and next in view); from 1360 px it has the analysis's width and columns, the menu where the inputs stand and the content where the results stand; the head is the title and one line; a page that is stepped through fills the window, so back and next always stand at its bottom edge |
| `.sheet` (`.sm`) | a dialog | `.head`, content, `.sheet-foot` |
| `.nav-bar` > `.nav` | the way through the sections of the analysis | as wide as its words, at the left edge; stays in view under the toolbar on an opaque ground with a short fade; a jump, or Tab, stops below it (`--pin`); in a window lower than 500 px it scrolls away. *Überblick* stands still at its left, the sections scroll beside it (`.nav-more`) |
| `.to-top` | the way to the overview where neither the title nor the navigation is in view | round with an arrow in a low window; a pill with the word in a page mode from 721 to 1359 px, clear of back and next |

A table is `.tbl` in a `.frame`: rows of 36 px, amounts in the last column, a dash for zero (`.nil`), a group row (`tr.grp`) as a bold line with space above. Columns that belong together stand under a common heading (`.tbl.grouped`, `.g` starts a group), its name centred over a hairline. A field in a table is a quiet fill without an outline until it is pointed at, focused or filled in. The usual kind of an entry is plain text; a chip marks what differs. On a narrow screen (frame under 720 px) the month grid puts its results first: month, liquidity, status.

Whatever scrolls and is cut off fades at that edge: `.more` right, `.more-l` left, `.more-b` below. It is one fade, on frames, the navigation, the years, the drawer and a page's menu. On a frame the left fade starts beside what stands still there: in a table beside the pinned first column, in the ladder under the open details, which stay whole and as wide as the card.

The toolbar is the same in every mode, so nothing jumps between the analysis and the pages: the title, then the pages (`.modes`: *Analyse*, *Assistent*, *Rechenweg*, *Handbuch*, the current one under a raised thumb, a label never changes with the mode), at the right edge the settings (`.sets`: language, export, appearance). The analysis's own controls (`.ctl`) stand between them; on the other pages their room stays empty. From 1360 px it is one pinned row, from 721 px the analysis's controls are a second row, never a third; comparing two methods narrows the selects and moves nothing else. A select in the toolbar is a pill on a fill, 40 px high, with its name inside above the value; in the phone's menu the name stands before it. Everything in a row is centred on one line, and the gear is filled while the drawer is open. On a phone the first row is the same everywhere, with *Analyse* at its right on the other pages; the title and *Optimieren* across the full width are at the top, and the button's lamp is the status: green verified, orange a calculation is due, pulsing grey running, red failed, grey without data. The words of the status stay for screen readers, and a failure is explained on the page.

The `.dock` is a phone's two round buttons, inputs and menu, always at the bottom right; a page mode shows the menu alone. The menu opens above it over the dimmed page, *Überblick* first in every mode, the current page marked, then one control per row with its name before it; choosing a page closes it, a select or a switch leaves it open. A bar at the bottom (inputs changed, back and next) leaves room for the dock, and a page ends clear of it (`--dock-b`, `--dock-w`, `--end`).

The inputs drawer takes the focus up to 1100 px, and the page behind it is out of reach until it closes.

The title is a button that leads to the overview, from a page mode through that mode's own way out.

A link to the step-by-step view (`.rp-link`) is never natively disabled: it stays focusable and says why it is not available.

One of two or three options is a `.seg`, for the language as for the appearance.

Removing an entry is `.btn.ghost.danger`, and the word is *Entfernen* / *Remove*, never *Löschen*. A dialog reports its own errors in a `.note.err` under the field they concern, not in a toast. An import offers a file or a text and *Übernehmen*; an export offers *Kopieren* and, as its main button, *Als Datei speichern*; the title says which of the two it is. The progress dialog names its steps in plain words, without numbers, and has one clock, beside the bar.

Selected looks one way: a raised thumb in a row of pills (segments, years, navigation), a fill in a list. Nothing changes weight or size when it is selected.

Text has a reading measure (`--measure`; the handbook has its own for its larger text, 38 times its size from 1360 px, with the chapter's contents beside the text and in view while reading): a paragraph, and the line under a title, runs 62 to 85 characters, however wide its card is. No line of text ends on a single word where the browser can prevent it. Lists, tables, charts and figures use the full width.

A search field stands in the title's row, as `.tools` of its `.head`.

Three rules keep them together:

1. **Distance belongs to the organism.** Two values lay out the page: `--inset` inside an organism and `--stack` between its parts (a card that holds several parts sets them `--part` apart). A molecule or a view element has no outer margin.
2. **Tone is set once.** A tile in another colour redefines `--ink`, `--ink-2`, `--muted`, `--line`, `--link` and `--focus` for itself; the molecules on it follow. No part has a variant for a ground.
3. **A view's stylesheet draws only what exists nowhere else.** A label, a figure, a row, a header or a box in a view's stylesheet is a part in the wrong place.

## Wording

A reader understands every label without knowing the method.

- **T\* is a term of the handbook.** The app says *Gesichert bis Juni 2030* / *Secured until* for the last covered month, *Engpass ab Juli 2030* / *Shortfall from* for the first one that is not, and *Zinsen bis zum Engpass*.
- **One plain word for one thing:** *Mindestliquidität* / *minimum liquidity* (not Sockel, buffer), *Festgeld* / *deposit* (not Tranche; *Anlage* where existing holdings are meant too), *Schrittweite* / *step size* (not Stückelung), *Zeitpuffer* / *waiting time* (not Sicherheitsvorlauf), *Zinszahlung* / *interest payment* (not Zinskonvention), *Jährliche Steigerung* / *yearly increase*, on a field *Steigerung % p. a.* (not Indexierung), *Immer höchster Zins* / *Always the highest rate* (not naiv zinsmaximierend), *Optimierung* / *Optimiser* (not MILP), *Benchmark* in both languages (German: die Benchmark; not Maßstab, yardstick) for the plan with everything in call money that the others are measured against (*Vergleichsplan* is either of the two simple plans). The technical terms are explained in the handbook, and the glossary names them so that a search finds them.
- **Units are written out where a figure is read:** *44 Monate* on the overview. *Festgeld 6 M* stays, because it is a product's short name, repeated in tables and legends. A number and its unit never break apart (no-break space).
- **No middle dot between two pieces of text,** and no other sign in its place (a bullet, a bar, a slash). A name is one name (*Bank B Premium*), a term follows a comma (*Festgeld 6 M, Flex*), two facts are a sentence or two elements with space between them. The dot is the multiplication sign in formulas. `scripts/design-lint.mjs` checks it.

## Tokens

Names are an interface: stylesheets, charts and the gallery read them. Changing a value is a design decision; adding, renaming or removing a name is a change to the system and is recorded under Decisions.

| Group | Names | Role |
| --- | --- | --- |
| Ground | `--bg`, `--surface`, `--surface-2` | page, a tile or card on it, something lifted on a tile |
| Text | `--ink`, `--ink-2`, `--muted` | primary, secondary, tertiary; all three pass 4.5:1 on `--bg` and `--surface` |
| Toolbar | `--bar` | the translucent ground of the pinned toolbar: white in light, black in dark |
| Lines | `--line`, `--line-2`, `--card-line`, `--field-line` | hairline, stronger hairline, a tile's outline (transparent where the ground separates), a field's outline |
| Fills | `--fill`, `--fill-2`, `--fill-3`, `--thumb` | resting, hover and pressed ground of a neutral control; the raised thumb of a switch or segment |
| Brand | `--brand`, `--brand-ink`, `--brand-muted`, `--brand-text`, `--brand-soft` | the brand colour as a ground, text on it, secondary text on it, the brand as text on a surface, a tint |
| Main action | `--cta`, `--cta-hover`, `--cta-active`, `--cta-ink` | *Optimieren* and nothing else on a screen |
| Lamp | `--lamp-ok`, `--lamp-due`, `--lamp-err`, `--lamp-idle` | the status on *Optimieren* on a phone: a small light on `--cta-ink`, one value in both themes |
| Neutral action | `--accent`, `--accent-hover`, `--accent-ink` | the strongest neutral control (`.btn.primary`), a checked box |
| Headline tile | `--hero-bg`, `--hero-ink`, `--hero-muted`, `--hero-line`, `--hero-off` | "Liquidität gesichert bis": a brand tile in light, plain text on black in dark; `-line` is a quiet mark on it, `-off` the ring of a month that is not covered |
| Opposite tile | `--inverse`, `--inverse-ink`, `--inverse-muted`, `--inverse-line` | one tile per screen in the opposite tone ("Als Nächstes") |
| Card | `--card-bg`, `--card-sep` | the ground of a result section and the hairline above it: a white tile in light, no ground and a hairline in dark |
| State | `--good`, `--warn`, `--crit` with `-bg`; `--crit-ink`; `--attention`; `--override`; `--link`, `--focus`, `--ring` | status text and its ground; text on the critical colour; a calculation is due (the dot on *Optimieren*); an overridden input; link, focus outline, focus halo |
| Chart series | `--c-giro`, `--c-tg`, `--c-f1` … `--c-f4`, `--c-ex`, each with `-ink` | current account, call money, new deposits by term (four steps), existing holdings; `-ink` is the text colour on that fill |
| Chart marks | `--c-opt`, `--c-tg`, `--c-naive`; `--c-crit`, `--c-crit-band`; `--c-up`, `--c-down`, `--c-tot`; `--grid`, `--axis` | the three plans (optimised, everything in call money, naive), one colour each in every view; the shortfall and its band; the timeline's flows (`-up`, `-down`) in neutral greys, the waterfall's balance (`-tot`); grid and axis |
| Waterfall | `--c-in-1` … `-3`, `--c-out-1` … `-3`, `--c-move-1` … `-3` | income, expenses, money between the owner's accounts, each in three strengths; stronger is darker in light and brighter in dark |
| Chips | `--chip-<kind>`, `--chip-<kind>-ink` | the kinds of action in a list |
| Shape | `--r-sm`, `--r`, `--r-lg`, `--r-xl`, `--r-pill` | field, popover and small card, card, tile, control |
| Space | `--inset`, `--stack`, `--part`; `--sp-1` … `--sp-10` | the two distances of the page (see Parts) and the distance between the parts of a card that holds several; the 4 px grid they and everything inside a part are taken from |
| Layout (`organisms.css`, `shell.css`) | `--measure`; `--dock-b`, `--dock-w`, `--end`; `--pin-top`, `--nav-h`, `--pin` | the width of running text; the dock's distance from the edge, the width a bar leaves for it, and how far up the bottom of a phone is taken; where the pinned navigation starts, its height, and where what is pinned below it starts |
| Type | `--fs-xs`, `-sm`, `-md`, `-read`, `-lg`, `--fs-title`, `-xl`, `-2xl`, `--fs-hero`; `--font`, `--mono` | label, small, body, long text and lists tapped on a phone, the app's name and small figures, the title of a card or a dialog, figure, large figure, headline figure |
| Controls | `--h-ctl-sm`, `--h-ctl`, `--h-ctl-lg` | control heights; `-lg` is the touch size |
| Motion | `--t-fast`, `--t-pop` | a ground or colour that answers the pointer; what opens over the page, by opacity only. Nothing moves, and Reduce Motion turns both off |
| Depth | `--shadow-pop`, `--shadow-thumb`, `--o-disabled` | a popover, a raised thumb; tiles carry no shadow; the opacity of a disabled control |

## Themes

- **Dark** is the black of A. Content stands on `--bg`; `--surface` appears only where something has to lift (a popover, the opposite tile, a field). Separation comes from space and hairlines. The brand and the main action are blue, a step brighter than in light.
- **Light** is the tile board of B. `--bg` is a light neutral, tiles are white without an outline, the headline tile is brand blue with white text, the opposite tile is near-black. The brand and the main action are blue.
- Both themes share every shape, size and position: switching the theme changes colour and nothing else.
- Before a result every overview tile is quiet (`.kpis.skeleton`: card ground, no brand or opposite tone, no dots). The brand headline tile and the opposite tile appear with a result.
- A result older than the inputs loses its colour and keeps its text: one filter (`--f-stale`) on everything that belongs to it, the strong tiles as quiet ones, and nothing moves. The example's note stays with its result.
- Increase Contrast (`prefers-contrast: more`) strengthens lines and secondary text through tokens, in both themes.

## Typography

The system font stack (`--font`), as the live app has it. Figures are proportional-width tabular numerals of the same font (`font-variant-numeric: tabular-nums`); `--mono` is for code and raw data only. Weight carries hierarchy before size does: 400 body, 500 labels, 600 titles and figures, 700 the headline figure. Large figures on a tile and in the comparison stand still and take proportional numerals, so that a 1 leaves no hole; figures that change under the pointer or from step to step, and all tables and rows, stay tabular. Large figures tighten their letter-spacing; text at body size keeps it at zero. Numbers are formatted the German way in both languages (`A.eur`, `A.pct`).

**One precision everywhere:** money in whole euros, percentages and percentage points with two decimals, seconds with one, counts with none; axes round (*50 Tsd.*). Cents stand only where the sentence is about an amount that can be smaller than a euro, and in the exports. A total is computed from the exact amounts and rounded once. A field shows what is stored: an amount whole or with exactly two decimals, a rate with at least two. The rule is written at the head of `src/app/ui/format.js`, and the check reads every page for numbers that break it.

## Shape and controls

- Controls are pills (`--r-pill`): buttons, the segmented control, tabs, chips. Icon buttons are circles.
- Tiles take `--r-xl`, cards inside a view `--r-lg`, popovers and dialogs `--r-lg`, fields `--r-sm`.
- One main action per screen carries `--cta`. Every other button is neutral (`--fill` or `--accent`), and so are the progress bar and the spinner.
- A button on the opposite tile is `.btn.on-inverse`. A field that stands alone (the handbook search) is a pill. `details > summary` is `.disclosure`, with a chevron that turns.
- `--h-ctl` is 32 px, the density of the live app; `.btn.lg` is the 44 px pill of mockup B for places with room. A card sets `--ground`, which sticky cells and labels inside it read to stay opaque.
- A quiet button (`.btn.ghost`) takes the ink under the pointer; the red one keeps its colour on `--crit-bg`.
- The start without data is a card of 640 px with the month dots as the app's sign. When data is loaded the card has its own neutral *Optimieren*, except on a phone.
- Touch targets are at least 44 px on coarse pointers (`--h-ctl-lg`).
- Hover is for a pointer that hovers: every `:hover` rule stands under `@media (hover: hover)`, never in one rule with another state, because a phone keeps the hover after a tap. The lint checks it. Pressed (`:active`) answers a finger.
- The grey mark of a selected or pointed-at row stands clear of the hairlines above and below it.
- The note that the inputs changed has two buttons: undo is quiet, *Optimieren* the strong one. A toast may carry one action. What replaces many edits at once is not asked about beforehand and can be taken back from its toast.
- A switch moves nothing below it: text whose length changes has a line of its own.
- Figures side by side share their rows (subgrid), so a label of two lines moves its neighbour's value too.
- `--page-in` is the side inset of the page modes; the entries of the wizard stand in one column while one of them is open.
- The action list has the same columns for both methods: kind, from, to, rate, dates or locked total, and the amount last. Its dates stand a line each; a chosen deposit whose money is missing on its order date carries the warning tag.

## Charts

- A legend stands below its chart. One legend for two charts stands below both, or, where they are stacked, below the first. It keeps all its entries in every mode and pales what the present one does not draw. The timeline's readout is its legend.
- A chart isolates its stacking context, so no tooltip covers what is pinned. With a finger a tooltip opens on a tap and goes on scrolling or a tap elsewhere, and a drag scrolls the page. A chart whose amounts stand beside its bars (the waterfall) has no tooltip there.
- A chart shows where the money is, by kind, over time. The series order and meaning are fixed: current account, call money, new deposits by term, existing holdings.
- The palette is one family: liquid money (current account, call money) in jade, new deposits as a cobalt ramp from light (short term) to dark (long term), existing holdings in stone, the shortfall in the critical colour and nowhere else. The timeline's flows (money back, money placed) are neutral. In the waterfall green is income, red is expenses, blue is money going into and out of deposits, which is neither; deposit interest is income and has its own row. The strength of a colour follows the amount in steps of ten on one scale for all years and one for all months of the plan, and the legend names the amounts. The red is a relative of the shortfall's and not the same. Neighbouring series differ in lightness as well as hue, so the stack reads in greyscale and for colour-vision deficiencies. Both themes use the same hues, adjusted in lightness for their ground.
- A difference between plans is drawn from zero, the benchmark, on one linear axis; the value stands to the right of its bar, so small and large differences read in one column. Beside a figure it is a neutral pill.
- Waterfall bars are 20 px high with one corner of 5 px at both ends and at least 3 px long; the amount always stands to the right; a hairline carries the total from row to row; the axis ends at the first round value past the data. Any green and any red of the waterfall stay at least ΔE 8 apart for red-green colour blindness.
- The ladder gives each deposit a row of its own up to 40 deposits, in order of their start, and so does the timeline; more share rows. Every bar has its text, inside it or, when it is too short, beside it. The shortfall's name stands in a row of its own above the axis, so the axis keeps its years. The details of a deposit open under its row, in the year and in the whole ladder.
- A headline amount equals the sum the list below it shows, and its sentence names what it counts: with deposits on a date only the deposits, never also the transfer that brings their money.
- The overview's two small charts have one bar per calendar year; the locked share stands in a column that means all the money. Their bars have slightly rounded tops.
- Bars have round ends, grid lines are hairlines (`--grid`), axis labels are `--muted` at `--fs-xs`.
- The timeline is the main chart: three bands on one month axis (balances, the ladder with one rung per deposit, money back and money placed), one cursor through all three, and a readout of the month under the cursor. It stands directly on the ground of its theme.
  - Balances are one step per month at the height of the month-end balance, so an area ends where its rung ends. The balance at the start is stated in the readout, not drawn. Areas are separated by a hairline of the ground, only above layers thick enough to be seen.
  - The flows band uses a square-root scale and its label says so; the readout carries the exact amounts.
  - A rung is at least 12 px long and starts at its true start.
  - The cursor has two states: under the pointer (a line and a dot), and held by a click, a tap or a key (heads at both ends of the line and a pill in the readout; a second click, Escape or the pill releases it). It is open between the bands, where their labels stand. The shortfall's line is open at the same places.
  - Below a section width of 860 px the top of the readout (month, total, available against bound, covered or not) stays in view below the navigation while a finger drags.

## Decisions

| Date | Decision |
| --- | --- |
| 2026-12-19 | Direction as above, from the owner's notes on mockups A, B and C. |
| 2026-12-19 | Token names added for brand, main action, headline tile, opposite tile, shape, space, type, control heights and depth. |
| 2026-12-19 | Tiles and cards lose their outline in both themes (`--card-line` is transparent); the ground separates them. |
| 2026-12-19 | Each colour token is written once with both themes side by side; the theme blocks set two switches. |
| 2026-12-19 | Chart palette: jade for liquid money, a cobalt ramp for new deposits, stone for existing holdings; validated for lightness steps and colour-vision deficiencies (worst touching pair ΔE 16 in light, 15.5 in dark). Known limits: the palest deposit step is 1.27:1 against white and the darkest 2.2:1 against black, so both rely on their neighbours and the legend. |
| 2026-12-19 | After the independent look: quiet tiles before a result; one colour per plan in every view; neutral waterfall flows; neutral progress bar; `.disclosure`, `.btn.on-inverse`, `.btn.lg` as shared components. |
| 2026-12-19 | The timeline draws its three bands as one SVG on one scale; its readout is the legend; its layout follows the width of its section, not of the window. |
| 2026-12-21 | Molecules and organisms are the layer views are built from (`molecules.css`, `organisms.css`); `cards.css` went into them. The polish pass used the playbooks of the `impeccable` skill (critique, layout, extract, polish). |
| 2026-12-22 | From the owner's answers: the section navigation stays in view; the details of a comparison open by themselves, those of a single result stay folded; the phone toolbar has a menu; the example's note stands below the tiles on a phone; *Entfernen* instead of *Löschen*; T\* only in the handbook; months written out on the overview; no middle dot as a separator (see Wording). |
| 2026-12-22 | Second round of answers: the name is Liquiplan everywhere; technical terms give way to plain ones (see Wording); blue is the brand in both themes, green means verified; inputs and menu stand in the dock on a phone; *Optimieren* takes the full width there with a lamp for the status; language and appearance are the same switch. |
| 2026-12-22 | The owner's page: key figures, timeline, ladder, cash flow, actions, one comparison of strategies and rate scenarios, monthly grid, in this order. *Verlauf* is gone: the timeline replaces it. The methodology is a chapter of the handbook, the self-test a consistency check in the inputs drawer. The overview is one click or tap away from everywhere. |
| 2026-12-22 | The comparison is told against a benchmark, the plan with everything in call money: how many months further a plan reaches, per strategy and per rate scenario. *Always the highest rate* starts switched off in both charts, so that differences of a month or two stay readable; the legend brings it in. |
| 2026-12-22 | The waterfall is in colour ("green is income, red is expenses"), a stronger shade for a larger amount; the timeline's flows stay neutral. |
| 2026-12-22 | Nothing jumps between the pages ("Navbar looks shifty … needs to be consistent"): one toolbar with the pages after the title and the settings at the right, in the same place and width in every mode; the current page is marked instead of its button being renamed. |
| 2026-12-22 | A page that is stepped through holds still ("the eyes have to catch up with the changes"): the drawing that stays comes first, everything whose length changes has the room of its longest content over all steps (measured in a hidden copy, never a fixed number), a chart keeps its plot, its value axis and the reader's zoom, a legend keeps all its entries and pales the absent ones (where the horizon's card is narrow its legend leaves out the frame of the current month, the same in every step), and the page never scrolls by itself. |
| 2026-12-22 | Sweep with the `impeccable` skill, asked for by the owner ("looks kinda goof … fix what comes up without asking me"): one row per deposit, monthly steps in the timeline, one bar shape in the waterfall, tiles in balance with one small chart per figure, a calm month grid, plain step names. The example's note stands below the tiles at every width, and *Als Nächstes* fills its room with the next dates. Wizard, step-by-step view and handbook stand on the analysis's grid; horizon and question stand side by side so that the chart is in view; the wizard's questions carry no numbers, and what a menu counts is named where there is room. Titles of cards and dialogs are one step larger (20 px); body sizes are unchanged. |
| 2026-12-22 | Released as version 2.0 together with the calculation of 1.8 and 1.9, on the owner's word ("I approve what I already saw"). The open points below did not hold it up. |
| 2026-12-27 | From the owner's use on an iPhone 14 Pro (2.1): one precision for all numbers, legends below their charts, no hover on touch, tooltips under what is pinned, switches that move nothing, *Rückgängig* beside *Optimieren*, and the way from the wizard's demo scenario to the analysis. |

## Open

For the owner to decide:

- **Navigation and the toolbar.** The mockups show three views (Überblick, Leiter, Cashflow) and two controls (Eingaben, Optimieren); the app has the overview and six sections in one row of pill tabs, and a full toolbar. Controls stay at 32 px because the German toolbar has about 5 px to spare in its one row at 1360 px; mockup B's 44 px pills need 150 to 200 px more, so fewer controls in the row. On a phone the controls are in the dock's menu; whether the wide toolbar gives controls away too is open. While two methods are compared at 1360 to 1440 px the four closed selects cut their names; fewer controls in the row would end that.
- **The timeline's readout without a selected month:** the start of the plan (as built), the last covered month, or the first month of the shortfall.
- **Overview tiles:** on a phone "Als Nächstes" comes second, after the headline tile (mockup B has it last); the interest bars are per calendar year, so the first and last are partial; the cost of a limit on new deposits is behind the disclosure.

Not done yet:

- The ladder spreadsheet (`src/app/ladder-xlsx.js`) still uses the old chart palette.
- A real phone and a real screen reader have not been tried.
