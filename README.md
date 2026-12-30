# sspart-website

Company site for SSPART Enterprise Private Limited (sspart-enterprise.com), served by GitHub Pages. Plain HTML and CSS, no build. Enquiries are stored in Supabase.

## Run locally

```bash
python -m http.server 8080   # then open http://localhost:8080
```

## Tests

Browser tests live in `tests/` (Playwright, five screen sizes, Chromium and WebKit, plus speed and slow-network budgets).
See `tests/README.md`; in short: `cd tests && npm install && npm run setup && npm test`.

## Files

- `index.html` — the home page: the SSPART story (each product chapter links to its page), clients, our story, questions, contact
- `services.html` — every service line, how an engagement runs, engineering standards and the ROI calculator
- `css/styles.css` — all styles; colours are the tokens at the top
- `privacy.html`, `terms.html`, `cookies.html` — legal pages
- `atlas.html` — the Atlas detail page behind "Know more": market comparison, free and open source. `js/atlas.js` drives its interactive sections and `js/atlas-film.js` its opening film
- `charts.html` — SSPART Charts, the free chart library. `js/charts-demo.js` runs the live chart on it, `js/vendor/sspart-charts.js` is the engine
- `playground.html` — the full chart with a switch for each feature; source in `playground/`
- `contact.html` — enquiry form; visitors need no account
- `admin.html`, `js/admin.js`, `css/desk.css` — private enquiry desk (sign-in, mobile search, status, comments)
- `js/config.js` — Supabase URL and publishable key; `js/vendor/supabase.js` is supabase-js 2.118.0

## SSPART Charts page

`js/vendor/sspart-charts.js` is the engine, indicators and drawings of `@sspart/charts` in one file; its first line names the
version. To refresh it, in an empty folder:

```bash
npm install @sspart/charts esbuild
echo "export { createChart, studies, drawings } from '@sspart/charts'" > entry.js
npx esbuild entry.js --bundle --format=esm --minify --target=es2022 --external:'./more-*' --outfile=sspart-charts.js
```

Put the version and licence line back at the top. Raise `?v=` on its import in `js/charts-demo.js`. Then check the numbers on the page (indicators, tools, sizes) against the
new release.

The desktop screenshots are the playground at 1440 × 900 with its header and options hidden, saved at 1440, 960 and 720 px wide. They
show made-up companies and prices: never real ones. Pass `locale` and `timeZone` to every chart: without them the library writes
numbers and times for India (1,32,918, 1.41L).

## Charts playground

`playground.html` is the full React chart with a switch for each feature. Its source is in `playground/`, and the built files are
committed in `js/vendor/playground/`, so the site itself needs no build. After a change there, or for a new library version (set it in
`playground/package.json`):

```bash
cd playground && npm install && npm run check && npm run build
```

Then raise `?v=` on `main.js` in `playground.html`. The build empties `js/vendor/playground/` first, so keep nothing else in it.
Visitors' work is kept until they reload, never stored: the site promises to store only the cookie choice.

## Enquiry desk setup

1. Create a Supabase project and run `supabase/schema.sql` in its SQL editor. The steps at the top of that file cover turning off sign-ups, adding the owner and making them an admin.
2. Put the project URL and publishable (anon) key in `js/config.js`. Never use the service-role key here.
3. On a free Supabase plan, add repository variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` so `.github/workflows/supabase-keepalive.yml` can stop the project pausing.

`cd tests && npm run test:schema` proves the access rules on a throwaway Postgres, with no Supabase project needed.

## Placeholders

Anything waiting on real content carries `data-placeholder="..."` and shows a dashed outline with a tag.
The product windows show real screenshots from `resources/screens/`. Experts Jar is no longer in the catalog; it appears only
as company history (2021, our first product).
Neel screens were captured from its console running locally with the seeded demo data (`admin@neel.test`).

## Sample data (replace before going live)

Invented numbers, case-study details and testimonials carry `data-sample` (no visual marker). Search for
`data-sample` and confirm or replace each one, and get each client's sign-off on any quote or logo shown.

## Illustrations

`resources/people/` holds the characters, generated once with DiceBear 9.2.2 and committed as plain SVGs (no runtime dependency):

- People: "Notionists" by Zoish, CC0 1.0.
- Robots (`agent-*.svg`): "Bottts" by Pablo Stanley, free for personal and commercial use.

## Fonts

`resources/fonts/` holds Overpass (variable, Latin) and Caveat (Latin subset), both woff2, served from this site instead of Google Fonts
so text shows without extra third-party round trips. All three are under the SIL Open Font License 1.1.
