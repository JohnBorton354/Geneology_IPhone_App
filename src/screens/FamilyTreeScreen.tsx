import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  PanResponder,
  Platform,
  Pressable,
  GestureResponderEvent,
} from 'react-native';
import Svg, { Line, Rect, Path, Polygon, Circle, Text as SvgText } from 'react-native-svg';
import type { TabScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { useTreeSettings } from '../storage/TreeSettingsContext';
import { buildTreeLayout, computeFocusedPeopleIds } from '../utils/treeLayout';
import { formatTreeName } from '../utils/treeName';
import { formatYear, parseIsoDate } from '../utils/date';
import { fullNameWithSuffix } from '../utils/personName';
import { Gender, Person } from '../types/person';
import AppModal from '../components/AppModal';
import { useForest } from '../storage/ForestContext';

type Props = TabScreenProps<'FamilyTree'>;

// Compact enough that at least 7-8 nodes fit across a phone-width screen at 1x zoom.
const COMPACT_NODE_WIDTH = 46;
const COMPACT_NODE_HEIGHT = 46;
const COMPACT_COLUMN_GAP = 4;
const COMPACT_ROW_GAP = 56;
const COMPACT_PADDING = 16;

const MIN_SCALE = 0.4;
const MAX_SCALE = 4;
const TAP_MAX_DISTANCE = 10;
// A press held at least this long focuses the tree on that person's
// immediate family instead of opening their detail screen — deliberately a
// full second (not the shorter ~300-500ms a UI "long press" often uses) so
// an ordinary, unhurried tap never gets misread as a hold. There's no upper
// bound: however long the finger stays down, releasing it still counts as
// a hold. Native only — see DOUBLE_CLICK_WINDOW_MS for the web equivalent.
const HOLD_MIN_DURATION_MS = 1000;
const DOUBLE_CLICK_WINDOW_MS = 300;

function clamp(value: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, value));
}

// A fixed, theme-independent palette for the tree's woodland look — a
// branch should read as "wood" and a leaf as "green" regardless of which
// of the app's 3 color schemes is active.
const BRANCH_COLOR = '#8B5E3C';
const BRANCH_OUTLINE_COLOR = '#5E3D22';
const BUD_COLOR = '#C9A66B';
const LEAF_COLORS = ['#6B9B4F', '#7FAE5E', '#5E8C46', '#8AB86A'];
const HEART_COLOR = '#C4436B';
const COPARENT_COLOR = '#B08050';
// Rings a person's tree-color badge in a combined (multi-tree) view when
// they appear to be the same real person recorded in more than one of the
// checked trees — gold reads as "flagged" without colliding with any
// individual tree's own identity color.
const OVERLAP_COLOR = '#D4AF37';
// Dark Mode's usual near-white text/border reads as cold against this
// screen's warm wood-and-leaf palette, especially once the dark canvas is
// showing through around the branches — a wheat tone keeps the same
// contrast while staying warm.
const WHEAT_COLOR = '#F5DEB3';
// Node fills (bud tan, leaf greens) are fixed regardless of the app's
// active color theme, so the text on top needs its own guaranteed-legible
// fixed colors too, rather than the theme's (possibly near-white in dark
// mode) text color.
const NODE_TEXT_COLOR = '#2B1B0E';
const NODE_TEXT_COLOR_SECONDARY = '#4A3420';

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

// A subtle pink/blue cast on top of the tan bud / green leaf base colors —
// still reads as "bud" or "leaf" first, gender second. Done as an HSL hue
// nudge rather than an RGB blend: green mixed toward pink/blue in plain RGB
// lands on a muddy brown (they're near-complementary colors and cancel
// each other out), whereas nudging just the hue keeps the base color's own
// saturation/lightness so it still reads as "green" or "tan", just warmer
// or cooler.
const FEMALE_HUE = 335; // pink
const MALE_HUE = 214; // blue

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hn = h / 360;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

