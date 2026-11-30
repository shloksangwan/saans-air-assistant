# Saans

**Live air quality, a four-day forecast and a personal daily plan for families living with winter smog. Every suggestion says what it saves.**

_Saans_ (साँस) is Hindi for "breath". Open the page and the sky behind it is today's air: clear and bright when the air is clean, then hazier, browner and darker as pollution rises, until the far buildings of the skyline disappear the way they do from a Delhi balcony in November.

- **Live demo:** https://saans-air-assistant-rouge.vercel.app
- **Demo video:** https://youtu.be/cemIzMWYz2s

---

## Chosen vertical

**Prompt Wars, Challenge 06: Urban Air Quality Assistant.**

> Create a GenAI-powered assistant that helps families and communities navigate severe winter smog and urban air pollution. The application should suggest low-emission daily routines, indoor air quality hacks, and sustainable alternatives tailored to their location and lifestyle, while clearly explaining the direct impact of their choices.

How Saans answers each part of the brief:

| The brief asks for                   | What Saans does                                                                                                                                                                                                                                     |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A GenAI-powered assistant            | A server-side Gemini proxy writes a personal briefing, ranks the day's actions for this household and answers free-text questions. It is grounded in numbers the app computes, so it cannot invent them. A rule engine gives the same plan offline. |
| Families and communities             | A household profile (adults, children, elders, health conditions, commute, home, cooking, heating, purifier). A ready-to-send advisory for a housing society, school or family group.                                                               |
| Severe winter smog                   | Detects stagnant air (shallow boundary layer and no wind) that traps smoke overnight. Covers angithi and carbon-monoxide safety, dawn walks for elders, and India's NAQI scale beside the US AQI.                                                   |
| Low-emission daily routines          | A timed plan for the day: when to exercise, travel, ventilate and close up, built from the hourly forecast.                                                                                                                                         |
| Indoor air-quality hacks             | Bedroom clean room, a fan-and-filter purifier, sealing gaps, road-facing windows, cooking smoke, coils and incense, wet mopping, and the houseplant myth.                                                                                           |
| Sustainable alternatives             | Metro or bus instead of private vehicles, carpooling, switching off at signals, no open burning, electric heating, work-from-home on severe days, and reporting burning.                                                                            |
| Tailored to location and lifestyle   | Any city worldwide by search, geolocation or map click. Every rule reads the household profile, so changing it changes the plan instantly.                                                                                                          |
| Clearly explaining the direct impact | Each action shows its impact (for example "63% less PM2.5 while you sleep" or "77 kg CO₂ saved a year") and a "How this is worked out" note with the arithmetic. The plan totals the PM2.5 kept out of the household's lungs and the CO₂ saved.     |

## What you can do with it

1. **Read the air.** Search any city, use your location, or click the map. The headline AQI uses official 24-hour averaging on India's NAQI or the US EPA scale, with the dominant pollutant, its multiple of the WHO guideline and a cigarette equivalent.
2. **Get a plan for your household.** _Start with these_ gives the three steps that matter most. _Your day_ is a timeline built from the forecast. _Cleaner air indoors_ and _Lower-emission choices_ follow, each with a quantified impact.
3. **Plan around the forecast.** An hourly chart covers two days back and four ahead, with the cleanest and worst windows marked. A slider steps through it hour by hour, by keyboard or touch, and a table gives each day's range.
4. **Understand the numbers.** You get every pollutant with sources and WHO multiples, health guidance for everyone and for sensitive groups, and the AQI bands explained.
5. **Breathe the difference.** Put your city beside another, live. Each side gets its own sky, and you see what a child breathes in a day and in a single breath. "Take a breath in both" draws the particles in.
6. **Ask Saans.** Ask anything about your day, home or health; answers come from today's data.
7. **Tell your neighbours.** Copy or share a plain-text advisory for your community.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    A[Place search / geolocation / map] --> B[Open-Meteo client<br/>validate + cache]
    B --> C[AQI engine<br/>US EPA + India NAQI]
    C --> D[Insights<br/>windows, trend, stagnant air]
    D --> E[Rule engine<br/>24 rules → plan + impact]
    P[Household profile<br/>localStorage] --> E
    E --> UI[Interface + atmosphere]
    D --> UI
    E -->|facts only| F[Assistant client]
  end
  subgraph Server
    F -->|POST /api/assistant| G[Validate → rate limit → cache]
    G --> H[Gemini<br/>JSON schema output]
    H --> I[Validate output<br/>known ids only]
  end
  I --> UI
  F -. no key or error .-> L[Local answers from the rule engine] --> UI
