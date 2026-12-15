# KernelIQ UI wireframe, studio style

A second version of the wireframe. It follows a guided, visual studio layout, in EDB colours and type. It is for discussion with design and engineering. It is not a product demo and not a commitment. What ships, and when, may differ.

The source of truth is `../docs/requirements.md`, including Appendix A. The flat first version in the parent folder is unchanged.

## Run it

Open `studio-style/index.html` in a browser. There is no build step, no package manager and no framework.

Fonts load from Google Fonts when you are online. Offline, the page falls back to system fonts.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure only |
| `css/tokens.css` | All colours, fonts, radii, spacing and shadows as CSS variables. Restyle here. |
| `css/app.css` | Layout and styling, using the tokens |
| `js/app.js` | Rendering and click behaviour |
| `assets/edb-logo.svg` | EDB logo, used as supplied |
| `js/sample-data.js` | Sample rows. A copy of the first version's file, so this folder works on its own. Keep the two in step. |

The few picture only numbers (plan trees, mean time series, Try it figures) sit at the top of `js/app.js`. They are Illustrative.

## What is in it

1. Entry page: cards for Indexes, Plans and Configuration, each with a count, a Review button and a More info button. A smaller row holds Getting started, What KernelIQ did and Autonomy.
2. Dashboard: a left panel with four tabs and a compact list, and a right canvas for the selected item.
3. Recommendation canvas: what, why, expected gain and undo, then a picture of the change. Indexes show a before and after cost bar. Plans show two tree diagrams and a mean time timeline with the plan switch marked. Approve and Dismiss sit under the canvas.
4. Dismissed: a collapsible section at the bottom of the left panel, with a count, Restore and the Relevant again highlight. No permanent delete.
5. What KernelIQ did: a list with a filter, and Undo on the canvas.
6. Autonomy: four positions in a row. Supervised and Within policy are greyed out and labelled Planned.
7. Getting started: the checks on the left, the fix and reason on the canvas.
8. Narrow screens: the left panel collapses above the canvas.

The Try it panel on plan items toggles "Pin the earlier plan" and shows an illustrative before and after. It never applies a change. Only Approve does.

The bar above the page is for the wireframe only: Edition (PG 18 or PG 19) and Role (DBA or Read only). You can open a view directly, for example `index.html?edition=18&role=readonly#autonomy/plans`.

## Look

Follows the EDB Postgres Distributed Studio site: white cards with an icon, title and small meta chips, two outline buttons, a teal accent, Source Sans 3 and Space Grotesk, and a mint, lilac and light blue background. Shadows, rounded cards and the gradient are allowed in this folder only.

Two small contrast changes from the site: meta text is #6B6B6B and teal text and fills use #087878, so both stay readable.

The logo is `assets/edb-logo.svg`, used as supplied.

## Checked

* 1280px and 390px wide, no horizontal scroll.
* Keyboard: left tabs use arrow keys, all controls show a visible focus ring.
* No console errors.
* Screenshots of every view at both widths are in `shots/`.
