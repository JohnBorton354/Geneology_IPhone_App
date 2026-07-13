import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  PanResponder,
  Platform,
  Pressable,
  FlatList,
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
import {
  COUNTRY_LABEL_POINTS,
  US_STATE_LABEL_POINTS,
  CITY_LABEL_POINTS,
} from '../data/geoCentroids';
import { OCEAN_LABELS, LAKE_LABELS } from '../data/oceanLabels';
import { project, graticuleSegments, Rotation } from '../utils/orthographic';
import { projectRegions, projectLabels, computeRegionAreas, dropOverlappingLabels, Region } from '../utils/boundaries';
import { computeGenerations } from '../utils/treeLayout';
import { resolveGlobePeople, computeLineageLines, ResolvedPerson } from '../utils/globeData';
import { generationYearRange, formatYear } from '../utils/date';
import { Person } from '../types/person';
import countryBoundariesData from '../data/countryBoundaries.json';
import usStateBoundariesData from '../data/usStateBoundaries.json';

const COUNTRY_BOUNDARIES = countryBoundariesData as Region[];
const US_STATE_BOUNDARIES = usStateBoundariesData as Region[];

type Props = TabScreenProps<'Map'>;

const DEG2RAD = Math.PI / 180;
const MIN_SCALE = 0.6;
// High enough that a single US state can be zoomed in to fill a third of
// the view (the threshold for showing its cities) even for smaller states.
const MAX_SCALE = 60;
const MAX_PHI = 80 * DEG2RAD;
const ROTATE_SENSITIVITY = 0.006;
const ALL_GENERATIONS = 'all';

const SHOW_STATE_BORDERS_SCALE = 1.6;
const SHOW_COUNTRY_LABELS_SCALE = 1.2;
// Cities are the finest-grained label, so they only appear once you're
// zoomed in noticeably closer than states — a town label crammed onto a
// whole-country view would be more clutter than help.
const SHOW_CITY_LABELS_SCALE = 3.5;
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

function clamp(value: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, value));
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
const TOOLTIP_GAP = 10;

function fullName(p: Person): string {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

function lifespanLabel(p: Person): string {
  const birth = formatYear(p.birthDate);
  const death = formatYear(p.deathDate);
  if (birth && death) return `${birth}–${death}`;
  if (birth) return `b. ${birth}`;
  if (death) return `d. ${death}`;
  return 'Dates unknown';
}

function birthplaceLabel(p: Person): string | undefined {
  const parts = [p.birthCity, p.birthState, p.birthCountry].filter(Boolean);
  return parts.length ? parts.join(', ') : undefined;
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

  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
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
  const pinsRef = useRef<{ r: ResolvedPerson; p: { x: number; y: number } }[]>([]);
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
                let nearestId: string | null = null;
                let bestDist = PIN_HIT_RADIUS;
                for (const { r, p } of pinsRef.current) {
                  const d = Math.hypot(touch.locationX - (cx + p.x), touch.locationY - (cy + p.y));
                  if (d <= bestDist) {
                    bestDist = d;
                    nearestId = r.person.id;
                  }
                }
                // Tapping a pin opens its tooltip (tapping empty globe
                // space dismisses it) rather than jumping straight to the
                // detail screen, so you can skim several birthplaces
                // without losing your place on the globe.
                setSelectedPinId(nearestId);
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
  // A city only gets a label once the STATE it's in occupies at least a
  // third of the view — not a flat zoom threshold — so it only shows up
  // once you've zoomed in close enough to a specific state to have room
  // for town-level detail there. Cities outside a tracked US state (no
  // state to measure) fall back to a flat zoom threshold instead.
  const eligibleCityPoints = useMemo(() => {
    const viewportArea = globeDiameterBasis * globeDiameterBasis;
    return CITY_LABEL_POINTS.filter((c) =>
      c.state ? (stateAreas.get(c.state) ?? 0) >= viewportArea / 3 : boundaryView.scale >= SHOW_CITY_LABELS_SCALE
    );
  }, [stateAreas, globeDiameterBasis, boundaryView.scale]);
  const cityLabels = useMemo(
    () =>
      dropOverlappingLabels(
        projectLabels(eligibleCityPoints, boundaryView.rotation, boundaryRadius),
        CITY_LABEL_MIN_GAP_PX
      ),
    [eligibleCityPoints, boundaryView, boundaryRadius]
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
  const selectedPin = pins.find(({ r }) => r.person.id === selectedPinId);

  const tooltipLayout = useMemo(() => {
    if (!selectedPin) return null;
    const pinX = cx + selectedPin.p.x;
    const pinY = cy + selectedPin.p.y;
    const left = clamp(pinX - TOOLTIP_WIDTH / 2, 4, svgWidth - TOOLTIP_WIDTH - 4);
    const fitsAbove = pinY - TOOLTIP_HEIGHT_ESTIMATE - TOOLTIP_GAP >= 4;
    const top = fitsAbove ? pinY - TOOLTIP_HEIGHT_ESTIMATE - TOOLTIP_GAP : pinY + TOOLTIP_GAP;
    return { left, top, width: TOOLTIP_WIDTH, height: TOOLTIP_HEIGHT_ESTIMATE, personId: selectedPin.r.person.id };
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
            <Text style={styles.title}>Birthplaces</Text>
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
            <Svg width={svgWidth} height={svgHeight}>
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
                  strokeWidth={0.75}
                />
              ))}
              {stateRings.map((ring) => (
                <Polygon
                  key={ring.key}
                  points={ring.points.map((p) => `${cx + p.x},${cy + p.y}`).join(' ')}
                  fill="none"
                  stroke={colors.globeStateBorder}
                  strokeWidth={0.5}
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
                <LabelText key={`${label.name}-${i}`} label={label} cx={cx} cy={cy} colors={colors} size={6.5} />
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
              {pins.map(({ r, p }) => (
                <Circle
                  key={r.person.id}
                  cx={cx + p.x}
                  cy={cy + p.y}
                  r={r.person.id === selectedPinId ? 8 : 6}
                  fill={colorForGeneration(r.generation)}
                  stroke={colors.surface}
                  strokeWidth={r.person.id === selectedPinId ? 2.5 : 1.5}
                />
              ))}
            </Svg>

            {selectedPin && tooltipLayout && (
              <View
                style={[
                  styles.tooltip,
                  { left: tooltipLayout.left, top: tooltipLayout.top, width: tooltipLayout.width },
                ]}
                pointerEvents="none"
              >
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

          {/* Floating over the globe instead of stacked above it, so the
             globe itself gets the full tab instead of losing space to a
             header/filter row. */}
          <View style={styles.topOverlay} pointerEvents="box-none">
            <View style={styles.topBar} pointerEvents="none">
              <Text style={styles.title}>Birthplaces</Text>
              <Text style={styles.subtitle}>
                {visiblePeople.length}/{resolvedAll.length}
              </Text>
            </View>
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
    title: { fontSize: 17, fontWeight: '700', color: colors.text },
    subtitle: { fontSize: 11, color: colors.textSecondary },
    topOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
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
    tooltipName: { fontSize: 12, fontWeight: '700', color: colors.text },
    tooltipMeta: { fontSize: 10, color: colors.textSecondary, marginTop: 1 },
    tooltipLink: { fontSize: 10, fontWeight: '700', color: colors.primary, marginTop: 3 },
    hintRow: { position: 'absolute', bottom: 4, left: 0, right: 0 },
    hint: { fontSize: 10, color: colors.textSecondary, textAlign: 'center' },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 6, color: colors.text },
    empty: { color: colors.textSecondary, textAlign: 'center' },
  });
}