```

1. **Data.** The browser calls Open-Meteo's air-quality API for hourly PM2.5, PM10, NO₂, SO₂, CO and O₃ (two days back, four ahead) and its weather API for temperature, wind and boundary-layer height. Both are free, global and need no key. Responses are validated field by field: negative or non-numeric values become gaps, never zeros. They are cached for 10 minutes, and concurrent requests share one fetch.
2. **AQI engine** (`src/domain/aqi`). Each pollutant is converted to the scale's units (µg/m³ to ppb/ppm at 25 °C for the US scale), averaged over its official window and run through the breakpoint formula `I = (Ihi − Ilo)/(Chi − Clo) × (C − Clo) + Ilo`. The AQI is the highest sub-index. Both tables are plain data.
3. **Insights** (`src/domain/insights.ts`, `forecast.ts`). An hourly index, computed from each hour's own concentrations, shows the daily cycle that 24-hour averages hide. An O(n) sliding window finds the cleanest and worst two-hour blocks in the next 24 waking hours. The trend compares the next 24 hours with the last 24. Stagnant air means a boundary layer under 300 m with wind under 6 km/h: the inversion that traps winter smog.
4. **Rule engine** (`src/domain/recommendations`). 24 small, pure rules each return an action or nothing: 9 for the day's routine, 8 for indoor air, 7 for lower-emission choices. Each action carries a title, reasons, an audience, a time, a priority and a quantified impact from the exposure and emissions models. The engine keeps the top actions per section and orders the routine by time.
5. **GenAI layer** (`server/assistant`). The browser sends structured facts (AQI, windows, household profile, action ids and impact headlines), never a prompt. The server builds the prompt, asks Gemini for JSON against a response schema, and validates the reply. Only known action ids survive, text is length-limited, and markdown is stripped. The model ranks the actions, writes the briefing, adds up to three tips and answers questions. It is told to use only numbers present in the facts. If the main model is overloaded (429 or 5xx) or slow, the server retries once with a lighter one (`gemini-flash-lite-latest`). Without a key, or if both attempts fail, the browser uses the rule engine's own headline, summary, ranking and keyword-matched answers, so the app is fully usable offline from the model.
6. **Atmosphere** (`src/domain/atmosphere.ts`, `src/ui/atmosphere`). One severity value from 0 to 1 sets the palette for the band. It also sets haze opacity, particle density and speed, skyline visibility (far buildings fade first), the sun's glow and the AQI numeral's weight and width. These are written to CSS custom properties registered with `@property`, so the browser eases the whole page into the new light. Particles run on a canvas from one `Float32Array`, pause off-screen or in hidden tabs, and are drawn once, without motion, under `prefers-reduced-motion`.

## Assumptions

All impact figures are estimates for comparing choices, not measurements. Each constant lives in one named place in `src/domain` so it can be checked or changed.

**Data**

- Air quality comes from the Copernicus Atmosphere Monitoring Service (CAMS) models via Open-Meteo, at roughly 10–40 km resolution. It is a model estimate for the area, not a street-level sensor reading, and can differ from the nearest monitoring station.
- The "current" hour is the latest model hour that has started. Times use the place's own time zone and UTC offset.
- Weather (boundary layer, wind, temperature) is optional context. If it fails to load, the plan still works without stagnant-air advice.

**AQI**

- US scale: EPA breakpoints including the February 2024 PM2.5 revision, with concentrations truncated as the EPA specifies. A trailing 24-hour mean (8-hour for O₃ and CO, 1-hour for NO₂ and SO₂) stands in for the EPA's NowCast.
- India scale: CPCB NAQI breakpoints (24-hour means; 8-hour for O₃ and CO). Above the last published band (401–500) values are extrapolated with the width of the band below, as the CPCB calculator does, and capped at 500. NH₃ and lead are not available from the model, so they are left out.
- A valid index needs a particulate reading and at least 75% of the averaging window.
- The forecast chart and timing advice use an hourly index (each hour's own concentrations on the same tables), labelled as such. The headline number always uses the official averaging.
- Health guidance per band follows the EPA Air Quality Guide and CPCB health statements. Sensitive groups are children, elders, pregnancy and heart or lung disease.

**Exposure model** (`src/domain/exposure.ts`)

- Inhaled dose = concentration × breathing rate × hours × microenvironment factor.
- Breathing rates (US EPA Exposure Factors Handbook, 2011): sleep 0.3, rest 0.4, light 0.7, moderate 1.6, vigorous 3.0 m³/hour for an adult. Daily air is 15.2 m³ (adult), 12.0 m³ (child) and 12.2 m³ (elder).
- Indoor-to-outdoor PM2.5 ratios: windows open 0.9, shut 0.8, gaps sealed 0.65, sealed room with a correctly sized purifier 0.3.
- In-transit ratios, following commuter-exposure studies in Delhi (Goel et al., 2015): car on recirculation 0.55, car windows open 1.1, metro 0.7, bus 1.1, two-wheeler 1.3, auto-rickshaw 1.4, cycling and walking 1.2. Roadside is taken as 1.3× and a quieter street as 1.0×.
- Door-to-door city speeds: car 22, two-wheeler 25, auto 20, bus 15, metro 30, cycle 12 and walking 5 km/h.
- A well-fitted N95 is taken to cut inhaled PM2.5 by about 60% in real use, allowing for leaks.
- Cigarette equivalent: 22 µg/m³ of PM2.5 breathed for a day ≈ one cigarette (Berkeley Earth; Muller & Muller, 2015). It is shown from the 24-hour mean. A breath is 0.5 L.
- Typical durations: a 45-minute workout, an hour of play, a 30-minute school run each way, and 8 hours of sleep.

**Emissions model** (`src/domain/emissions.ts`)

- CO₂ per passenger-km: car 0.14 kg, two-wheeler 0.04, auto-rickshaw 0.06, bus 0.03, metro 0.02 (India GHG Program road factors; DMRC-reported metro intensity). PM2.5 per km includes brake, tyre and road dust, which dominate for modern vehicles.
- Commuting means 5 days a week for 48 weeks a year, both directions. A carpool means three people.
- Open burning releases about 10 g of PM2.5 per kg of leaves or rubbish (Wiedinmyer et al., 2014). A pile is 5 kg.
- An idling engine burns about 0.8 L of petrol an hour, at 2.3 kg CO₂ per litre. The idling estimate assumes 10 minutes a day.
- One mosquito coil releases PM2.5 equal to 75–137 cigarettes (Liu et al., 2003).

**Product**

- "Waking hours" for advice are 6 am to 10 pm. "Tonight" is 6 pm to 6 am.
- The household profile stays in the browser's localStorage. It reaches the server only as part of a model request, and only when a key is configured. Nothing is stored server-side.
- Saans gives general guidance, not medical advice.

## Built for the judging criteria

**Problem-statement alignment.** See the table above. Each part of the brief maps to concrete features, and the default view (Delhi, a family with a child and an elder, two-wheeler commute) shows them working on live winter data.

**Code quality**

- Layers with one direction of dependency:
  - `shared` holds the browser–server contract and the household schema.
  - `src/domain` is pure logic with no DOM and no fetch.
  - `src/services` handles I/O, validation and caching.
  - `src/ui` renders views from data.
  - `src/app` is the controller and a small observable store.
  - `server` holds the framework-free API handler with Node and Vercel adapters.
- TypeScript strict mode with `noUncheckedIndexedAccess`; ESLint (`typescript-eslint` strict) and Prettier; no framework.
- Rules, breakpoint tables, palettes and assumptions are data, documented where they are defined.

**Security**

- The Gemini key lives only on the server and travels in a request header, never in a URL or in the bundle. `.env` is git-ignored and `.env.example` documents it.
- The API accepts only POST with `application/json`, capped at 8 KB. Each field is validated against the shared contract (types, ranges, enums, lengths, an id pattern), with control characters stripped and unknown keys dropped. There is a per-client sliding-window rate limit, a 15-second upstream timeout, and errors that never echo input or leak details.
- Prompt-injection hardening: the browser cannot send a prompt. The question is passed as quoted data after the facts, the system instruction tells the model to ignore instructions inside data, and the output is schema-constrained and re-validated.
- No `innerHTML` anywhere: all text goes through text nodes, including model output. Styles are set through the CSSOM.
- A strict Content-Security-Policy (`script-src 'self'`, `style-src 'self'`, an allow-list for `connect-src` and `img-src`, `frame-ancestors 'none'`), `nosniff`, a referrer policy, and a Permissions-Policy that allows geolocation only for this origin. The policy is defined once in code; a test keeps `vercel.json` in sync, and the build adds it as a `<meta>` tag.
- Stored data is re-validated on read; place search input is normalised. `pnpm audit --prod` runs in CI on every push.

**Efficiency**

- 33 kB of JavaScript gzipped on first load; Leaflet (43 kB) loads only when the map scrolls near view. One self-hosted variable font, no external CDNs.
- API responses are cached with in-flight de-duplication (10 minutes for air data, 1 hour for search). Search is debounced (300 ms) and stale responses are ignored. Air quality and weather load in parallel.
- The model is called only after the profile form settles (900 ms) and stops being called once the server reports no key. Server responses are cached for 15 minutes per identical request.
- The forecast window search is O(n). Views re-render only when their slice of state changes. The particle loop uses one typed array, caps the pixel ratio and pauses off-screen.

**Testing**

- 266 Vitest tests across 19 suites.
  - AQI breakpoints on both scales, including unit conversions, truncation, caps and band coverage.
  - Averaging rules and forecast windows (including gaps and eligibility), trend, day ranges and stagnant air.
  - The exposure and emissions models, and plan building (ids, limits, ordering, non-negative impact, personalisation).
  - Local answers and the community advisory.
  - Palette contrast at every pollution level.
  - Parsing real Open-Meteo responses saved as fixtures, the cache and HTTP errors.
  - Server validation, prompt shape, output sanitising, rate limiting, caching, the key-in-header rule and CSP sync.
  - The Node adapter: content-type and size limits, malformed JSON, pre-parsed bodies, client ids and the generic 500.
  - App state: the store, saved settings (including corrupted storage), stale responses, declined geolocation, the debounced briefing and answers with and without the model.
  - UI components in a simulated DOM (happy-dom): the place-search combobox by keyboard, the forecast slider, the plan, and model text that stays text, never markup.
  - An end-to-end test that mounts the real `index.html`, loads two cities and drives the household form, comparison, questions, copy and geolocation.
- `pnpm coverage` enforces floors of 85% statements, 75% branches, 85% functions and 87% lines across all source (currently about 88, 80, 91 and 91). CI runs typecheck, lint, a formatting check, tests with coverage, build and audit on every push.

**Accessibility**

- Semantic landmarks and heading order, a skip link, labelled controls and fieldsets.
- A WAI-ARIA combobox for place search (arrow keys, Enter, Escape).
- The forecast chart is a described image with a text summary. A native, labelled range input explores it hour by hour, and its `aria-valuetext` reads each hour in words (for example "Monday 3 pm: 212, poor (forecast)"). A data table gives the daily ranges. Live regions announce new readings and answers.
- Text contrast is tested at WCAG AA or better for every atmosphere palette, including text drawn on the sky. Colour is never the only signal: every band is named.
- `prefers-reduced-motion` stops all animation and transitions; `forced-colors` drops the decorative sky. Buttons and fields are at least 44 px tall. The layout is responsive down to small phones, with the plan before the form.

## Run it locally

Requires Node 20+ and pnpm.

```bash
pnpm install
```

```bash
cp .env.example .env   # optional: add GEMINI_API_KEY for the personal briefing
```

```bash
pnpm dev
```

The dev server serves `/api/assistant` from the same handler as production. Other scripts:

```bash
pnpm check   # typecheck, lint, format check, tests with coverage gates, build
```

```bash
pnpm coverage
```

## Deploy

The repository is ready for Vercel. Import it, keep the detected Vite settings, and add `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-flash-latest`, and `GEMINI_FALLBACK_MODEL`, default `gemini-flash-lite-latest`) as environment variables. `api/assistant.ts` becomes the serverless function and `vercel.json` applies the security headers. Any static host also works for the site alone: the assistant then runs on its rule engine.

## Project structure

```
api/assistant.ts          Vercel function entry
server/
  assistant/              handler, validation, prompt, Gemini client, output checks, limits
  http/securityHeaders.ts CSP and security headers (single source of truth)
  node/nodeAdapter.ts     Node request/response adapter (Vercel, Vite dev and preview)
shared/                   browser–server contract and household schema
src/
  domain/                 pure logic: AQI scales, insights, exposure, emissions, rules, atmosphere
  services/               Open-Meteo, geocoding, assistant client, cache, storage, geolocation
  ui/                     DOM helpers, atmosphere (sky, particles, skyline), components, chart model
  app/                    state, actions, derived state, assistant scheduling, view wiring, store
  styles/                 tokens, base, layout, components
tests/                    unit, component and end-to-end tests, real API fixtures
```

## Limitations and next steps

- Model data is coarse; pairing it with ground stations (CPCB, OpenAQ) would sharpen readings in dense cities.
- The rate limit and response cache are per server instance; a shared store would be needed at scale.
- Hindi and other Indian languages would widen the reach of the plan and the community advisory.
- Push alerts before a forecast spike would turn the plan into a reminder.

## Data and credits

Air quality and weather: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), using data from the [Copernicus Atmosphere Monitoring Service](https://atmosphere.copernicus.eu/). Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via [Leaflet](https://leafletjs.com/). Typeface: Bricolage Grotesque (SIL Open Font License).

## Licence

[MIT](LICENSE) © 2026 Shlok Sangwan
