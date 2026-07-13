# Genealogy iPhone App

A family-tree app built with Expo + React Native + TypeScript. Stores family members
locally on-device (AsyncStorage) — no backend, no account, no network calls except
for sharing/exporting files. Runs as a Universal app — iPhone, iPad, and Mac
(Catalyst) — with a layout that adapts to each.

Features:
- Add / edit / delete family members (first/middle/last name, gender, birth/death
  **year**, birth city/state/country, notes). Tapping a person in the List tab opens
  them straight in edit mode; the Add/Edit form has Save and Delete buttons pinned to
  the top of the screen, with a confirmation before any delete
- Birth state and country are dropdowns (search-to-filter, United States pinned to
  the top of the country list) instead of free text, so they match the offline
  geocoding table exactly; birth city is a free-text field matched against a curated
  offline city database (see the Map tab below)
- Link father, mother, and partner (spouse); add or remove children directly from a
  person's detail screen too. Setting someone's partner automatically sets the
  reverse link (and unlinks any previous partner); linking a child sets that child's
  father/mother field, so it always shows correctly from both sides. Two people who
  share a child but were never married/linked as partners are tracked as
  **co-parents** instead — they're kept adjacent in the Tree tab and marked with a
  linked-rings symbol rather than the partner heart. Every relationship picker
  (Father/Mother/Partner/Child) is searchable and sortable (first name, last name,
  or birth year) with a year-range filter, for large families
- A son who shares his exact first and last name with his father or an earlier
  paternal ancestor is automatically suffixed **Jr.**, **III**, **IV**, etc.
  wherever his name is displayed
- **List tab**: search; sort by first name, last name, or birth date; filter by
  generation as a wrapping chip row, or by last name via a dropdown. Text size
  (small/medium/large) is configurable in Settings
