# Genealogy iPhone App

A basic family-tree app built with Expo + React Native + TypeScript. Stores family
members locally on-device (AsyncStorage) — no backend required.

Features:
- Add / edit / delete family members (first/middle/last name, maiden name for women,
  gender, birth/death dates, birth city/state/country, notes). Tapping a person in
  the List tab opens them straight in edit mode; the Person Detail screen (reached
  via relationship links, or the Tree/Map tabs) has a prominent Edit button
- Birth/death dates use a proper date field: month/day/year dropdowns plus a full
  calendar grid, with a "Today" shortcut and a "Clear" option. Saving is blocked
  if the death date is before the birth date
- Birth state and country are dropdowns (search-to-filter, United States pinned to
  the top of the country list) instead of free text, so they match the offline
  geocoding table exactly
- Link father, mother, and spouse; add or remove children directly from a person's
  detail screen too. Setting someone's spouse automatically sets the reverse link
  (and unlinks any previous partner); linking a child sets that child's father/mother
  field, so it always shows correctly from both sides. The Father/Mother/Spouse/Child
  pickers are searchable once you have more than a handful of people
- **List tab**: search, plus filter chips to narrow the list down to one last name
- **Tree tab**: a compact, pannable/zoomable family tree — drag to pan, pinch or
  scroll to zoom, tap any person for their full detail screen. Nodes are small
  enough to fit 8+ per row at the default zoom; names show as an abbreviated
  style (first initial + last name, first name only, first name + last initial,
  or all-initials — pick one in Settings) since there's no room for full names at
  that size. A thin colored bracket connects siblings, and a lighter dashed one
  connects first cousins, in addition to the usual parent/child and spouse lines
