import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  PanResponder,
  Platform,
  GestureResponderEvent,
} from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import type { TabScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { useTreeSettings } from '../storage/TreeSettingsContext';
import { buildTreeLayout } from '../utils/treeLayout';
import { formatTreeName } from '../utils/treeName';
import { formatYear } from '../utils/date';

type Props = TabScreenProps<'FamilyTree'>;

// Compact enough that at least 8 nodes fit across a phone-width screen at 1x zoom.
const COMPACT_NODE_WIDTH = 40;
const COMPACT_NODE_HEIGHT = 40;
const COMPACT_COLUMN_GAP = 4;
const COMPACT_ROW_GAP = 50;
const COMPACT_PADDING = 16;

const MIN_SCALE = 0.4;
const MAX_SCALE = 4;
const TAP_MAX_DISTANCE = 10;
const TAP_MAX_DURATION_MS = 500;

function clamp(value: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, value));
}

export default function FamilyTreeScreen({ navigation }: Props) {
  const { people, loading } = usePeople();
  const { colors } = useTheme();
  const { nameStyle } = useTreeSettings();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const layout = useMemo(
    () =>
      buildTreeLayout(people, {
        nodeWidth: COMPACT_NODE_WIDTH,
        nodeHeight: COMPACT_NODE_HEIGHT,
        columnGap: COMPACT_COLUMN_GAP,
        rowGap: COMPACT_ROW_GAP,
        padding: COMPACT_PADDING,
      }),
    [people]
  );

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const scaleRef = useRef(1);
  const [scale, setScale] = useState(1);
  const translateRef = useRef({ x: 0, y: 0 });
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const lastPanRef = useRef<{ x: number; y: number } | null>(null);
  const lastPinchDistRef = useRef<number | null>(null);
  const gestureStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const nodeRectsRef = useRef<{ id: string; x: number; y: number; w: number; h: number }[]>([]);
  const navigateRef = useRef(navigation.navigate);
  navigateRef.current = navigation.navigate;

  const nodeRects = useMemo(
    () =>
      layout.nodes.map((n) => ({
        id: n.person.id,
        x: translate.x + n.x * scale,
        y: translate.y + n.y * scale,
        w: layout.nodeWidth * scale,
        h: layout.nodeHeight * scale,
      })),
    [layout, translate, scale]
  );
  nodeRectsRef.current = nodeRects;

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
            }
            lastPinchDistRef.current = dist;
            lastPanRef.current = null;
          } else if (touches.length === 1) {
            const t = touches[0];
            if (lastPanRef.current) {
              const dx = t.pageX - lastPanRef.current.x;
              const dy = t.pageY - lastPanRef.current.y;
              translateRef.current = { x: translateRef.current.x + dx, y: translateRef.current.y + dy };
              setTranslate(translateRef.current);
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
              const hit = nodeRectsRef.current.find(
                (r) =>
                  touch.locationX >= r.x &&
                  touch.locationX <= r.x + r.w &&
                  touch.locationY >= r.y &&
                  touch.locationY <= r.y + r.h
              );
              if (hit) navigateRef.current('PersonDetail', { personId: hit.id });
            }
          }
          gestureStartRef.current = null;
          lastPanRef.current = null;
          lastPinchDistRef.current = null;
        },
        onPanResponderTerminate: () => {
          gestureStartRef.current = null;
          lastPanRef.current = null;
          lastPinchDistRef.current = null;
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
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.empty}>Loading…</Text>
      </SafeAreaView>
    );
  }

  if (people.length === 0) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No family tree yet</Text>
          <Text style={styles.empty}>Add family members from the List tab to see the tree here.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const nameFontSize = clamp(8 * scale, 6, 20);
  const subFontSize = clamp(6 * scale, 5, 15);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Family Tree</Text>
        <View style={styles.legend}>
          <LegendItem color={colors.primary} label="Parent" colors={colors} />
          <LegendItem color={colors.lineageLine} label="Spouse" dashed colors={colors} />
          <LegendItem color={colors.pin} label="Sibling" colors={colors} />
          <LegendItem color={colors.textSecondary} label="1st Cousin" dashed colors={colors} />
        </View>
      </View>

      <View
        style={styles.canvasWrap}
        onLayout={(e) => setContainerSize(e.nativeEvent.layout)}
      >
        <View
          ref={containerRef}
          style={{ width: containerSize.width, height: containerSize.height, overflow: 'hidden' }}
          {...panResponder.panHandlers}
        >
          <Svg width={containerSize.width} height={containerSize.height}>
            {layout.edges.map((edge) => (
              <Line
                key={edge.id}
                x1={translate.x + edge.x1 * scale}
                y1={translate.y + edge.y1 * scale}
                x2={translate.x + edge.x2 * scale}
                y2={translate.y + edge.y2 * scale}
                stroke={edge.kind === 'spouse' ? colors.lineageLine : colors.primary}
                strokeWidth={edge.kind === 'spouse' ? 1.5 : 1.5}
                strokeDasharray={edge.kind === 'spouse' ? '4,4' : undefined}
              />
            ))}
            {layout.brackets.map((b) => (
              <Line
                key={b.id}
                x1={translate.x + b.x1 * scale}
                y1={translate.y + b.y * scale}
                x2={translate.x + b.x2 * scale}
                y2={translate.y + b.y * scale}
                stroke={b.kind === 'sibling' ? colors.pin : colors.textSecondary}
                strokeWidth={1.25}
                strokeDasharray={b.kind === 'cousin' ? '3,3' : undefined}
              />
            ))}
            {layout.nodes.map(({ person, x, y }) => {
              const nx = translate.x + x * scale;
              const ny = translate.y + y * scale;
              const nw = layout.nodeWidth * scale;
              const nh = layout.nodeHeight * scale;
              return (
                <React.Fragment key={person.id}>
                  <Rect
                    x={nx}
                    y={ny}
                    width={nw}
                    height={nh}
                    rx={4}
                    fill={colors.surface}
                    stroke={colors.border}
                    strokeWidth={1}
                  />
                  <SvgText
                    x={nx + nw / 2}
                    y={ny + nh / 2 - 2}
                    fontSize={nameFontSize}
                    fontWeight="bold"
                    fill={colors.text}
                    textAnchor="middle"
                  >
                    {formatTreeName(person, nameStyle)}
                  </SvgText>
                  <SvgText
                    x={nx + nw / 2}
                    y={ny + nh / 2 + subFontSize + 2}
                    fontSize={subFontSize}
                    fill={colors.textSecondary}
                    textAnchor="middle"
                  >
                    {formatYear(person.birthDate) ?? '—'}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        </View>
      </View>
      <Text style={styles.hint}>Drag to pan · Pinch or scroll to zoom · Tap a person for full details</Text>
    </SafeAreaView>
  );
}

function LegendItem({
  color,
  label,
  dashed,
  colors,
}: {
  color: string;
  label: string;
  dashed?: boolean;
  colors: ThemeColors;
}) {
  const styles = makeStyles(colors);
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color, opacity: dashed ? 0.6 : 1 }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
    title: { fontSize: 17, fontWeight: '700', color: colors.text },
    legend: { flexDirection: 'row', marginTop: 4, gap: 10, flexWrap: 'wrap' },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    legendSwatch: { width: 10, height: 2.5, borderRadius: 2 },
    legendText: { fontSize: 9, color: colors.textSecondary },
    canvasWrap: { flex: 1 },
    hint: { fontSize: 10, color: colors.textSecondary, textAlign: 'center', paddingVertical: 4 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 6, color: colors.text },
    empty: { color: colors.textSecondary, textAlign: 'center', marginTop: 24 },
  });
}
