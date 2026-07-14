import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  SafeAreaView,
  PanResponder,
  Platform,
  Pressable,
  FlatList,
  ScrollView,
  useWindowDimensions,
  GestureResponderEvent,
} from 'react-native';
import Svg, {
  Circle,
  Polyline,
  Polygon,
  Line,
  Text as SvgText,
  Defs,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import type { TabScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors, colorForGeneration } from '../theme/colors';
import { appAlert } from '../components/AppAlert';
import AppModal from '../components/AppModal';
import { exportGlobeShare } from '../utils/importExport';
import {
  COUNTRY_LABEL_POINTS,
  US_STATE_LABEL_POINTS,
  CITY_LABEL_POINTS,
} from '../data/geoCentroids';
import { OCEAN_LABELS, LAKE_LABELS } from '../data/oceanLabels';
import { project, graticuleSegments, Rotation } from '../utils/orthographic';
import {
  projectRegions,
  projectLabels,
  computeRegionAreas,
  dropOverlappingLabels,
  filterOnScreen,
  Region,
} from '../utils/boundaries';
import { computeGenerations } from '../utils/treeLayout';
import { resolveGlobePeople, computeLineageLines, ResolvedPerson } from '../utils/globeData';
import { generationYearRange, formatYear } from '../utils/date';
import { lifespanLabel, birthplaceLabel, buildMovementReport } from '../utils/personName';
import { Person } from '../types/person';
import countryBoundariesData from '../data/countryBoundaries.json';
import usStateBoundariesData from '../data/usStateBoundaries.json';

const COUNTRY_BOUNDARIES = countryBoundariesData as Region[];
const US_STATE_BOUNDARIES = usStateBoundariesData as Region[];

type Props = TabScreenProps<'Map'>;

const DEG2RAD = Math.PI / 180;
const MIN_SCALE = 0.6;
// Even the smallest towns' area-fraction threshold below (1/1, the state
// filling the *entire* viewport) needs to be reachable for every state,
// including large ones like Texas or Alaska — this is high enough for that
// with room to spare.
const MAX_SCALE = 150;
const MAX_PHI = 80 * DEG2RAD;
const ROTATE_SENSITIVITY = 0.006;
const ALL_GENERATIONS = 'all';

const SHOW_STATE_BORDERS_SCALE = 1.6;
const SHOW_COUNTRY_LABELS_SCALE = 1.2;
// Cities are the finest-grained label, so they only appear once you're
// zoomed in noticeably closer than states — a town label crammed onto a
// whole-country view would be more clutter than help.
const SHOW_CITY_LABELS_SCALE = 3.5;
// A US town/city only gets a label once the STATE it's in occupies at
// least this fraction of the full viewport — indexed by the place's own
// popTier (0 = state capital or population >= 100,000, 1 = >= 30,000,
// 2 = smaller), so a state capital or major city reads as soon as you've
// zoomed into roughly that state (a third of the view), while a small town
// only appears once you've zoomed in close enough that the state fills the
// *entire* view. Without this, every town in a state would dump onto the
// screen at the same, fairly loose zoom level the moment the state was
// merely on-screen at a usable size.
const TOWN_LABEL_STATE_AREA_FRACTION: Record<0 | 1 | 2, number> = {
  0: 3,
  1: 2,
  2: 1,
};
const SHOW_OCEAN_LABELS_MAX_SCALE = 1.2;
const BOUNDARY_THROTTLE_MS = 80;
/** A state only gets a label once its own on-screen area (in px²) reaches
 *  this size — an absolute threshold, not a fraction of the globe, so a
 *  small state that's too tiny to label while zoomed out gets labeled once
 *  you zoom in close enough to make room for it. */
const STATE_LABEL_MIN_AREA_PX = 900;
/** Minimum on-screen distance (px) between two labels of the same kind —
 *  closer than this and the loser is dropped rather than rendered
 *  illegibly on top of the other. Orthographic projection compresses
 *  points together near the horizon, so small, closely-packed countries
 *  (e.g. Central America/Caribbean) need this most. */
const COUNTRY_LABEL_MIN_GAP_PX = 34;
const STATE_LABEL_MIN_GAP_PX = 26;
const CITY_LABEL_MIN_GAP_PX = 22;
// A person's name+year label needs more vertical room than a plain map
// label (it's two lines, stacked under the pin), so pins that are this
// close together on screen have one of them drop its label rather than
// overlap illegibly.
const PIN_LABEL_MIN_GAP_PX = 32;
// Town labels are only computed for whatever's actually within the on-
// screen viewport (see filterOnScreen below) — but right at the moment a
// large state's towns first become eligible, its entire town count can
// still be on-screen at once. This hard cap (applied in tier order, so
// state capitals/major cities are never the ones dropped) keeps the
// overlap-avoidance pass's cost bounded no matter how many towns a huge,
// fully-zoomed-in state has.
const MAX_CITY_LABEL_CANDIDATES = 220;
// People who share a birthplace are grouped under one representative pin
// by rounding their coordinate to this many decimal places (~110m of
// precision at the equator — plenty to treat "same town" as "same point").
const PIN_GROUP_COORD_PRECISION = 3;

function clamp(value: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, value));
}