function tintForGender(base: string, gender: Gender): string {
  if (gender !== 'female' && gender !== 'male') return base;
  // Set the hue straight to pink/blue rather than interpolating toward it —
  // interpolating partway from the base's own hue (tan's is orange, a
  // leaf's is green) can pass through unrelated colors along the way
  // (orange toward blue crosses green), which reads as "wrong color"
  // rather than "tinted". Keeping the base's saturation/lightness (with a
  // floor so it doesn't wash out) still leaves each node looking distinct.
  const targetHue = gender === 'female' ? FEMALE_HUE : MALE_HUE;
  const rgb = hexToRgb(base);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const out = hslToRgb(targetHue, Math.max(hsl.s, 0.4), hsl.l);
  return `#${[out.r, out.g, out.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Points for a filled quadrilateral from (x1,y1) to (x2,y2) that's `w1`
 *  wide at the start and `w2` wide at the end — a branch tapering into a
 *  twig, rendered as a real fillable shape instead of a plain stroked line. */
function taperedBranch(x1: number, y1: number, x2: number, y2: number, w1: number, w2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const p1a = { x: x1 + (nx * w1) / 2, y: y1 + (ny * w1) / 2 };
  const p1b = { x: x1 - (nx * w1) / 2, y: y1 - (ny * w1) / 2 };
  const p2a = { x: x2 + (nx * w2) / 2, y: y2 + (ny * w2) / 2 };
  const p2b = { x: x2 - (nx * w2) / 2, y: y2 - (ny * w2) / 2 };
  return `${p1a.x},${p1a.y} ${p2a.x},${p2a.y} ${p2b.x},${p2b.y} ${p1b.x},${p1b.y}`;
}

/** Outline for a leaf-shaped node — a short point at top and bottom, but
 *  wide across most of its height so name/year text has real room instead
 *  of being squeezed by an overly pointed almond shape. */
function leafPath(x: number, y: number, w: number, h: number): string {
  const cx = x + w / 2;
  const topY = y + h * 0.04;
  const botY = y + h * 0.98;
  const midY1 = y + h * 0.2;
  const midY2 = y + h * 0.82;
  const halfW = w * 0.49;
  return [
    `M ${cx} ${topY}`,
    `C ${cx + halfW} ${midY1}, ${cx + halfW} ${midY2}, ${cx} ${botY}`,
    `C ${cx - halfW} ${midY2}, ${cx - halfW} ${midY1}, ${cx} ${topY}`,
    'Z',
  ].join(' ');
}

/** A small heart centered at (cx,cy) — the spousal symbol. */
function heartPath(cx: number, cy: number, size: number): string {
  return [
    `M ${cx} ${cy + size * 0.32}`,
    `C ${cx - size} ${cy - size * 0.38}, ${cx - size * 0.5} ${cy - size}, ${cx} ${cy - size * 0.32}`,
    `C ${cx + size * 0.5} ${cy - size}, ${cx + size} ${cy - size * 0.38}, ${cx} ${cy + size * 0.32}`,
    'Z',
  ].join(' ');
}

export default function FamilyTreeScreen({ navigation }: Props) {
  const { loading } = usePeople();
  const { trees, selectedTreeIds } = useForest();
  const { colors, themeName } = useTheme();
  const isDarkMode = themeName === 'dark';
  const { nameStyle } = useTreeSettings();
  const styles = useMemo(() => makeStyles(colors, isDarkMode), [colors, isDarkMode]);

  const selectedTrees = useMemo(
    () => trees.filter((t) => selectedTreeIds.includes(t.id)),
    [trees, selectedTreeIds]
  );
  // With more than one tree checked in the Forest tab, the Tree tab renders
  // all of them together instead of just one — every person's id (and any
  // father/mother/spouse id pointing at another person in the same tree)
  // gets prefixed per-tree so two trees' otherwise-coincidentally-equal ids
  // can never collide once merged into one array. With exactly one tree
  // checked, ids stay plain — there's nothing to collide with.
  const isCombined = selectedTrees.length > 1;
  // Maps every id appearing in `workingPeople` back to which tree it really
  // lives in and its plain, tree-local id — built for single-tree view too
  // (not just combined), so "View Full Profile" below can use one code
  // path regardless of how many trees are checked.
  const sourceOf = useMemo(() => {
    const map = new Map<string, { treeId: string; realId: string }>();
    for (const tree of selectedTrees) {
      const prefix = isCombined ? `${tree.id}:` : '';
      for (const p of tree.people) map.set(prefix + p.id, { treeId: tree.id, realId: p.id });
    }
    return map;
  }, [isCombined, selectedTrees]);
  const workingPeople = useMemo<Person[]>(() => {
    const merged: Person[] = [];
    for (const tree of selectedTrees) {
      const prefix = isCombined ? `${tree.id}:` : '';
      for (const p of tree.people) {
        merged.push(
          prefix
            ? {
                ...p,
                id: prefix + p.id,
                fatherId: p.fatherId ? prefix + p.fatherId : undefined,
                motherId: p.motherId ? prefix + p.motherId : undefined,
                spouseId: p.spouseId ? prefix + p.spouseId : undefined,
              }
            : p
        );
      }
    }
    return merged;
  }, [isCombined, selectedTrees]);
  const treeColorOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const tree of selectedTrees) map.set(tree.id, tree.color);
    return map;
  }, [selectedTrees]);
  // A person counts as an overlap when someone with the same name and birth
  // year shows up in more than one of the checked trees — the simplest
  // available signal that two independently-researched trees are actually
  // describing the same real person.
  const overlapIds = useMemo(() => {
    const set = new Set<string>();
    if (!isCombined) return set;
    const treeIdsByKey = new Map<string, Set<string>>();
    const membersByKey = new Map<string, string[]>();
    for (const p of workingPeople) {
      const src = sourceOf.get(p.id);
      if (!src) continue;
      const key = `${(p.firstName || '').toLowerCase()}|${(p.lastName || '').toLowerCase()}|${
        parseIsoDate(p.birthDate)?.year ?? ''
      }`;
      if (!treeIdsByKey.has(key)) treeIdsByKey.set(key, new Set());
      treeIdsByKey.get(key)!.add(src.treeId);
      if (!membersByKey.has(key)) membersByKey.set(key, []);
      membersByKey.get(key)!.push(p.id);
    }
    for (const [key, treeIds] of treeIdsByKey) {
      if (treeIds.size > 1) {
        for (const id of membersByKey.get(key) ?? []) set.add(id);
      }
    }
    return set;
  }, [isCombined, workingPeople, sourceOf]);

  // Tapping a person focuses the tree on just their direct ancestors,
  // descendants, siblings, and spouses; tapping the same (already-focused)
  // person again opens their full detail screen instead of narrowing
  // further. null shows everyone, as before.
  const [focusedPersonId, setFocusedPersonId] = useState<string | null>(null);
  const displayedPeople = useMemo(() => {
    if (!focusedPersonId) return workingPeople;
    const ids = computeFocusedPeopleIds(focusedPersonId, workingPeople);
    return workingPeople.filter((p) => ids.has(p.id));
  }, [workingPeople, focusedPersonId]);
  const layout = useMemo(
    () =>
      buildTreeLayout(displayedPeople, {
        nodeWidth: COMPACT_NODE_WIDTH,
        nodeHeight: COMPACT_NODE_HEIGHT,
        columnGap: COMPACT_COLUMN_GAP,
        rowGap: COMPACT_ROW_GAP,
        padding: COMPACT_PADDING,
      }),
    [displayedPeople]
  );
  // Who has a child on file — everyone else is a "leaf" at the end of a
  // branch and gets the leaf-shaped node instead of the bud shape.
  const parentIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of workingPeople) {
      if (p.fatherId) set.add(p.fatherId);
      if (p.motherId) set.add(p.motherId);
    }
    return set;
  }, [workingPeople]);

  const byId = useMemo(() => new Map(workingPeople.map((p) => [p.id, p])), [workingPeople]);
  // A normal press on a node opens the full Person Detail screen in
  // portrait — but in landscape (rotated-phone "wallpaper" view, or a
  // tablet/Mac window), leaving the tree to visit a portrait-shaped detail
  // screen defeats the point of staying in that immersive view, so it opens
  // a compact two-column info card in place instead.
  const [infoPersonId, setInfoPersonId] = useState<string | null>(null);

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  // How far the user can zoom out is capped at a fixed 0.4 by default, but
  // a big enough tree needs to shrink well past that just to fit the
  // screen at all — if the fixed floor is above what fitting the tree
  // actually requires, the initial auto-fit gets forced back up to that
  // floor (oversizing the tree) and zooming out then does nothing, since
  // it's already sitting at the floor. This adapts the floor down to
  // whatever the tree's own natural fit-to-screen scale requires, with
  // headroom to zoom out a bit further than a bare fit if wanted.
  const minScaleRef = useRef(MIN_SCALE);
  const scaleRef = useRef(1);
  const [scale, setScale] = useState(1);
  const translateRef = useRef({ x: 0, y: 0 });
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const lastPanRef = useRef<{ x: number; y: number } | null>(null);
  const lastPinchDistRef = useRef<number | null>(null);
  const gestureStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const nodeRectsRef = useRef<{ id: string; x: number; y: number; w: number; h: number }[]>([]);
  // Web has no real long-press gesture worth using with a mouse, so there
  // the "focus this person's family" action is a double-click instead;
  // native keeps the touch-and-hold since that's the natural mobile
  // gesture. lastTapRef/singleTapTimeoutRef implement the web double-click
  // by briefly delaying the single-click action to see if a second one
  // follows in time.
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);
  const singleTapTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Once the user pans/zooms manually, stop auto-fitting on every re-render
  // so we don't fight their chosen view.
  const hasInteractedRef = useRef(false);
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

  // Kept fresh for the PanResponder below (memoized once with no deps, so
  // it only ever sees values through refs).
  const containerSizeRef = useRef(containerSize);
  containerSizeRef.current = containerSize;
  const layoutSizeRef = useRef({ width: layout.width, height: layout.height });
  layoutSizeRef.current = { width: layout.width, height: layout.height };

  // With exactly one tree checked, a plain tap can jump straight to Person
  // Detail (using that tree's own plain ids, exactly as before Forest
  // existed). With more than one checked/combined, it opens the info card
  // instead, which resolves "View Full Profile" itself via `sourceOf`.
  const singleTreeDirectEditable = !isCombined;

  const handlePressRef = useRef((_id: string) => {});
  handlePressRef.current = (id: string) => {
    if (!singleTreeDirectEditable) {
      setInfoPersonId(id);
      return;
    }
    const { width, height } = containerSizeRef.current;
    if (width > height) {
      setInfoPersonId(id);
    } else {
      navigateRef.current('PersonDetail', { personId: id });
    }
  };

  // Keeps the tree's own bounding box touching (or filling) the viewport
  // instead of letting the user drag/zoom it away into surrounding empty
  // space: when the tree is bigger than the viewport in a dimension, its
  // near edge can't cross the viewport's edge; when it's smaller (zoomed
  // out past a 1:1 fit), it's centered instead of free-floating in a
  // corner.
  function clampTranslate(t: { x: number; y: number }, s: number): { x: number; y: number } {
    const { width: containerW, height: containerH } = containerSizeRef.current;
    const { width: treeW, height: treeH } = layoutSizeRef.current;
    if (containerW <= 0 || containerH <= 0 || treeW <= 0 || treeH <= 0) return t;
    const scaledW = treeW * s;
    const scaledH = treeH * s;
    const x = scaledW <= containerW ? (containerW - scaledW) / 2 : clamp(t.x, containerW - scaledW, 0);
    const y = scaledH <= containerH ? (containerH - scaledH) / 2 : clamp(t.y, containerH - scaledH, 0);
    return { x, y };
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
          hasInteractedRef.current = true;
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            gestureStartRef.current = null;
            const [t1, t2] = touches;
            const dist = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
            if (lastPinchDistRef.current != null) {
              const factor = dist / lastPinchDistRef.current;
              scaleRef.current = clamp(scaleRef.current * factor, minScaleRef.current, MAX_SCALE);
              setScale(scaleRef.current);
              translateRef.current = clampTranslate(translateRef.current, scaleRef.current);
              setTranslate(translateRef.current);
            }
            lastPinchDistRef.current = dist;
            lastPanRef.current = null;
          } else if (touches.length === 1) {
            const t = touches[0];
            if (lastPanRef.current) {
              const dx = t.pageX - lastPanRef.current.x;
              const dy = t.pageY - lastPanRef.current.y;
              translateRef.current = clampTranslate(
                { x: translateRef.current.x + dx, y: translateRef.current.y + dy },
                scaleRef.current
              );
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
            if (dist <= TAP_MAX_DISTANCE) {
              const hit = nodeRectsRef.current.find(
                (r) =>
                  touch.locationX >= r.x &&
                  touch.locationX <= r.x + r.w &&
                  touch.locationY >= r.y &&
                  touch.locationY <= r.y + r.h
              );
              if (hit && Platform.OS === 'web') {
                const now = Date.now();
                const last = lastTapRef.current;
                if (last && last.id === hit.id && now - last.time < DOUBLE_CLICK_WINDOW_MS) {
                  if (singleTapTimeoutRef.current) {
                    clearTimeout(singleTapTimeoutRef.current);
                    singleTapTimeoutRef.current = null;
                  }
                  lastTapRef.current = null;
                  hasInteractedRef.current = false;
                  setFocusedPersonId(hit.id);
                } else {
                  lastTapRef.current = { id: hit.id, time: now };
                  singleTapTimeoutRef.current = setTimeout(() => {
                    handlePressRef.current(hit.id);
                    singleTapTimeoutRef.current = null;
                  }, DOUBLE_CLICK_WINDOW_MS);
                }
              } else if (hit && elapsed >= HOLD_MIN_DURATION_MS) {
                // Held a full second or more — focus the tree on just this
                // person's immediate family instead of opening details.
                hasInteractedRef.current = false;
                setFocusedPersonId(hit.id);
              } else if (hit) {
                handlePressRef.current(hit.id);
              }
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
      hasInteractedRef.current = true;
      scaleRef.current = clamp(scaleRef.current * (1 - e.deltaY * 0.001), minScaleRef.current, MAX_SCALE);
      setScale(scaleRef.current);
      translateRef.current = clampTranslate(translateRef.current, scaleRef.current);
      setTranslate(translateRef.current);
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, []);

  // Recomputed independent of hasInteractedRef (unlike the auto-fit effect
  // below) so the zoom-out floor keeps adapting to the tree's actual size
  // even after the user has taken over panning/zooming by hand.
  useEffect(() => {
    if (containerSize.width <= 0 || containerSize.height <= 0) return;
    if (layout.width <= 0 || layout.height <= 0) return;
    const naturalFit = Math.min(containerSize.width / layout.width, containerSize.height / layout.height);
    minScaleRef.current = Math.max(0.05, Math.min(MIN_SCALE, naturalFit * 0.6));
  }, [containerSize, layout]);

  // Zoom/center to fit the whole tree on screen as soon as we know both the
  // tree's size and the available viewport — until the user pans or zooms
  // by hand, after which we leave their view alone.
  useEffect(() => {
    if (hasInteractedRef.current) return;
    if (containerSize.width <= 0 || containerSize.height <= 0) return;
    if (layout.width <= 0 || layout.height <= 0) return;

    const fitScale = clamp(
      Math.min(containerSize.width / layout.width, containerSize.height / layout.height),
      minScaleRef.current,
      MAX_SCALE
    );
    const nextTranslate = {
      x: (containerSize.width - layout.width * fitScale) / 2,
      y: (containerSize.height - layout.height * fitScale) / 2,
    };

    scaleRef.current = fitScale;
    setScale(fitScale);
    translateRef.current = nextTranslate;
    setTranslate(nextTranslate);
  }, [containerSize, layout]);

  // Once the user has taken over panning/zooming, a resize (e.g. rotating
  // the device, or the tree itself changing shape after an edit) can leave
  // the old translate pointing at now-out-of-bounds empty space — pull it
  // back onto the tree rather than leaving a stranded view.
  useEffect(() => {
    if (!hasInteractedRef.current) return;
    const next = clampTranslate(translateRef.current, scaleRef.current);
    if (next.x !== translateRef.current.x || next.y !== translateRef.current.y) {
      translateRef.current = next;
      setTranslate(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerSize, layout]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.empty}>Loading…</Text>
      </SafeAreaView>
    );
  }

  if (workingPeople.length === 0) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No family tree yet</Text>
          <Text style={styles.empty}>
            {selectedTrees.length === 0
              ? 'Check a tree in the Forest tab to see it here.'
              : 'Add family members from the List tab to see the tree here.'}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const nameFontSize = clamp(8 * scale, 6, 20);
  const subFontSize = clamp(6 * scale, 5, 15);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Family Tree</Text>
          {focusedPersonId && (
            <Pressable
              style={styles.showAllButton}
              onPress={() => {
                hasInteractedRef.current = false;
                setFocusedPersonId(null);
              }}
            >
              <Text style={styles.showAllButtonText}>Show All</Text>
            </Pressable>
          )}
        </View>
        <View style={styles.legend}>
          <LegendItem color={BRANCH_COLOR} label="Branch" colors={colors} />
          <LegendItem color={HEART_COLOR} label="Partner" glyph="♥" colors={colors} />
          <LegendItem color={COPARENT_COLOR} label="Co-parent" colors={colors} />
          <LegendItem color={LEAF_COLORS[0]} label="No children" colors={colors} />
          {isCombined &&
            selectedTrees.map((tree) => <LegendItem key={tree.id} color={tree.color} label={tree.name} colors={colors} />)}
          {isCombined && overlapIds.size > 0 && (
            <LegendItem color={OVERLAP_COLOR} label="Overlap" colors={colors} />
          )}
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
            {layout.connectors.map((c) => {
              const trunkX = translate.x + c.trunkX * scale;
              const trunkTopY = translate.y + c.trunkTopY * scale;
              const busY = translate.y + c.busY * scale;
              const childPoints = c.children.map((ch) => ({
                x: translate.x + ch.x * scale,
                y: translate.y + ch.y * scale,
              }));
              const minX = Math.min(...childPoints.map((p) => p.x));
              const maxX = Math.max(...childPoints.map((p) => p.x));
              // Branch tapers as it splits — thick trunk, narrower bus,
              // thinnest at the twig tip touching each child.
              const trunkW = clamp(7 * scale, 2, 10);
              const busW = clamp(5 * scale, 1.5, 8);
              const dropStartW = clamp(4 * scale, 1.2, 7);
              const dropEndW = clamp(1.6 * scale, 0.8, 3);
              return (
                <React.Fragment key={c.id}>
                  <Polygon
                    points={taperedBranch(trunkX, trunkTopY, trunkX, busY, trunkW, busW)}
                    fill={BRANCH_COLOR}
                    stroke={BRANCH_OUTLINE_COLOR}
                    strokeWidth={0.5}
                  />
                  {/* Bus segments bridge the trunk (over the parents'
                     midpoint) to each child's x position — always drawn,
                     even for a single child, since that child isn't
                     guaranteed to sit exactly under the trunk (e.g. the
                     parents are an unmarried co-parent pair positioned
                     apart from where the child ended up in the next row). */}
                  {minX < trunkX && (
                    <Polygon
                      points={taperedBranch(trunkX, busY, minX, busY, busW, dropStartW)}
                      fill={BRANCH_COLOR}
                      stroke={BRANCH_OUTLINE_COLOR}
                      strokeWidth={0.5}
                    />
                  )}
                  {maxX > trunkX && (
                    <Polygon
                      points={taperedBranch(trunkX, busY, maxX, busY, busW, dropStartW)}
                      fill={BRANCH_COLOR}
                      stroke={BRANCH_OUTLINE_COLOR}
                      strokeWidth={0.5}
                    />
                  )}
                  {childPoints.map((p, i) => (
                    <Polygon
                      key={i}
                      points={taperedBranch(p.x, busY, p.x, p.y, dropStartW, dropEndW)}
                      fill={BRANCH_COLOR}
                      stroke={BRANCH_OUTLINE_COLOR}
                      strokeWidth={0.5}
                    />
                  ))}
                </React.Fragment>
              );
            })}
            {layout.edges.map((edge) => {
              const ex = translate.x + ((edge.x1 + edge.x2) / 2) * scale;
              const ey = translate.y + ((edge.y1 + edge.y2) / 2) * scale;
              if (edge.kind === 'coParent') {
                // Two separate, unfilled linked rings — connected by a
                // shared child, but not (or no longer) a couple.
                const r = clamp(2.6 * scale, 2, 4.5);
                const offset = r * 0.7;
                return (
                  <React.Fragment key={edge.id}>
                    <Circle cx={ex - offset} cy={ey} r={r} fill="none" stroke={COPARENT_COLOR} strokeWidth={1.2} />
                    <Circle cx={ex + offset} cy={ey} r={r} fill="none" stroke={COPARENT_COLOR} strokeWidth={1.2} />
                  </React.Fragment>
                );
              }
              const heartSize = clamp(5 * scale, 3.5, 9);
              return <Path key={edge.id} d={heartPath(ex, ey, heartSize)} fill={HEART_COLOR} />;
            })}
            {layout.nodes.map(({ person, x, y }) => {
              const baseX = translate.x + x * scale;
              const baseY = translate.y + y * scale;
              const baseW = layout.nodeWidth * scale;
              const baseH = layout.nodeHeight * scale;
              const isLeaf = !parentIds.has(person.id);
              // The node you held to focus the tree grows and gets a
              // heavier outline, so it's unmistakable which person the rest
              // of the tree is now centered on — grown from its own center,
              // not its top-left corner, so it doesn't drift off its branch.
              const isFocused = person.id === focusedPersonId;
              const growth = isFocused ? 1.35 : 1;
              const nw = baseW * growth;
              const nh = baseH * growth;
              const nx = baseX - (nw - baseW) / 2;
              const ny = baseY - (nh - baseH) / 2;
              const nodeStrokeWidth = isFocused ? clamp(3 * scale, 2, 5) : 1;
              return (
                <React.Fragment key={person.id}>
                  {isLeaf ? (
                    <>
                      <Path
                        d={leafPath(nx, ny, nw, nh)}
                        fill={tintForGender(LEAF_COLORS[hashId(person.id) % LEAF_COLORS.length], person.gender)}
                        stroke={isFocused ? NODE_TEXT_COLOR : BRANCH_COLOR}
                        strokeWidth={nodeStrokeWidth}
                      />
                      <Line
                        x1={nx + nw / 2}
                        y1={ny + nh * 0.08}
                        x2={nx + nw / 2}
                        y2={ny + nh * 0.94}
                        stroke={BRANCH_COLOR}
                        strokeWidth={0.75}
                        opacity={0.45}
                      />
                    </>
                  ) : (
                    <Rect
                      x={nx}
                      y={ny}
                      width={nw}
                      height={nh}
                      rx={nw / 2.5}
                      ry={nh / 2.5}
                      fill={tintForGender(BUD_COLOR, person.gender)}
                      stroke={isFocused ? NODE_TEXT_COLOR : BRANCH_COLOR}
                      strokeWidth={nodeStrokeWidth}
                    />
                  )}
                  <SvgText
                    x={nx + nw / 2}
                    y={ny + nh / 2 - 2}
                    fontSize={nameFontSize}
                    fontWeight="bold"
                    fill={NODE_TEXT_COLOR}
                    textAnchor="middle"
                  >
                    {formatTreeName(person, nameStyle)}
                  </SvgText>
                  <SvgText
                    x={nx + nw / 2}
                    y={ny + nh / 2 + subFontSize + 2}
                    fontSize={subFontSize}
                    fill={NODE_TEXT_COLOR_SECONDARY}
                    textAnchor="middle"
                  >
                    {formatYear(person.birthDate) ?? '—'}
                  </SvgText>
                  {isCombined &&
                    (() => {
                      const treeId = sourceOf.get(person.id)?.treeId;
                      const treeColor = treeId ? treeColorOf.get(treeId) : undefined;
                      if (!treeColor) return null;
                      const isOverlap = overlapIds.has(person.id);
                      const badgeR = clamp(5 * scale, 3.5, 8);
                      const badgeX = nx + nw - badgeR * 0.6;
                      const badgeY = ny + badgeR * 0.6;
                      return (
                        <Circle
                          cx={badgeX}
                          cy={badgeY}
                          r={badgeR}
                          fill={treeColor}
                          stroke={isOverlap ? OVERLAP_COLOR : colors.surface}
                          strokeWidth={isOverlap ? clamp(2.5 * scale, 1.5, 4) : 1.5}
                        />
                      );
                    })()}
                </React.Fragment>
              );
            })}
          </Svg>
        </View>
      </View>
      <Text style={styles.hint}>
        Drag to pan · Pinch or scroll to zoom · Tap for details ·{' '}
        {Platform.OS === 'web' ? 'Double-click' : 'Hold'} to focus family
      </Text>
      <TreeNodeInfoModal
        person={infoPersonId ? byId.get(infoPersonId) : undefined}
        byId={byId}
        colors={colors}
        sourceTreeName={
          infoPersonId && isCombined
            ? selectedTrees.find((t) => t.id === sourceOf.get(infoPersonId)?.treeId)?.name
            : undefined
        }
        canViewProfile={!!infoPersonId}
        onClose={() => setInfoPersonId(null)}
        onViewProfile={() => {
          const id = infoPersonId;
          setInfoPersonId(null);
          const src = id ? sourceOf.get(id) : undefined;
          if (!src) return;
          // Person Detail/Form resolve people through whichever id format
          // PeopleContext is currently using for the checked tree(s): plain
          // with just one, tree-prefixed with more than one.
          const editableId = isCombined ? `${src.treeId}:${src.realId}` : src.realId;
          navigateRef.current('PersonDetail', { personId: editableId });
        }}
      />
    </SafeAreaView>
  );
}

/** A normal press on a node in landscape opens this instead of navigating
 *  straight to the full Person Detail screen, so the "wallpaper style"
 *  rotated tree view isn't interrupted by a jump to a portrait-shaped
 *  screen — the wider landscape space is used for a two-column info card
 *  instead, with a link to the full profile if you want it. */
function TreeNodeInfoModal({
  person,
  byId,
  colors,
  sourceTreeName,
  canViewProfile,
  onClose,
  onViewProfile,
}: {
  person?: Person;
  byId: Map<string, Person>;
  colors: ThemeColors;
  sourceTreeName?: string;
  canViewProfile: boolean;
  onClose: () => void;
  onViewProfile: () => void;
}) {
  const styles = useMemo(() => makeInfoModalStyles(colors), [colors]);
  if (!person) return null;

  const father = person.fatherId ? byId.get(person.fatherId) : undefined;
  const mother = person.motherId ? byId.get(person.motherId) : undefined;
  const partner = person.spouseId ? byId.get(person.spouseId) : undefined;
  const birthplace = [person.birthCity, person.birthState, person.birthCountry].filter(Boolean).join(', ');

  return (
    <AppModal visible onRequestClose={onClose} transparent>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.name}>{fullNameWithSuffix(person, byId)}</Text>
          {!!sourceTreeName && <Text style={styles.sourceTree}>{sourceTreeName}</Text>}
          <View style={styles.columns}>
            <View style={styles.column}>
              <InfoField label="Born" value={formatYear(person.birthDate)} styles={styles} />
              <InfoField label="Died" value={formatYear(person.deathDate)} styles={styles} />
              <InfoField label="Birthplace" value={birthplace || undefined} styles={styles} />
            </View>
            <View style={styles.column}>
              <InfoField label="Father" value={father ? fullNameWithSuffix(father, byId) : undefined} styles={styles} />
              <InfoField label="Mother" value={mother ? fullNameWithSuffix(mother, byId) : undefined} styles={styles} />
              <InfoField label="Partner" value={partner ? fullNameWithSuffix(partner, byId) : undefined} styles={styles} />
            </View>
          </View>
          <View style={styles.buttonRow}>
            <Pressable style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeButtonText}>Close</Text>
            </Pressable>
            {canViewProfile && (
              <Pressable style={styles.profileButton} onPress={onViewProfile}>
                <Text style={styles.profileButtonText}>View Full Profile</Text>
              </Pressable>
            )}
          </View>
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

function InfoField({
  label,
  value,
  styles,
}: {
  label: string;
  value?: string;
  styles: ReturnType<typeof makeInfoModalStyles>;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value ?? '—'}</Text>
    </View>
  );
}

function LegendItem({
  color,
  label,
  glyph,
  colors,
  isDarkMode,
}: {
  color: string;
  label: string;
  glyph?: string;
  colors: ThemeColors;
  isDarkMode?: boolean;
}) {
  const styles = makeStyles(colors, isDarkMode);
  return (
    <View style={styles.legendItem}>
      {glyph ? (
        <Text style={[styles.legendGlyph, { color }]}>{glyph}</Text>
      ) : (
        <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      )}
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function makeStyles(colors: ThemeColors, isDarkMode = false) {
  const textColor = isDarkMode ? WHEAT_COLOR : colors.text;
  const textSecondaryColor = isDarkMode ? `${WHEAT_COLOR}CC` : colors.textSecondary;
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontSize: 17, fontWeight: '700', color: textColor },
    showAllButton: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 12,
      backgroundColor: colors.primary,
    },
    showAllButtonText: { fontSize: 12, fontWeight: '700', color: colors.primaryText },
    legend: { flexDirection: 'row', marginTop: 4, gap: 10, flexWrap: 'wrap' },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    legendSwatch: { width: 10, height: 2.5, borderRadius: 2 },
    legendGlyph: { fontSize: 12, lineHeight: 12 },
    legendText: { fontSize: 9, color: textSecondaryColor },
    canvasWrap: { flex: 1 },
    hint: { fontSize: 10, color: textSecondaryColor, textAlign: 'center', paddingVertical: 4 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 6, color: textColor },
    empty: { color: textSecondaryColor, textAlign: 'center', marginTop: 24 },
  });
}

function makeInfoModalStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.4)',
      padding: 24,
    },
    card: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 20,
    },
    name: { fontSize: 19, fontWeight: '700', color: colors.text, textAlign: 'center', marginBottom: 2 },
    sourceTree: { fontSize: 12, fontWeight: '600', color: colors.primary, textAlign: 'center', marginBottom: 12 },
    columns: { flexDirection: 'row', gap: 20, marginTop: 12 },
    column: { flex: 1, gap: 12 },
    field: { gap: 2 },
    fieldLabel: { fontSize: 11, fontWeight: '600', color: colors.textSecondary, textTransform: 'uppercase' },
    fieldValue: { fontSize: 14, color: colors.text },
    buttonRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
    closeButton: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 10,
      alignItems: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    closeButtonText: { fontSize: 14, fontWeight: '600', color: colors.text },
    profileButton: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 10,
      alignItems: 'center',
      backgroundColor: colors.primary,
    },
    profileButtonText: { fontSize: 14, fontWeight: '700', color: colors.primaryText },
  });
}
