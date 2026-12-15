# KernelIQ UI wireframe

A clickable wireframe for discussion with design and engineering. It is not a product demo and not a commitment. What ships, and when, may differ.

The source of truth is `docs/requirements.md`.

A second version in a studio style is in [studio-style/](studio-style/index.html).

## Run it

Open `index.html` in a browser. There is no build step, no package manager and no framework.

Fonts load from Google Fonts when you are online. Offline, the page falls back to system fonts. Nothing else touches the network.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure only |
| `css/tokens.css` | All colours, fonts, spacing and shape as CSS variables. Restyle here. |
| `css/app.css` | Layout and styling, using the tokens |
| `js/app.js` | Rendering and click behaviour |
| `js/sample-data.js` | All sample rows. Every row is Illustrative. |

## What is in it

One KernelIQ page inside a grey placeholder for the Hybrid Manager shell. Four screens in a tab row:

1. Getting started: the setup check, from `kerneliq_check_settings`.
2. Needs attention: ranked recommendations, Approve and Dismiss, evidence one click deeper, and a Dismissed section with Restore.
3. What KernelIQ did: the timeline, one click Undo, and a filter.
4. Autonomy: one row per area with four positions, five indicators, Fleet and Agents greyed out and labelled Planned.

The bar above the page is for the wireframe only:

* Edition: PG 18 shows advisory items and greys out plan pinning. PG 19 adds pin items.
* Role: Read only disables Approve and Undo, with the reason shown.
* Reset sample data.

You can open a screen directly, for example `index.html?edition=18&role=readonly#autonomy`.

## Rules the wireframe follows

* The UI shows and requests. It never decides. Ranking and gain figures come from the sample data.
* Every screen answers what, why and can I undo it.
* Status words are only Proposal, To confirm, Open item and Planned. The extra label Illustrative marks made up data.
* Small secondary text uses `--text-secondary` (#46697A), a darker step of Slate, because Slate (#567F8D) alone is below 4.5 to 1 contrast on white at small sizes.

## Column names

Small grey captions under values are the real column names, so engineering can map them. Examples: `create_index_statement`, `estimated_pct_cost_reduction`, `pin_status`, `tuner_may_override`, `failing_level`.