// A town's label reads at a slightly bigger size the bigger its population
// tier (capitals/major cities a bit larger than small towns), and grows
// with how far you've zoomed in — sub-linearly (sqrt, then capped) so it
// stays legible once you're zoomed all the way in without ballooning to an
// absurd size at MAX_SCALE.
function cityLabelFontSize(popTier: 0 | 1 | 2, viewScale: number): number {
  const base = popTier === 0 ? 8 : popTier === 1 ? 7.2 : 6.4;
  const zoomBoost = clamp(Math.sqrt(viewScale / 6), 1, 2.4);
  return base * zoomBoost;
}

function arrowheadPoints(x1: number, y1: number, x2: number, y2: number, size: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const spread = 0.45;
  const p2 = { x: x2 - size * Math.cos(angle - spread), y: y2 - size * Math.sin(angle - spread) };
  const p3 = { x: x2 - size * Math.cos(angle + spread), y: y2 - size * Math.sin(angle + spread) };
  return `${x2},${y2} ${p2.x},${p2.y} ${p3.x},${p3.y}`;
}

const TAP_MAX_DISTANCE = 10;
const TAP_MAX_DURATION_MS = 500;
// Holding past the tap window (but not indefinitely — past this it reads as
// an accidental hold rather than a deliberate gesture) toggles the
// generation-filter row on iPhone, matching the tree tab's hold-to-focus
// gesture. Desktop has no long-press analogue, so the filter row there just
// stays visible all the time instead.
const LONG_PRESS_MAX_DURATION_MS = 2000;
const PIN_HIT_RADIUS = 14;
const TOOLTIP_WIDTH = 148;
const TOOLTIP_HEIGHT_ESTIMATE = 70;
const TOOLTIP_PHOTO_SIZE = 56;
const TOOLTIP_GAP = 10;