- **Tree tab**: a pannable/zoomable, nature-themed family tree — branches connect
  parents down to a horizontal "bus" and then to each child (so a family with many
  kids doesn't turn into a tangle of diagonal lines), leaf-shaped nodes for people
  with no children on file and bud-shaped nodes for parents, tinted toward pink or
  blue by gender. Partners are connected by a small heart; co-parents by linked
  rings. Generation (row) assignment works **bottom-up**: each person's row is
  anchored to how deep their own known descendants go, and each ancestor
  generation is centered over the actual span of its own children (spreading out
  older generations as needed) — this keeps a family's kids sitting directly under
  their own parents' trunk instead of drifting away whenever another, less-deeply-
  researched lineage shares the same generation. Drag to pan, pinch or scroll to
  zoom (clamped so you can't drag the tree off into empty space — it always stays
  centered/touching the viewport). Tap a person for their detail screen; on iPhone,
  hold a person to filter the tree down to just their direct ancestors, descendants,
  siblings, and partners (double-click does the same on the web/Mac preview, since
  there's no long-press with a mouse) — a "Show All" button clears the filter. The
  whole tree can also be rotated to view "wallpaper style" on iPhone
- **Map tab**: an interactive globe showing where each person was born, with real
  country/US-state boundaries, land/water coloring, and country/state/city/ocean/
  lake labels, plus a curated offline lat/lon table for major US and European
  cities (disambiguated by state/country when a city name isn't unique, e.g.
  multiple "Springfield"s). Labels fade in by zoom level — oceans when zoomed out,
  countries next, states once that *specific* state is big enough on screen to be
  worth labeling, and cities only once their state fills roughly a third of the
  view — and never overlap each other (a closer/higher-priority label wins and the
  other is simply dropped for that frame). Drag to rotate (slower/more precise the
  more you're zoomed in), pinch or scroll to zoom in close enough for city-level
  detail, tap a pin for a name/lifespan/birthplace tooltip with a link to that
  person's detail screen. Pins are colored by generation, with a legend built into
  the filter chips; on iPhone the generation filter is hidden until you hold-press
  the globe (double-click doesn't apply here — it stays visible on the web/Mac
  preview, which has room for it). A line connects each shown person to their
  father/mother's birthplace even if that parent's generation is filtered out, and
  turns into a bold arrow when that move was over 250 miles. Birthplaces are
  resolved offline from the city/state/country centroid tables — no network
  geocoding, so pins are as precise as the offline table, not an exact address
- **Share tab**: build a shareable graphic — the family tree plus a snapshot of
  the birthplace globe — for a chosen generation or everyone, then send it through
  the iPhone share sheet (Mail, Messages, AirDrop, …) or save it. The same tab also
  has the JSON/CSV export and import tools
- **Settings tab**: pick a color scheme — Default (light blue), Dark Mode, or
  Nature (green/organic) — applied across every screen, tab bar, and header; pick
  how names are abbreviated on the Tree tab's compact nodes; and pick the List
  tab's text size. All remembered between launches
- Every confirmation/validation dialog (delete person, remove child, "first name
  required", import conflicts, etc.) uses a custom in-app alert
  (`src/components/AppAlert.tsx`) instead of React Native's `Alert.alert` — Expo's
  web target ships `Alert.alert` as a hard no-op, so on the Windows web preview
  those dialogs would otherwise silently do nothing. Native iOS/Mac still get the
  real system alert

## Universal app: iPhone, iPad, and Mac

The same codebase adapts its tab layout to the window/device size:

- **Phone-width** windows (including a rotated-to-landscape phone) get the normal
  bottom tab bar.
- **Tablet/Mac-width** windows switch to a left sidebar instead, so the content
  area isn't squeezed. A phone rotated to landscape is detected separately (wide
  *and* short) and gets a narrow icon-only sidebar rather than the full tablet
  layout, so the tree still gets most of the screen.

## Running the Windows testing environment

This project targets iOS/Mac, but since Xcode only runs on macOS, use the Expo web
preview to develop and test on Windows.

Quickest way — start/stop it in the background with the provided scripts:

```
npm run server:start          # iPhone-sized preview frame (default)
npm run server:start:iphone   # same, explicit
npm run server:start:mac      # Mac/tablet-sized preview frame instead
npm run server:stop           # stops it (kills the whole process tree, frees the port)
```

Then open **http://localhost:8081** in your browser. On web, the app renders inside
a fixed phone- or Mac-sized frame centered on the page (depending on which preview
mode you started), instead of stretching edge-to-edge in the browser window — this
only applies to the web preview, not the real app. In iPhone preview mode, a
**⟳ Rotate** button beneath the frame toggles portrait/landscape, for testing the
Tree tab's rotate-to-wallpaper view and the adaptive sidebar. Modals (relationship
pickers, alerts, option pickers, etc.) render as a portal positioned over that phone
frame instead of React Native Web's default `Modal`, which portals straight to
`document.body` and would otherwise cover the whole browser window — see
`src/components/AppModal.tsx`. It hot-reloads on save — the same React Native code
that runs on iPhone, so UI/logic behavior matches.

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

- `App.tsx` — root stack (Tabs → Person Detail / Person Form), the adaptive
  bottom-tab-bar-vs-sidebar setup (including the custom compact sidebar used for a
  rotated phone), `SafeAreaProvider`/`AppAlertHost` mounting, and the web-only
  rotatable phone-frame wrapper used for the Windows testing environment
- `src/types/person.ts` — `Person` data model
- `src/types/navigation.ts` — navigation param lists and typed screen-prop helpers
- `src/storage/` — AsyncStorage persistence + React context (`PeopleProvider`),
  including the partner-reciprocation logic in `peopleStore.ts`; also
  `TreeSettingsContext.tsx` (Tree tab name-abbreviation preference) and
  `ListSettingsContext.tsx` (List tab text-size preference)
- `src/screens/` — Family list (search/sort/filter), family tree graph, map,
  share (graphic export + JSON/CSV export/import), settings, person detail,
  add/edit form
- `src/components/` — shared UI: `AppModal` (the web-safe modal wrapper — see
  above), `AppAlert` (the web-safe `Alert.alert` replacement — see above),
  `PersonPickerModal` (searchable/sortable relationship picker), and
  `OptionPickerModal` (generic searchable picker, used for state/country/birth-year
  dropdowns)
- `src/utils/treeLayout.ts` — the Tree tab's layout engine: bottom-up generation
  assignment (`computeGenerations`), per-row centering of each generation over its
  own children with left-to-right overlap resolution, parent/child "bus" connector
  geometry (with lane-staggering when two families' connectors would otherwise
  cross), co-parent detection, and the "focus on this person" ancestor/descendant/
  sibling/spouse traversal
- `src/utils/personName.ts` — the Jr./II/III/… name-suffix detection for sons
  sharing a full name with a paternal ancestor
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
- `src/utils/date.ts` — birth/death year parsing/formatting helpers, plus
  `generationYearRange()` (the approximate birth-year span shown on generation
  filter chips)
- `src/utils/orthographic.ts` — orthographic (globe) projection math and
  latitude/longitude graticule generation, used by the Map tab
- `src/utils/boundaries.ts` — projects country/state boundary rings onto the
  globe and clips to the visible hemisphere; computes each region's on-screen area
  (used to gate state/city labels); `dropOverlappingLabels()` greedily keeps
  whichever candidate label is closest to the globe's center when two would
  otherwise render on top of each other
- `src/utils/geo.ts` — haversine great-circle distance, used to flag >250-mile
  birthplace moves on the Map tab
- `src/data/geoCentroids.ts` — offline country/US-state name → approximate
  coordinate lookup (with common aliases/abbreviations), plus city-name
  resolution/disambiguation against `cityCentroids.ts`; also exports the name
  lists used by the State/Country dropdowns and their label points
- `src/data/cityCentroids.ts` — curated lat/lon table for major US and European
  cities
- `src/data/countryBoundaries.json` / `usStateBoundaries.json` — simplified
  polygon boundaries (from Natural Earth 110m / US Census 10m via the
  `world-atlas`/`us-atlas` datasets, decimated and rounded to keep the bundle
  small), used for the Map tab's land fill and borders
- `src/data/oceanLabels.ts` — hand-picked label positions for major oceans/lakes
- `src/theme/` — `colors.ts` (the three palettes, the globe's land/water/border/
  label colors, and the fixed generation-color palette used for map pins) and
  `ThemeContext.tsx` (the `useTheme()` hook, AsyncStorage-persisted); every screen
  builds its `StyleSheet` from `colors` instead of hardcoded hex values — except
  the Tree tab's branch/leaf/heart palette, which is intentionally fixed
  regardless of theme (it's meant to look like an actual tree)
- `scripts/` — `start-server.ps1` / `stop-server.ps1` used by the `server:start` /
  `server:stop` npm scripts (accepts `-Device iphone|mac` to pick the web preview
  frame size)