- **Map tab**: an interactive globe showing where each person was born, with real
  country/US-state boundaries, land/water coloring, and country/state/ocean/lake
  labels. Labels fade in by zoom level — oceans when zoomed out, countries next —
  except state names, which only appear once that *specific* state is big enough
  on screen to be worth labeling (a tiny state doesn't get a name crammed onto it
  just because the zoom level crossed some global threshold). Drag to rotate (the
  surface tracks your finger directly, like dragging a photo), pinch or scroll to
  zoom in as far as you like, tap a pin to open that person. The globe fills
  essentially the whole tab, with the header/filters/hint text kept as small as
  possible around it. Filter by generation (each filter chip shows that
  generation's approximate birth-year span) to watch birthplaces shift across
  your family's history — a line connects each shown person to their
  father/mother's birthplace even if that parent's generation is filtered out,
  and turns into a bold arrow when that move was over 250 miles. Birthplaces are
  resolved offline from an approximate country/US-state centroid table — no
  network geocoding, so pins are region-level, not exact addresses
- **Share tab**: build a shareable graphic — the family tree plus a snapshot of
  the birthplace globe (auto-centered on whoever's shown, with each pin labeled
  by name) — for a chosen generation or everyone, then send it through the
  iPhone share sheet (Mail, Messages, AirDrop, …) or save it. The same tab also
  has the JSON/CSV export and import tools
- **Settings tab**: pick a color scheme — Default (light blue), Dark Mode, or
  Nature (green/organic) — applied across every screen, tab bar, and header; and
  pick how names are abbreviated on the Tree tab. Both are remembered between launches

## Running the Windows testing environment

This project targets iOS, but since Xcode/iOS Simulator only run on macOS, use the
Expo web preview to develop and test on Windows.

Quickest way — start/stop it in the background with the provided scripts:

```
npm run server:start   # launches the dev server in the background, prints the URL
npm run server:stop    # stops it (kills the whole process tree, frees the port)
```

Then open **http://localhost:8081** in your browser. On web, the app renders inside
a fixed phone-sized frame (390×844, roughly a modern iPhone) centered on the page,
so the preview looks and behaves like an actual phone screen instead of stretching
edge-to-edge in the browser window — this only applies to the web preview, not the
real app. Modals (date picker, Father/Mother/Spouse/Child pickers, etc.) render as
a plain in-tree overlay on web instead of React Native Web's default `Modal`, which
portals straight to `document.body` and would otherwise cover the whole browser
window instead of staying inside that phone frame — see `src/components/AppModal.tsx`.
It hot-reloads on save — the same React Native code that runs on iPhone, so UI/logic
behavior matches.

Alternatively, run it in the foreground (blocks the terminal, stop with Ctrl+C):

```
npm install
npm run web
```

## Testing on a real iPhone (fastest — no build)

1. Install the free **Expo Go** app from the App Store.
2. Run `npm start` on Windows.
3. Scan the printed QR code with your iPhone camera — it opens directly in Expo Go.

This runs your actual JS bundle inside Expo Go's shell app. No Mac, no Apple
Developer account, no build step — but it only runs while Expo Go is installed and
isn't something you can hand to someone else as a standalone app.

## Building a real, installable app (EAS Build)

To get an actual app icon on the home screen — installable without Expo Go, and
shareable with others — you need a signed `.ipa` build. That normally requires
Xcode on a Mac, but [EAS Build](https://docs.expo.dev/build/introduction/) builds
it in Apple's cloud instead, so it works from Windows. You'll need:

- A free account at [expo.dev](https://expo.dev)
- An [Apple Developer account](https://developer.apple.com/programs/) ($99/year —
  required by Apple to sign any build that runs on a real device)

Steps:

```
npx eas-cli login                    # one-time: log in with your Expo account
```

Before your first build, open `app.json` and change `ios.bundleIdentifier` (and
`android.package`) from the placeholder `com.johnchapmanborton.genealogy` to
something unique to you — it's difficult to change once Apple has registered it.

```
npm run build:ios:preview            # builds a real device install, no App Store needed
```

The first run will prompt you to log in with your Apple ID and will create the
signing credentials for you automatically. For a personal app like this, **preview**
(internal distribution) is the easiest path: EAS gives you a link — open it on the
iPhone (or run `npx eas-cli device:create` first to register the device) and it
installs directly, no App Store review needed.

If you'd rather distribute via **TestFlight** or the App Store instead:

```
npm run build:ios:production         # production build, auto-incrementing build number
npm run submit:ios                   # uploads it to App Store Connect
```

Then add yourself (or others) as testers in App Store Connect → TestFlight.

## Project structure

- `App.tsx` — root stack (Tabs → Person Detail / Person Form), bottom tab setup,
  and the web-only phone-frame wrapper used for the Windows testing environment
- `src/types/person.ts` — `Person` data model
- `src/types/navigation.ts` — navigation param lists and typed screen-prop helpers
- `src/storage/` — AsyncStorage persistence + React context (`PeopleProvider`),
  including the spouse-reciprocation logic in `peopleStore.ts`; also
  `TreeSettingsContext.tsx` (the Tree tab's name-abbreviation preference)
- `src/screens/` — Family list (with filters), family tree graph, map, share
  (graphic export + JSON/CSV export/import), settings, person detail, add/edit form
- `src/components/` — shared UI: `AppModal` (the web-safe modal wrapper — see
  above), relationship picker modal (now searchable), generic searchable
  `OptionPickerModal` (used for month/day/year and state/country dropdowns), and
  `DateField` (the calendar + dropdown date picker)
- `src/utils/treeLayout.ts` — generation-based layout algorithm for the tree
  graph, parameterized so the Tree tab can use compact node sizing while the
  Share tab's graphic uses a larger, more readable size; also computes the
  sibling/first-cousin brackets
- `src/utils/treeName.ts` — formats a person's name into the Tree tab's chosen
  abbreviation style (first initial + last, first name only, first + last
  initial, or all initials)
- `src/utils/globeData.ts` — resolves people to jittered globe coordinates and
  builds parent/child lineage lines (with the >250-mile flag); shared by the Map
  tab and the Share tab's graphic so both stay in sync
- `src/utils/importExport.ts` — export to file/share sheet and import-from-file
  logic (web uses a browser download + file picker; iOS uses the native share
  sheet and Files integration); also has the PNG image export used by the Share
  tab's graphic (built on `react-native-svg`'s built-in `Svg.toDataURL()` — no
  screenshot library needed since the tree/globe graphic is pure SVG)
- `src/utils/csv.ts` — CSV encode/decode (RFC4180-style quoting); relationship
  columns (`fatherId`/`motherId`/`spouseId`) are the source of truth on import,
  the `*Name` columns are for readability only
- `src/utils/date.ts` — ISO date parsing/formatting and calendar math (days in
  month, day-of-week) shared by `DateField` and the date displays, plus
  `generationYearRange()` (the approximate birth-year span shown on generation
  filter chips)
- `src/utils/orthographic.ts` — orthographic (globe) projection math and
  latitude/longitude graticule generation, used by the Map tab
- `src/utils/boundaries.ts` — projects country/state boundary rings onto the
  globe and clips to the visible hemisphere (a ring is dropped whole rather than
  partially drawn if any point is on the far side — see the comment in that file);
  also computes each region's on-screen area as a fraction of the globe's visible
  circle, used to decide whether a state is currently big enough to label
- `src/utils/geo.ts` — haversine great-circle distance, used to flag >250-mile
  birthplace moves on the Map tab
- `src/data/geoCentroids.ts` — offline country/US-state name → approximate
  coordinate lookup (with common aliases/abbreviations), no network calls; also
  exports the name lists used by the State/Country dropdowns and their label points
- `src/data/countryBoundaries.json` / `usStateBoundaries.json` — simplified
  polygon boundaries (from Natural Earth 110m / US Census 10m via the
  `world-atlas`/`us-atlas` datasets, decimated and rounded to keep the bundle
  small), used for the Map tab's land fill and borders
- `src/data/oceanLabels.ts` — hand-picked label positions for major oceans/lakes
- `src/theme/` — `colors.ts` (the three palettes, including the globe's
  land/water/border/label colors) and `ThemeContext.tsx` (the `useTheme()` hook,
  AsyncStorage-persisted); every screen builds its `StyleSheet` from `colors`
  instead of hardcoded hex values
- `scripts/` — `start-server.ps1` / `stop-server.ps1` used by the `server:start` /
  `server:stop` npm scripts
