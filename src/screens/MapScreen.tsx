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
import { ThemeColors } from '../theme/colors';
import {
  COUNTRY_LABEL_POINTS,
  US_STATE_LABEL_POINTS,
} from '../data/geoCentroids';
import { OCEAN_LABELS, LAKE_LABELS } from '../data/oceanLabels';
import { project, graticuleSegments, Rotation } from '../utils/orthographic';
import { projectRegions, projectLabels, computeRegionAreaFractions, Region } from '../utils/boundaries';
import { computeGenerations } from '../utils/treeLayout';
import { resolveGlobePeople, computeLineageLines, ResolvedPerson } from '../utils/globeData';
import { generationYearRange } from '../utils/date';
import countryBoundariesData from '../data/countryBoundaries.json';
import usStateBoundariesData from '../data/usStateBoundaries.json';

const COUNTRY_BOUNDARIES = countryBoundariesData as Region[];
const US_STATE_BOUNDARIES = usStateBoundariesData as Region[];

type Props = TabScreenProps<'Map'>;

const DEG2RAD = Math.PI / 180;
const MIN_SCALE = 0.6;
const MAX_SCALE = 10;
const MAX_PHI = 80 * DEG2RAD;
const ROTATE_SENSITIVITY = 0.006;
const ALL_GENERATIONS = 'all';

const SHOW_STATE_BORDERS_SCALE = 1.6;
const SHOW_COUNTRY_LABELS_SCALE = 1.2;
const SHOW_OCEAN_LABELS_MAX_SCALE = 1.2;
const BOUNDARY_THROTTLE_MS = 80;
/** A state only gets a label once its own on-screen area is at least this
 *  fraction of the globe's visible circle — a tiny state zoomed way out
 *  doesn't get a name crammed onto it just because *some* state does. */
const STATE_LABEL_MIN_AREA_FRACTION = 0.012;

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
const PIN_HIT_RADIUS = 14;

export default function MapScreen({ navigation }: Props) {
  const { people } = usePeople();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width: windowWidth } = useWindowDimensions();
  // Measured from the actual on-screen space below the header/chips, so the
  // globe fills as much of the tab as is available rather than a fixed cap.
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const size =
    containerSize.width > 0 && containerSize.height > 0
      ? Math.min(containerSize.width, containerSize.height) - 8
      : Math.min(windowWidth - 32, 420);
  const cx = size / 2;
  const cy = size / 2;
  const baseRadius = size / 2 - 14;

  const [selectedGeneration, setSelectedGeneration] = useState<number | typeof ALL_GENERATIONS>(
    ALL_GENERATIONS
  );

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
              // Subtracting (not adding) makes the globe surface track the
              // finger directly, like dragging a photo rather than a knob.
              rotationRef.current = {
                lambda: rotationRef.current.lambda - dx * ROTATE_SENSITIVITY,
                phi: clamp(rotationRef.current.phi + dy * ROTATE_SENSITIVITY, -MAX_PHI, MAX_PHI),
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
              if (nearestId) {
                navigateRef.current('PersonDetail', { personId: nearestId });
              }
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

  const countryLabels = useMemo(
    () =>
      scale >= SHOW_COUNTRY_LABELS_SCALE
        ? projectLabels(COUNTRY_LABEL_POINTS, rotation, radius)
        : [],
    [rotation, radius, scale]
  );
  const stateAreaFractions = useMemo(
    () => computeRegionAreaFractions(stateRings, Math.PI * boundaryRadius * boundaryRadius),
    [stateRings, boundaryRadius]
  );
  const stateLabels = useMemo(
    () =>
      projectLabels(US_STATE_LABEL_POINTS, rotation, radius).filter(
        (label) => (stateAreaFractions.get(label.name) ?? 0) >= STATE_LABEL_MIN_AREA_FRACTION
      ),
    [rotation, radius, stateAreaFractions]
  );
  const waterLabels = useMemo(
    () =>
      scale <= SHOW_OCEAN_LABELS_MAX_SCALE
        ? [...projectLabels(OCEAN_LABELS, rotation, radius), ...projectLabels(LAKE_LABELS, rotation, radius)]
        : [],
    [rotation, radius, scale]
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
      <View style={styles.header}>
        <Text style={styles.title}>Birthplaces</Text>
        <Text style={styles.subtitle}>
          {visiblePeople.length}/{resolvedAll.length} shown
        </Text>
      </View>

      {maxGeneration > 0 && (
        <FlatList
          horizontal
          data={generationChips}
          keyExtractor={(item) => String(item)}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          renderItem={({ item }) => {
            const range = item === ALL_GENERATIONS ? undefined : generationYearRange(people, generations, item);
            return (
              <Pressable
                style={[styles.chip, selectedGeneration === item && styles.chipActive]}
                onPress={() => setSelectedGeneration(item)}
              >
                <Text style={[styles.chipText, selectedGeneration === item && styles.chipTextActive]}>
                  {item === ALL_GENERATIONS ? 'All' : `G${item}`}
                  {range ? ` · ${range}` : ''}
                </Text>
              </Pressable>
            );
          }}
        />
      )}

      {resolvedAll.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No birthplaces to show yet</Text>
          <Text style={styles.empty}>
            Add a birth country (and state, for the US) to family members to see them on the globe.
          </Text>
        </View>
      ) : (
        <>
        <View
          style={styles.globeWrap}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setContainerSize({ width, height });
          }}
        >
          <View ref={containerRef} style={{ width: size, height: size }} {...panResponder.panHandlers}>
            <Svg width={size} height={size}>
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
              {visibleLines.map(({ line, from, to }) => (
                <React.Fragment key={line.id}>
                  <Line
                    x1={cx + from.x}
                    y1={cy + from.y}
                    x2={cx + to.x}
                    y2={cy + to.y}
                    stroke={colors.lineageLine}
                    strokeWidth={line.longDistance ? 2.5 : 1.5}
                    strokeOpacity={line.longDistance ? 0.95 : 0.7}
                  />
                  {line.longDistance && (
                    <Polygon
                      points={arrowheadPoints(cx + from.x, cy + from.y, cx + to.x, cy + to.y, 8)}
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
                  r={6}
                  fill={colors.pin}
                  stroke={colors.surface}
                  strokeWidth={1.5}
                />
              ))}
            </Svg>
          </View>
        </View>
        <View style={styles.hintRow}>
          <Text style={styles.hint} numberOfLines={1}>
            Drag to rotate · Zoom to explore · Arrows = 250+ mi moves
          </Text>
        </View>
        </>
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
    chipRow: { paddingHorizontal: 12, paddingVertical: 4, gap: 6 },
    chip: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 11,
      backgroundColor: colors.surfaceAlt,
      marginRight: 6,
    },
    chipActive: { backgroundColor: colors.primary },
    chipText: { fontSize: 10, fontWeight: '600', color: colors.text },
    chipTextActive: { color: colors.primaryText },
    globeWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    hintRow: { paddingBottom: 4 },
    hint: { fontSize: 10, color: colors.textSecondary, textAlign: 'center' },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 6, color: colors.text },
    empty: { color: colors.textSecondary, textAlign: 'center' },
  });
}