function fullName(p: Person): string {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

type Pin = { r: ResolvedPerson; p: { x: number; y: number } };

/** Every person born in (about) the same spot, collapsed under one
 *  representative pin — see PIN_GROUP_COORD_PRECISION. */
interface PinGroup {
  key: string;
  /** Oldest (earliest generation) member — whose pin is actually drawn. */
  representative: Pin;
  /** Every member, oldest first — shown as a list when the group has more
   *  than one person and its pin is tapped. */
  members: Pin[];
}

export default function MapScreen({ navigation }: Props) {
  const { people } = usePeople();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width: windowWidth } = useWindowDimensions();
  // Measured from the actual on-screen space below the header/chips, so the
  // globe fills as much of the tab as is available rather than a fixed cap.
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const hasMeasured = containerSize.width > 0 && containerSize.height > 0;
  // The globe itself stays a true circle sized off the *smaller* dimension
  // (so it's never squashed into an ellipse), but the surrounding SVG
  // canvas — where a zoomed-in globe's edge actually gets clipped — now
  // fills the whole measured area instead of being forced into that same
  // square. On a phone (taller than it is wide) that means panning a
  // zoomed-in globe has real vertical room instead of hitting an
  // artificial boundary a third of the way down the screen.
  const globeDiameterBasis = hasMeasured
    ? Math.min(containerSize.width, containerSize.height) - 8
    : Math.min(windowWidth - 32, 420);
  const svgWidth = hasMeasured ? containerSize.width : globeDiameterBasis;
  const svgHeight = hasMeasured ? containerSize.height : globeDiameterBasis;
  const cx = svgWidth / 2;
  const cy = svgHeight / 2;
  const baseRadius = globeDiameterBasis / 2 - 14;

  const [selectedGeneration, setSelectedGeneration] = useState<number | typeof ALL_GENERATIONS>(
    ALL_GENERATIONS
  );

  const svgRef = useRef<Svg>(null);
  const [sharing, setSharing] = useState(false);

  async function handleShare() {
    if (!svgRef.current) return;
    setSharing(true);
    try {
      const base64: string = await new Promise((resolve) => {
        svgRef.current!.toDataURL((b64: string) => resolve(b64), { width: svgWidth, height: svgHeight });
      });
      // Describes everyone currently shown (respecting the generation
      // filter), but looks up children from the full `people` list — a
      // filtered-out generation's kids shouldn't disappear from the report
      // just because they're not drawn on the globe right now.
      const report = buildMovementReport(
        visiblePeople.map((r) => r.person),
        people
      );
      await exportGlobeShare(base64, report, 'birthplaces');
    } catch (err) {
      appAlert('Share failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSharing(false);
    }
  }

  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  // Set instead of selectedPinId when a tapped pin represents more than one
  // person born in the same place — opens the multi-person list modal
  // rather than the single-person tooltip.
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  // On iPhone the filter row is hidden until you hold-press the globe (kept
  // out of the way so the globe gets the full tab); on web/desktop there's
  // no long-press gesture, so it just stays visible.
  const [nativeFiltersVisible, setNativeFiltersVisible] = useState(false);

  const generations = useMemo(() => computeGenerations(people), [people]);
  const maxGeneration = useMemo(() => {
    let max = 0;
    generations.forEach((g) => {
      max = Math.max(max, g);
    });
    return max;
  }, [generations]);

  const resolvedAll = useMemo(() => resolveGlobePeople(people, generations), [people, generations]);

  const visiblePeople = useMemo(
    () =>
      selectedGeneration === ALL_GENERATIONS
        ? resolvedAll
        : resolvedAll.filter((r) => r.generation === selectedGeneration),
    [resolvedAll, selectedGeneration]
  );

  const lineageLines = useMemo(
    () => computeLineageLines(resolvedAll, visiblePeople),
    [resolvedAll, visiblePeople]
  );

  const rotationRef = useRef<Rotation>({ lambda: -20 * DEG2RAD, phi: -25 * DEG2RAD });
  const [rotation, setRotation] = useState<Rotation>(rotationRef.current);
  const scaleRef = useRef(1);
  const [scale, setScale] = useState(1);
  const [boundaryView, setBoundaryView] = useState({ rotation: rotationRef.current, scale: 1 });
  const lastBoundaryUpdateRef = useRef(0);
  const lastPanRef = useRef<{ x: number; y: number } | null>(null);
  const lastPinchDistRef = useRef<number | null>(null);
  const gestureStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  // Kept in sync with the latest render below (before any touch event can
  // fire) so the PanResponder — memoized once with no deps — always reads
  // current values instead of closing over stale ones.
  const pinsRef = useRef<Pin[]>([]);
  const pinGroupsRef = useRef<PinGroup[]>([]);
  const layoutRef = useRef({ cx: 0, cy: 0 });
  const navigateRef = useRef(navigation.navigate);
  navigateRef.current = navigation.navigate;
  // The selected pin's tooltip is a plain (non-Pressable) View positioned on
  // top of the SVG — tapping it is handled through this same manual
  // hit-test the pins already use, rather than a nested Pressable, so it
  // can't end up in a responder tug-of-war with the PanResponder above it.
  const tooltipRectRef = useRef<{ left: number; top: number; width: number; height: number; personId: string } | null>(
    null
  );

  function maybeCommitBoundaryView() {
    const now = Date.now();
    if (now - lastBoundaryUpdateRef.current < BOUNDARY_THROTTLE_MS) return;
    lastBoundaryUpdateRef.current = now;
    setBoundaryView({ rotation: rotationRef.current, scale: scaleRef.current });
  }

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length === 1) {
            lastPanRef.current = { x: touches[0].pageX, y: touches[0].pageY };
            gestureStartRef.current = {
              x: touches[0].locationX,
              y: touches[0].locationY,
              time: Date.now(),
            };
          } else {
            lastPanRef.current = null;
            gestureStartRef.current = null;
          }
          lastPinchDistRef.current = null;
        },
        onPanResponderMove: (evt: GestureResponderEvent) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            gestureStartRef.current = null;
            const [t1, t2] = touches;
            const dist = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
            if (lastPinchDistRef.current != null) {
              const factor = dist / lastPinchDistRef.current;
              scaleRef.current = clamp(scaleRef.current * factor, MIN_SCALE, MAX_SCALE);
              setScale(scaleRef.current);
              maybeCommitBoundaryView();
            }
            lastPinchDistRef.current = dist;
            lastPanRef.current = null;
          } else if (touches.length === 1) {
            const t = touches[0];
            if (lastPanRef.current) {
              const dx = t.pageX - lastPanRef.current.x;
              const dy = t.pageY - lastPanRef.current.y;
              // Rotation is an angle, but a drag is a pixel distance — the
              // same pixel drag should turn the globe less once it's
              // rendered bigger (zoomed in), for slower/more precise
              // movement, and more when it's rendered smaller (zoomed out).
              const sensitivity = ROTATE_SENSITIVITY / scaleRef.current;
              // Subtracting (not adding) makes the globe surface track the
              // finger directly, like dragging a photo rather than a knob.
              rotationRef.current = {
                lambda: rotationRef.current.lambda - dx * sensitivity,
                phi: clamp(rotationRef.current.phi + dy * sensitivity, -MAX_PHI, MAX_PHI),
              };
              setRotation(rotationRef.current);
              maybeCommitBoundaryView();
            }
            lastPanRef.current = { x: t.pageX, y: t.pageY };
            lastPinchDistRef.current = null;
          }
        },
        onPanResponderRelease: (evt: GestureResponderEvent) => {
          const start = gestureStartRef.current;
          const touch = evt.nativeEvent.changedTouches[0];
          if (start && touch) {
            const dist = Math.hypot(touch.locationX - start.x, touch.locationY - start.y);
            const elapsed = Date.now() - start.time;
            if (dist <= TAP_MAX_DISTANCE && elapsed <= TAP_MAX_DURATION_MS) {
              const tooltip = tooltipRectRef.current;
              const tappedTooltip =
                tooltip &&
                touch.locationX >= tooltip.left &&
                touch.locationX <= tooltip.left + tooltip.width &&
                touch.locationY >= tooltip.top &&
                touch.locationY <= tooltip.top + tooltip.height;

              if (tappedTooltip) {
                navigateRef.current('PersonDetail', { personId: tooltip!.personId });
              } else {
                const { cx, cy } = layoutRef.current;
                let nearestGroup: PinGroup | null = null;
                let bestDist = PIN_HIT_RADIUS;
                for (const group of pinGroupsRef.current) {
                  const { p } = group.representative;
                  const d = Math.hypot(touch.locationX - (cx + p.x), touch.locationY - (cy + p.y));
                  if (d <= bestDist) {
                    bestDist = d;
                    nearestGroup = group;
                  }
                }
                // Tapping a pin opens its tooltip, or — when more than one
                // person shares that birthplace — a list of everyone there
                // (tapping empty globe space dismisses either) rather than
                // jumping straight to a detail screen, so you can skim
                // several birthplaces without losing your place on the globe.
                if (nearestGroup && nearestGroup.members.length > 1) {
                  setSelectedPinId(null);
                  setSelectedGroupKey(nearestGroup.key);
                } else {
                  setSelectedGroupKey(null);
                  setSelectedPinId(nearestGroup?.representative.r.person.id ?? null);
                }
              }
            } else if (
              Platform.OS !== 'web' &&
              dist <= TAP_MAX_DISTANCE &&
              elapsed > TAP_MAX_DURATION_MS &&
              elapsed <= LONG_PRESS_MAX_DURATION_MS
            ) {
              setNativeFiltersVisible((v) => !v);
            }
          }
          gestureStartRef.current = null;
          lastPanRef.current = null;
          lastPinchDistRef.current = null;
          setBoundaryView({ rotation: rotationRef.current, scale: scaleRef.current });
        },
        onPanResponderTerminate: () => {
          gestureStartRef.current = null;
          lastPanRef.current = null;
          lastPinchDistRef.current = null;
          setBoundaryView({ rotation: rotationRef.current, scale: scaleRef.current });
        },
      }),
    []
  );

  const containerRef = useRef<View>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = containerRef.current as unknown as HTMLElement | null;
    if (!node) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      scaleRef.current = clamp(scaleRef.current * (1 - e.deltaY * 0.001), MIN_SCALE, MAX_SCALE);
      setScale(scaleRef.current);
      setBoundaryView({ rotation: rotationRef.current, scale: scaleRef.current });
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, []);

  const radius = baseRadius * scale;
  const boundaryRadius = baseRadius * boundaryView.scale;
  const graticule = useMemo(() => graticuleSegments(rotation, radius), [rotation, radius]);

  const countryRings = useMemo(
    () => projectRegions(COUNTRY_BOUNDARIES, boundaryView.rotation, boundaryRadius),
    [boundaryView, boundaryRadius]
  );
  const stateRings = useMemo(
    () =>
      boundaryView.scale >= SHOW_STATE_BORDERS_SCALE
        ? projectRegions(US_STATE_BOUNDARIES, boundaryView.rotation, boundaryRadius)
        : [],
    [boundaryView, boundaryRadius]
  );

  // Labels use the same throttled rotation/radius as the country/state
  // border polygons (boundaryView/boundaryRadius) rather than the live
  // per-frame rotation/radius that the graticule and pins use. Labels sit
  // directly on top of their region's outline, so if they moved on every
  // touch-move frame while the (more expensive to recompute) outline only
  // caught up every ~80ms, the label would visibly slide ahead of its own
  // country during a drag. Driving them off the same throttled value keeps
  // every label and outline moving in lockstep instead.
  const countryLabels = useMemo(
    () =>
      boundaryView.scale >= SHOW_COUNTRY_LABELS_SCALE
        ? dropOverlappingLabels(
            projectLabels(COUNTRY_LABEL_POINTS, boundaryView.rotation, boundaryRadius),
            COUNTRY_LABEL_MIN_GAP_PX
          )
        : [],
    [boundaryView, boundaryRadius]
  );
  const stateAreas = useMemo(() => computeRegionAreas(stateRings), [stateRings]);
  const stateLabels = useMemo(
    () =>
      dropOverlappingLabels(
        projectLabels(US_STATE_LABEL_POINTS, boundaryView.rotation, boundaryRadius).filter(
          (label) => (stateAreas.get(label.name) ?? 0) >= STATE_LABEL_MIN_AREA_PX
        ),
        STATE_LABEL_MIN_GAP_PX
      ),
    [boundaryView, boundaryRadius, stateAreas]
  );
  const waterLabels = useMemo(
    () =>
      boundaryView.scale <= SHOW_OCEAN_LABELS_MAX_SCALE
        ? [
            ...projectLabels(OCEAN_LABELS, boundaryView.rotation, boundaryRadius),
            ...projectLabels(LAKE_LABELS, boundaryView.rotation, boundaryRadius),
          ]
        : [],
    [boundaryView, boundaryRadius]
  );
  const pins = useMemo(
    () =>
      visiblePeople
        .map((r) => ({ r, p: project(r.lat, r.lon, rotation, radius) }))
        .filter((x) => x.p.visible),
    [visiblePeople, rotation, radius]
  );
  pinsRef.current = pins;
  layoutRef.current = { cx, cy };

  // People born in (about) the same spot collapse into one representative
  // pin — the oldest (earliest generation) person there — instead of each
  // spreading apart into its own pin. Tapping a multi-person group's pin
  // lists everyone in it (the group modal further below) instead of one of
  // them arbitrarily winning.
  const pinGroups = useMemo<PinGroup[]>(() => {
    const groups = new Map<string, Pin[]>();
    for (const pin of pins) {
      const key = `${pin.r.lat.toFixed(PIN_GROUP_COORD_PRECISION)},${pin.r.lon.toFixed(PIN_GROUP_COORD_PRECISION)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(pin);
    }
    const result: PinGroup[] = [];
    groups.forEach((members, key) => {
      const sorted = [...members].sort((a, b) => a.r.generation - b.r.generation);
      result.push({ key, representative: sorted[0], members: sorted });
    });
    return result;
  }, [pins]);
  pinGroupsRef.current = pinGroups;

  // Which pin groups get a name/year label under them — every group unless
  // it's too close on screen to another one, in which case whichever is
  // least foreshortened (closest to the globe's center, via the same
  // greedy rule used for the place-name labels) keeps its label and the
  // rest go label-less rather than piling illegible text on top of each
  // other.
  const labeledPinIds = useMemo(() => {
    const kept = dropOverlappingLabels(
      pinGroups.map(({ key, representative }) => ({ name: key, x: representative.p.x, y: representative.p.y })),
      PIN_LABEL_MIN_GAP_PX
    );
    return new Set(kept.map((l) => l.name));
  }, [pinGroups]);
  const selectedPin = pins.find(({ r }) => r.person.id === selectedPinId);
  const selectedGroup = pinGroups.find((g) => g.key === selectedGroupKey);
  const selectedGroupPlace = selectedGroup ? birthplaceLabel(selectedGroup.representative.r.person) : undefined;

  // A town's coordinate (rounded the same way pin groups are) is
  // "occupied" when somebody currently visible was actually born there —
  // used below so small towns only ever get a label when they're
  // genealogically relevant, not just because they exist.
  const occupiedTownKeys = useMemo(() => {
    const set = new Set<string>();
    for (const { r } of pins) {
      set.add(`${r.lat.toFixed(PIN_GROUP_COORD_PRECISION)},${r.lon.toFixed(PIN_GROUP_COORD_PRECISION)}`);
    }
    return set;
  }, [pins]);

  // Only two kinds of town ever get a label at all: a large one (state
  // capital or big enough in its own right — popTier 0) or one where
  // somebody in the tree was actually born, no matter how small — everyone
  // else is dropped outright rather than just zoom-gated, so the globe
  // doesn't fill up with places with no connection to this family. Beyond
  // that, a city only gets a label once the STATE it's in occupies at
  // least its popTier's share of the view (see TOWN_LABEL_STATE_AREA_FRACTION
  // above) — not a flat zoom threshold — so a state capital or major city
  // shows up as soon as you've zoomed into roughly that state, while a
  // small birthplace town needs to be zoomed in on specifically. Cities
  // outside a tracked US state (no state to measure) fall back to a flat
  // zoom threshold instead.
  const eligibleCityPoints = useMemo(() => {
    const viewportArea = globeDiameterBasis * globeDiameterBasis;
    return CITY_LABEL_POINTS.filter((c) => {
      const isBirthplace = occupiedTownKeys.has(
        `${c.lat.toFixed(PIN_GROUP_COORD_PRECISION)},${c.lon.toFixed(PIN_GROUP_COORD_PRECISION)}`
      );
      if (c.popTier > 0 && !isBirthplace) return false;
      return c.state
        ? (stateAreas.get(c.state) ?? 0) >= viewportArea / TOWN_LABEL_STATE_AREA_FRACTION[c.popTier]
        : boundaryView.scale >= SHOW_CITY_LABELS_SCALE;
    });
  }, [stateAreas, globeDiameterBasis, boundaryView.scale, occupiedTownKeys]);
  const cityLabels = useMemo(() => {
    const projected = projectLabels(eligibleCityPoints, boundaryView.rotation, boundaryRadius);
    // Orthographic "visible" only means "on the front-facing hemisphere,"
    // which at a high zoom covers screen-space far bigger than the actual
    // phone screen — cutting to what's actually on-screen bounds the
    // overlap-avoidance pass below to what could ever be rendered anyway.
    const onScreen = filterOnScreen(projected, svgWidth / 2, svgHeight / 2);
    // Right at the moment a huge, fully-zoomed state's towns first become
    // eligible, all of them can still be on-screen at once — cap in tier
    // order (capitals/major cities first) so cost stays bounded regardless.
    onScreen.sort((a, b) => a.popTier - b.popTier);
    const capped = onScreen.slice(0, MAX_CITY_LABEL_CANDIDATES);
    // Reserve every pin — dot plus, for labeled ones, their name/year text
    // — so a town label never lands on top of a person's pin or their own
    // name label; pins are this screen's primary content, so they always
    // win that conflict.
    const reservedPoints = pinGroups.flatMap(({ key, representative }) =>
      labeledPinIds.has(key)
        ? [
            { x: representative.p.x, y: representative.p.y },
            { x: representative.p.x, y: representative.p.y + 15 },
            { x: representative.p.x, y: representative.p.y + 24 },
          ]
        : [{ x: representative.p.x, y: representative.p.y }]
    );
    return dropOverlappingLabels(capped, CITY_LABEL_MIN_GAP_PX, reservedPoints);
  }, [eligibleCityPoints, boundaryView, boundaryRadius, svgWidth, svgHeight, pinGroups, labeledPinIds]);

  const tooltipLayout = useMemo(() => {
    if (!selectedPin) return null;
    const hasPhoto = !!selectedPin.r.person.photos?.[0];
    const height = TOOLTIP_HEIGHT_ESTIMATE + (hasPhoto ? TOOLTIP_PHOTO_SIZE + 8 : 0);
    const pinX = cx + selectedPin.p.x;
    const pinY = cy + selectedPin.p.y;
    const left = clamp(pinX - TOOLTIP_WIDTH / 2, 4, svgWidth - TOOLTIP_WIDTH - 4);
    const fitsAbove = pinY - height - TOOLTIP_GAP >= 4;
    const top = fitsAbove ? pinY - height - TOOLTIP_GAP : pinY + TOOLTIP_GAP;
    return { left, top, width: TOOLTIP_WIDTH, height, personId: selectedPin.r.person.id };
  }, [selectedPin, cx, cy, svgWidth]);
  tooltipRectRef.current = tooltipLayout;

  const visibleLines = useMemo(
    () =>
      lineageLines
        .map((line) => ({
          line,
          from: project(line.from.lat, line.from.lon, rotation, radius),
          to: project(line.to.lat, line.to.lon, rotation, radius),
        }))
        .filter((x) => x.from.visible && x.to.visible),
    [lineageLines, rotation, radius]
  );

  const generationChips: (number | typeof ALL_GENERATIONS)[] = [
    ALL_GENERATIONS,
    ...Array.from({ length: maxGeneration + 1 }, (_, i) => i),
  ];

  return (
    <SafeAreaView style={styles.safe}>
      {resolvedAll.length === 0 ? (
        <>
          <View style={styles.header}>
            <Text style={styles.title}>Your Origin</Text>
          </View>
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No birthplaces to show yet</Text>
            <Text style={styles.empty}>
              Add a birth country (and state, for the US) to family members to see them on the globe.
            </Text>
          </View>
        </>
      ) : (
        <View
          style={styles.globeWrap}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setContainerSize({ width, height });
          }}
        >
          <View ref={containerRef} style={{ width: svgWidth, height: svgHeight }} {...panResponder.panHandlers}>
            <Svg ref={svgRef} width={svgWidth} height={svgHeight}>
              <Defs>
                <RadialGradient id="ocean" cx="35%" cy="30%" r="75%">
                  <Stop offset="0%" stopColor={colors.globeOceanStart} />
                  <Stop offset="100%" stopColor={colors.globeOceanEnd} />
                </RadialGradient>
              </Defs>
              <Circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="url(#ocean)"
                stroke={colors.globeBorder}
                strokeWidth={1.5}
              />
              {graticule.map((segment, i) => (
                <Polyline
                  key={i}
                  points={segment.map((p) => `${cx + p.x},${cy + p.y}`).join(' ')}
                  stroke={colors.globeGrid}
                  strokeWidth={0.75}
                  strokeOpacity={0.45}
                  fill="none"
                />
              ))}
              {countryRings.map((ring) => (
                <Polygon
                  key={ring.key}
                  points={ring.points.map((p) => `${cx + p.x},${cy + p.y}`).join(' ')}
                  fill={colors.globeLand}
                  stroke={colors.globeCountryBorder}
                  strokeWidth={1.25}
                />
              ))}
              {stateRings.map((ring) => (
                <Polygon
                  key={ring.key}
                  points={ring.points.map((p) => `${cx + p.x},${cy + p.y}`).join(' ')}
                  fill="none"
                  stroke={colors.globeStateBorder}
                  strokeWidth={0.85}
                />
              ))}
              {waterLabels.map((label) => (
                <LabelText key={label.name} label={label} cx={cx} cy={cy} colors={colors} size={11} italic />
              ))}
              {countryLabels.map((label) => (
                <LabelText key={label.name} label={label} cx={cx} cy={cy} colors={colors} size={9} />
              ))}
              {stateLabels.map((label) => (
                <LabelText key={label.name} label={label} cx={cx} cy={cy} colors={colors} size={7.5} />
              ))}
              {cityLabels.map((label, i) => (
                // City names aren't unique (multiple states have their own
                // Charleston/Portland/etc.) — index into the label prop's
                // own name to keep the key unique.
                <LabelText
                  key={`${label.name}-${i}`}
                  label={label}
                  cx={cx}
                  cy={cy}
                  colors={colors}
                  size={cityLabelFontSize(label.popTier, boundaryView.scale)}
                />
              ))}
              {visibleLines.map(({ line, from, to }) => (
                <React.Fragment key={line.id}>
                  {line.longDistance && (
                    <>
                      {/* A wide halo behind the long-distance line/arrowhead
                         so it stays readable over graticule lines, land, and
                         water alike instead of blending in. */}
                      <Line
                        x1={cx + from.x}
                        y1={cy + from.y}
                        x2={cx + to.x}
                        y2={cy + to.y}
                        stroke={colors.globeLabelHalo}
                        strokeWidth={5.5}
                        strokeOpacity={0.9}
                        strokeLinecap="round"
                      />
                      <Polygon
                        points={arrowheadPoints(cx + from.x, cy + from.y, cx + to.x, cy + to.y, 13)}
                        fill={colors.globeLabelHalo}
                        opacity={0.9}
                      />
                    </>
                  )}
                  <Line
                    x1={cx + from.x}
                    y1={cy + from.y}
                    x2={cx + to.x}
                    y2={cy + to.y}
                    stroke={colors.lineageLine}
                    strokeWidth={line.longDistance ? 2.5 : 1.5}
                    strokeOpacity={line.longDistance ? 1 : 0.7}
                    strokeLinecap="round"
                  />
                  {line.longDistance && (
                    <Polygon
                      points={arrowheadPoints(cx + from.x, cy + from.y, cx + to.x, cy + to.y, 11)}
                      fill={colors.lineageLine}
                    />
                  )}
                </React.Fragment>
              ))}
              {pinGroups.map(({ key, representative, members }) => {
                const { r, p } = representative;
                const px = cx + p.x;
                const py = cy + p.y;
                const birthYear = formatYear(r.person.birthDate);
                const isSelected = r.person.id === selectedPinId || key === selectedGroupKey;
                return (
                  <React.Fragment key={key}>
                    <Circle
                      cx={px}
                      cy={py}
                      r={isSelected ? 8 : 6}
                      fill={colorForGeneration(r.generation)}
                      stroke={colors.surface}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    {members.length > 1 && (
                      <>
                        <Circle
                          cx={px + 6}
                          cy={py - 6}
                          r={6}
                          fill={colors.globeLabelHalo}
                          stroke={colors.surface}
                          strokeWidth={1}
                        />
                        <SvgText
                          x={px + 6}
                          y={py - 6}
                          fontSize={7.5}
                          fontWeight="bold"
                          fill={colors.globeLabelText}
                          textAnchor="middle"
                          alignmentBaseline="central"
                        >
                          {members.length}
                        </SvgText>
                      </>
                    )}
                    {labeledPinIds.has(key) && (
                      <>
                        <SvgText
                          x={px}
                          y={py + 15}
                          fontSize={7}
                          fontWeight="bold"
                          fill="none"
                          stroke={colors.globeLabelHalo}
                          strokeWidth={2}
                          textAnchor="middle"
                          opacity={0.85}
                        >
                          {fullName(r.person)}
                        </SvgText>
                        <SvgText
                          x={px}
                          y={py + 15}
                          fontSize={7}
                          fontWeight="bold"
                          fill={colors.globeLabelText}
                          textAnchor="middle"
                        >
                          {fullName(r.person)}
                        </SvgText>
                        {birthYear && (
                          <>
                            <SvgText
                              x={px}
                              y={py + 24}
                              fontSize={6.5}
                              fill="none"
                              stroke={colors.globeLabelHalo}
                              strokeWidth={2}
                              textAnchor="middle"
                              opacity={0.85}
                            >
                              {birthYear}
                            </SvgText>
                            <SvgText x={px} y={py + 24} fontSize={6.5} fill={colors.globeLabelText} textAnchor="middle">
                              {birthYear}
                            </SvgText>
                          </>
                        )}
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </Svg>

            {selectedPin && tooltipLayout && (
              <View
                style={[
                  styles.tooltip,
                  { left: tooltipLayout.left, top: tooltipLayout.top, width: tooltipLayout.width },
                ]}
                pointerEvents="none"
              >
                {!!selectedPin.r.person.photos?.[0] && (
                  <Image source={{ uri: selectedPin.r.person.photos[0] }} style={styles.tooltipPhoto} />
                )}
                <Text style={styles.tooltipName} numberOfLines={1}>
                  {fullName(selectedPin.r.person)}
                </Text>
                <Text style={styles.tooltipMeta}>{lifespanLabel(selectedPin.r.person)}</Text>
                {!!birthplaceLabel(selectedPin.r.person) && (
                  <Text style={styles.tooltipMeta} numberOfLines={2}>
                    {birthplaceLabel(selectedPin.r.person)}
                  </Text>
                )}
                <Text style={styles.tooltipLink}>View Details ›</Text>
              </View>
            )}
          </View>

          {/* More than one person born in the same place taps into this
             list instead of the single-person tooltip above. */}
          <AppModal visible={!!selectedGroup} transparent onRequestClose={() => setSelectedGroupKey(null)}>
            <Pressable style={styles.groupBackdrop} onPress={() => setSelectedGroupKey(null)}>
              <Pressable style={styles.groupCard} onPress={() => {}}>
                <Text style={styles.groupTitle}>
                  {selectedGroup?.members.length} people born {selectedGroupPlace ? `in ${selectedGroupPlace}` : 'here'}
                </Text>
                <ScrollView style={styles.groupList}>
                  {selectedGroup?.members.map(({ r }) => (
                    <Pressable
                      key={r.person.id}
                      style={styles.groupRow}
                      onPress={() => {
                        setSelectedGroupKey(null);
                        navigation.navigate('PersonDetail', { personId: r.person.id });
                      }}
                    >
                      {!!r.person.photos?.[0] && (
                        <Image source={{ uri: r.person.photos[0] }} style={styles.groupRowPhoto} />
                      )}
                      <View style={styles.groupRowText}>
                        <Text style={styles.groupRowName} numberOfLines={1}>
                          {fullName(r.person)}
                        </Text>
                        <Text style={styles.groupRowMeta} numberOfLines={1}>
                          {lifespanLabel(r.person)}
                        </Text>
                      </View>
                      <Text style={styles.groupRowChevron}>›</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Pressable style={styles.groupCloseButton} onPress={() => setSelectedGroupKey(null)}>
                  <Text style={styles.groupCloseText}>Close</Text>
                </Pressable>
              </Pressable>
            </Pressable>
          </AppModal>

          {/* Floating over the globe instead of stacked above it, so the
             globe itself gets the full tab instead of losing space to a
             header/filter row. */}
          <View style={styles.topOverlay} pointerEvents="box-none">
            <View style={styles.topBar} pointerEvents="none">
              <Text style={styles.title}>Your Origin</Text>
              <Text style={styles.subtitle}>
                {visiblePeople.length}/{resolvedAll.length}
              </Text>
            </View>
            <Pressable style={styles.shareButton} onPress={handleShare} disabled={sharing}>
              <Text style={styles.shareButtonIcon}>{sharing ? '…' : '📤'}</Text>
              <Text style={styles.shareButtonText}>Share</Text>
            </Pressable>
            {maxGeneration > 0 && (Platform.OS === 'web' || nativeFiltersVisible) && (
              <FlatList
                horizontal
                data={generationChips}
                keyExtractor={(item) => String(item)}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
                renderItem={({ item }) => {
                  const range =
                    item === ALL_GENERATIONS ? undefined : generationYearRange(people, generations, item);
                  return (
                    <Pressable
                      style={[styles.chip, selectedGeneration === item && styles.chipActive]}
                      onPress={() => setSelectedGeneration(item)}
                    >
                      {item !== ALL_GENERATIONS && (
                        <View style={[styles.chipDot, { backgroundColor: colorForGeneration(item) }]} />
                      )}
                      <Text style={[styles.chipText, selectedGeneration === item && styles.chipTextActive]}>
                        {item === ALL_GENERATIONS ? 'All' : `G${item}`}
                        {range ? ` · ${range}` : ''}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            )}
          </View>

          <View style={styles.hintRow} pointerEvents="none">
            <Text style={styles.hint} numberOfLines={1}>
              Drag to rotate · Zoom to explore · Tap a pin for info
              {maxGeneration > 0 && Platform.OS !== 'web'
                ? ` · Hold to ${nativeFiltersVisible ? 'hide' : 'show'} filters`
                : ''}
            </Text>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

function LabelText({
  label,
  cx,
  cy,
  colors,
  size,
  italic,
}: {
  label: { name: string; x: number; y: number };
  cx: number;
  cy: number;
  colors: ThemeColors;
  size: number;
  italic?: boolean;
}) {
  const x = cx + label.x;
  const y = cy + label.y;
  const fontStyle = italic ? 'italic' : 'normal';
  return (
    <>
      <SvgText
        x={x}
        y={y}
        fontSize={size}
        fontStyle={fontStyle}
        fill="none"
        stroke={colors.globeLabelHalo}
        strokeWidth={2.5}
        textAnchor="middle"
        opacity={0.85}
      >
        {label.name}
      </SvgText>
      <SvgText
        x={x}
        y={y}
        fontSize={size}
        fontStyle={fontStyle}
        fill={colors.globeLabelText}
        textAnchor="middle"
      >
        {label.name}
      </SvgText>
    </>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingTop: 6,
      paddingBottom: 2,
    },
    title: { fontSize: 28, fontWeight: '700', color: colors.text },
    subtitle: { fontSize: 11, color: colors.textSecondary },
    topOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
    shareButton: {
      position: 'absolute',
      top: 4,
      right: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 34,
      paddingHorizontal: 12,
      borderRadius: 17,
      backgroundColor: `${colors.background}CC`,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    shareButtonIcon: { fontSize: 15 },
    shareButtonText: { fontSize: 13, fontWeight: '600', color: colors.text },
    topBar: {
      flexDirection: 'row',
      alignItems: 'baseline',
      alignSelf: 'flex-start',
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 2,
      marginTop: 4,
      marginLeft: 8,
      borderRadius: 8,
      backgroundColor: `${colors.background}CC`,
    },
    chipRow: { paddingHorizontal: 8, paddingTop: 4, gap: 6 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 11,
      backgroundColor: `${colors.surfaceAlt}E6`,
      marginRight: 6,
    },
    chipDot: { width: 7, height: 7, borderRadius: 3.5, marginRight: 4 },
    chipActive: { backgroundColor: colors.primary },
    chipText: { fontSize: 10, fontWeight: '600', color: colors.text },
    chipTextActive: { color: colors.primaryText },
    globeWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', position: 'relative' },
    tooltip: {
      position: 'absolute',
      zIndex: 20,
      backgroundColor: `${colors.surface}F2`,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    tooltipPhoto: {
      width: TOOLTIP_PHOTO_SIZE,
      height: TOOLTIP_PHOTO_SIZE,
      borderRadius: TOOLTIP_PHOTO_SIZE / 2,
      alignSelf: 'center',
      marginBottom: 6,
      backgroundColor: colors.surfaceAlt,
    },
    tooltipName: { fontSize: 12, fontWeight: '700', color: colors.text },
    tooltipMeta: { fontSize: 10, color: colors.textSecondary, marginTop: 1 },
    tooltipLink: { fontSize: 10, fontWeight: '700', color: colors.primary, marginTop: 3 },
    groupBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.4)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    groupCard: {
      width: '100%',
      maxWidth: 340,
      maxHeight: '70%',
      backgroundColor: colors.surface,
      borderRadius: 14,
      padding: 16,
    },
    groupTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 },
    groupList: { flexGrow: 0 },
    groupRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: 10,
    },
    groupRowPhoto: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt },
    groupRowText: { flex: 1 },
    groupRowName: { fontSize: 14, fontWeight: '600', color: colors.text },
    groupRowMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
    groupRowChevron: { fontSize: 16, color: colors.textSecondary },
    groupCloseButton: { alignSelf: 'center', marginTop: 14, paddingHorizontal: 16, paddingVertical: 8 },
    groupCloseText: { fontSize: 14, fontWeight: '600', color: colors.primary },
    hintRow: { position: 'absolute', bottom: 4, left: 0, right: 0 },
    hint: { fontSize: 10, color: colors.textSecondary, textAlign: 'center' },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 6, color: colors.text },
    empty: { color: colors.textSecondary, textAlign: 'center' },
  });
}
