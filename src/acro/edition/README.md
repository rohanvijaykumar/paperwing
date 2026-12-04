# Edition: the look of Home and About

Each release can bring its own look for Home and the About box. Everything that
belongs to the look lives in this folder, so a new edition is a matter of
replacing these files. Nothing else in the app has to change.

**Current edition: 2.0, "Liftoff".** Home has a vivid sweep of red, magenta and violet across the top (from
near-white in light, from near-black in dark). About shows the artwork
_Folded airplane taking off_ (a paper airplane on a launch pad, ink engraving
in sunset colours) on the left, with the details on frosted glass to its right:
the same picture blurred, faintly, behind the whole box over a near-white
(light) or near-black (dark) colour. The same picture is the art of the installers (the
Windows installer and uninstaller, the Mac install window).

## Files

| File          | What it is                                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `about.webp`  | About picture (one for both themes)                                                                                                                        |
| `edition.css` | The colours: Home's page, sheen and light-theme cards, plus About's glass, text, version pill and link chips (`--home-*`, `--about-*`), for light and dark |
| `index.ts`    | Imports the picture for the About box and names it for the credit (`ABOUT_ART_TITLE`)                                                                      |

## Making the next edition

1. **Picture:** portrait WebP, about 760 × 1045 px (3:4 or a little taller),
   quality about 85, at most about 150 KB (2.0's is 58 KB). The dialog shows
   it 344 px wide at its full height, cropped to fill (centred, a little above
   the middle), and as a banner across the top in narrow windows. Keep the
   subject in the middle, and use no text and no logos. One picture serves both
   themes, so it should read on white and on near-black. Give its title in
   `index.ts` (`ABOUT_ART_TITLE`); About credits it.
2. **`--about-bg`:** the box's colour, under the blurred picture (2.0: `#ffffff`
   and `#0a080c`).
3. **Glass and text:** `--about-glow-opacity` is how much of the blurred
   picture shows over `--about-bg` (2.0: 10%; with Reduce transparency on, none).
   Every text (`--about-title`, `--about-text*`, `--about-pill-*`,
   `--about-link`, `--about-chip-*`) must reach 4.5:1 against what is behind it.
4. **Home:** `--home-bg` and `--home-sheen` (page and sheen), plus the light
   theme's cards (`--home-card-*`). In dark, keep the card tokens pointing at the
   app's own card colours (`var(--surface)`, `var(--card-shadow)`,
   `var(--border-strong)`), so the cards stay as they are everywhere else.
5. **Check:** run `node desktop/bench/check-edition.mjs` (after
   `npm run build:web`). It opens Home and About in light and dark and checks
   that the picture loads on the left, that the box is frosted glass, that the
   dark cards are the app's own, and that the text contrast is at least 4.5:1,
   measured on the rendered pixels. It saves screenshots for review.
