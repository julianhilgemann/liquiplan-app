---
name: ui-change
description: The loop for any change to how Liquiplan looks. Use before editing a file in src/styles/, markup in src/markup/, a view's rendering or chart options in src/app/views/, a token, or a gallery specimen.
---

# UI change

A change to the look of Liquiplan goes through the design system, lowest layer first, and is finished when it has been looked at in screenshots. `design/DESIGN.md` is the reference for the layers, the token roles and the settled decisions; read its Direction, Layers and Tokens sections before step 1, and the section for the part you change.

## Steps

1. **Place the change on a layer.** Decide which layer carries it: a token value, a component class, a view's layout, a chart option. A request that sounds like a view change ("make this button rounder") is usually a component or token change. Done when you can name the file and the class or token that changes, and every other place that reads it (`grep` the class or token across `src/`).

2. **Tokens.** A value the system has no token for gets a token in `src/styles/tokens.css`, named by role and written once with both themes side by side (`--x: var(--if-light, <light>) var(--if-dark, <dark>)`); text on a ground gets its pair in the list at the top of `scripts/contrast.mjs`. Use an existing token whenever its role fits. Done when the stylesheet or chart you are about to edit needs no colour, radius, type size or spacing written as a number.

3. **Component, in the gallery.** Edit the class in its stylesheet and add or extend its specimen in `design/gallery/` with every state it has. Run `node scripts/gallery.mjs` and `node scripts/shots.mjs --views=gallery`. Done when the specimen shows the component as intended in light and dark and every other specimen on the page still looks right.

4. **View.** Apply it in the markup or the view's script. Short UI strings are keys in `src/app/i18n/de.js` and `en.js`, added to both in the same edit. Results render from `A.view`; a control bound to results follows `A.view`, `A.stale` and `A.busy`.

5. **Look.** Run `node scripts/shots.mjs --views=<the views you touched> --langs=de,en` (three widths, both themes) and open the pictures with the Read tool: all of the 1440 and 360 ones, the 768 ones in at least one theme. Compare with the reference mockup named in your task where there is one. Done when every picture has been opened and each of these holds:
   - nothing is cut off, overlaps or overflows sideways (the tool's table shows `scrollWidth` against the viewport);
   - light and dark differ in colour only: same positions, same sizes;
   - text is readable on its ground in both themes (4.5:1; 3:1 for figures of 24 px and more; `scripts/contrast.mjs` computes the listed pairs);
   - German and English both fit; the longer string decides the width;
   - the one main action of the screen is the only thing in the main-action colour.

6. **Check.** `node scripts/design-lint.mjs` and `node scripts/contrast.mjs` exit 0, and `node scripts/check.mjs --quick` passes; run it once, at the end of the piece. When your change makes one of the check's assertions about the interface obsolete (a width at which the toolbar is one row, a label), change that assertion to state the new behaviour and say so in your report; every other failure is yours to fix. Plans stay identical: nothing under `src/core/` or `src/solver/` changes.

7. **Report.** What changed on which layer; tokens added or renamed; the views looked at, with the paths of the pictures that show the result best; what the check said; what `design/DESIGN.md`, the handbook and the README need to say (the orchestrator writes those); what you would change next and what you were unsure about.

## Rules that hold throughout

- Both themes and both languages in the same edit.
- Shapes, sizes and positions are the same in both themes.
- Controls are pills, tiles take `--r-xl`, one main action per screen.
- Figures are tabular numerals in the system font; `--mono` is for code.
- Charts read tokens with `A.css('--token')` at draw time.
- The build rejects `</script` and `<!--` in `.js` files and `</style` in `.css` files; write such text as two joined strings.
