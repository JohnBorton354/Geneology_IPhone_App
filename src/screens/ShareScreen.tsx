import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, SafeAreaView, ScrollView, ActivityIndicator } from 'react-native';
import { appAlert } from '../components/AppAlert';
import Svg, {
  Circle,
  Polyline,
  Polygon,
  Line,
  Rect,
  Text as SvgText,
  Defs,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import type { TabScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useForest } from '../storage/ForestContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import {
  exportPeople,
  emailFamilyPackage,
  pickPeopleFile,
  remapImportedIds,
  exportForestBackup,
  pickForestBackup,
  ExportFormat,
} from '../utils/importExport';
import { buildTreeLayout, NODE_WIDTH, NODE_HEIGHT, computeGenerations } from '../utils/treeLayout';
import { resolveGlobePeople, computeLineageLines } from '../utils/globeData';
import { project, graticuleSegments, Rotation } from '../utils/orthographic';
import { projectRegions, Region } from '../utils/boundaries';
import { formatYear } from '../utils/date';
import { buildMovementReport } from '../utils/personName';
import countryBoundariesData from '../data/countryBoundaries.json';

const COUNTRY_BOUNDARIES = countryBoundariesData as Region[];

type Props = TabScreenProps<'Share'>;

const DEG2RAD = Math.PI / 180;
const GLOBE_SIZE = 380;
const SECTION_TITLE_HEIGHT = 34;
const PADDING = 20;
// Room reserved to the left of the tree for each generation row's people
// count and birth-year range, so it doesn't have to squeeze in over the
// leftmost nodes.
const GEN_GUTTER_WIDTH = 70;
const DEFAULT_ROTATION: Rotation = { lambda: -20 * DEG2RAD, phi: -25 * DEG2RAD };

/** Wraps react-native-svg's callback-based `toDataURL` in a Promise — it has
 *  no error callback of its own, so there's nothing to reject on. */
function captureSvg(svg: Svg, width: number, height: number): Promise<string> {
  return new Promise((resolve) => {
    svg.toDataURL((base64: string) => resolve(base64), { width, height });
  });
}

export default function ShareScreen({}: Props) {
  const { people, replaceAllPeople, mergePeople } = usePeople();
  const { trees, selectedTreeIds, restoreForest } = useForest();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  // The tree/globe snapshots used for "Email Tree to Someone" are built
  // off-screen (not previewed anywhere in this tab — the Tree and Map tabs
  // are the place to actually look at and share either of them on their
  // own) and only while actually being captured, rather than always
  // rendering two potentially-large SVGs no one is looking at.
  const [preparingPackage, setPreparingPackage] = useState(false);
  const treeSvgRef = useRef<Svg>(null);
  const globeSvgRef = useRef<Svg>(null);

  // --- Tree snapshot layout (always the full tree — no generation filter
  // here, unlike the Tree tab's own interactive view) ---
  const treeLayout = useMemo(() => buildTreeLayout(people), [people]);
  const hasTree = treeLayout.nodes.length > 0;
  const treeWidth = Math.max(treeLayout.width, 240);
  const treeGutter = hasTree ? GEN_GUTTER_WIDTH : 0;
  const treeCanvasWidth = treeWidth + treeGutter + PADDING * 2;
  const treeCanvasHeight = hasTree ? SECTION_TITLE_HEIGHT + treeLayout.height + PADDING * 2 : 0;
  const treeOffsetX = PADDING + treeGutter;
  const treeTop = PADDING;

  // --- Globe snapshot layout (auto-centered on the average of everyone
  // with a resolvable birthplace) ---
  const generations = useMemo(() => computeGenerations(people), [people]);
  const resolvedAll = useMemo(() => resolveGlobePeople(people, generations), [people, generations]);
  const hasGlobe = resolvedAll.length > 0;
  const lineageLines = useMemo(() => computeLineageLines(resolvedAll, resolvedAll), [resolvedAll]);
  const rotation = useMemo<Rotation>(() => {
    if (resolvedAll.length === 0) return DEFAULT_ROTATION;
    const avgLat = resolvedAll.reduce((s, p) => s + p.lat, 0) / resolvedAll.length;
    const avgLon = resolvedAll.reduce((s, p) => s + p.lon, 0) / resolvedAll.length;
    return { lambda: avgLon * DEG2RAD, phi: avgLat * DEG2RAD };
  }, [resolvedAll]);

  const globeRadius = GLOBE_SIZE / 2 - 14;
  const gcx = GLOBE_SIZE / 2;
  const gcy = GLOBE_SIZE / 2;
  const graticule = useMemo(() => graticuleSegments(rotation, globeRadius), [rotation, globeRadius]);
  const countryRings = useMemo(
    () => projectRegions(COUNTRY_BOUNDARIES, rotation, globeRadius),
    [rotation, globeRadius]
  );
  const pins = useMemo(
    () =>
      resolvedAll
        .map((r) => ({ r, p: project(r.lat, r.lon, rotation, globeRadius) }))
        .filter((x) => x.p.visible),
    [resolvedAll, rotation, globeRadius]
  );
  const visibleLines = useMemo(
    () =>
      lineageLines
        .map((line) => ({
          line,
          from: project(line.from.lat, line.from.lon, rotation, globeRadius),
          to: project(line.to.lat, line.to.lon, rotation, globeRadius),
        }))
        .filter((x) => x.from.visible && x.to.visible),
    [lineageLines, rotation, globeRadius]
  );
  const globeCanvasSize = GLOBE_SIZE + PADDING * 2;
  const globeOffsetX = PADDING;
  const globeTop = PADDING;

  function handleEmailPackage() {
    if (people.length === 0) {
      appAlert('Nothing to email', 'Add some family members first.');
      return;
    }
    setBusy(true);
    setPreparingPackage(true);
  }

  // Fires once the off-screen canvases above have actually mounted with
  // this render's content — reading the refs directly inside
  // handleEmailPackage would still see last render's (possibly empty)
  // ones, since setPreparingPackage's effect hasn't run yet at that point.
  useEffect(() => {
    if (!preparingPackage) return;
    const timer = setTimeout(async () => {
      try {
        const peopleJson = JSON.stringify(people, null, 2);
        const treePngBase64 =
          hasTree && treeSvgRef.current ? await captureSvg(treeSvgRef.current, treeCanvasWidth, treeCanvasHeight) : undefined;
        const globePngBase64 =
          hasGlobe && globeSvgRef.current ? await captureSvg(globeSvgRef.current, globeCanvasSize, globeCanvasSize) : undefined;
        const movementReport = hasGlobe ? buildMovementReport(people, people) : undefined;
        await emailFamilyPackage({ peopleJson, treePngBase64, globePngBase64, movementReport });
      } catch (err) {
        appAlert('Email failed', err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
        setPreparingPackage(false);
      }
    }, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preparingPackage]);

  async function handleExport(format: ExportFormat) {
    if (people.length === 0) {
      appAlert('Nothing to export', 'Add some family members first.');
      return;
    }
    setBusy(true);
    try {
      await exportPeople(people, format);
    } catch (err) {
      appAlert('Export failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleImport() {
    setBusy(true);
    try {
      const picked = await pickPeopleFile();
      if (!picked) return;

      if (picked.people.length === 0) {
        appAlert('Empty file', 'That file did not contain any family members.');
        return;
      }

      appAlert(
        `Import ${picked.people.length} ${picked.people.length === 1 ? 'person' : 'people'}`,
        `From "${picked.name}". Replace your current family tree, or add these people alongside it?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Add to Existing', onPress: () => mergePeople(remapImportedIds(picked.people)) },
          { text: 'Replace All', style: 'destructive', onPress: () => replaceAllPeople(picked.people) },
        ]
      );
    } catch (err) {
      appAlert('Import failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleBackup() {
    if (trees.length === 0) {
      appAlert('Nothing to back up', 'Add a tree and some family members first.');
      return;
    }
    setBusy(true);
    try {
      await exportForestBackup({ trees, selectedTreeIds });
    } catch (err) {
      appAlert('Backup failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    setBusy(true);
    try {
      const picked = await pickForestBackup();
      if (!picked) return;

      const treeCount = picked.state.trees.length;
      const peopleCount = picked.state.trees.reduce((sum, t) => sum + t.people.length, 0);
      appAlert(
        'Restore Backup',
        `"${picked.name}" has ${treeCount} ${treeCount === 1 ? 'tree' : 'trees'} and ${peopleCount} ${
          peopleCount === 1 ? 'person' : 'people'
        }. This replaces EVERYTHING currently in the app — every tree, person, and photo — and cannot be undone. Continue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Restore', style: 'destructive', onPress: () => restoreForest(picked.state) },
        ]
      );
    } catch (err) {
      appAlert('Restore failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Share</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Export Data</Text>
          <Text style={styles.cardBody}>
            Email your family tree to someone else's copy of the app — the data, a tree snapshot, and (if anyone
            has a birthplace on file) a birthplaces globe snapshot with a movement report, all in one email. Or
            save just the data as a file for Excel/Numbers/Sheets (CSV) or safekeeping (JSON, which round-trips
            perfectly on import). For a picture to text or email on its own, use the Tree or Map tab's own share
            button instead.
          </Text>
          <Pressable
            style={[styles.button, { marginBottom: 10 }]}
            onPress={handleEmailPackage}
            disabled={busy}
          >
            <Text style={styles.buttonText}>Email Tree to Someone</Text>
          </Pressable>
          <View style={styles.buttonRow}>
            <Pressable
              style={[styles.button, styles.buttonHalf, styles.buttonSecondary]}
              onPress={() => handleExport('json')}
              disabled={busy}
            >
              <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Export as JSON</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.buttonHalf, styles.buttonSecondary]}
              onPress={() => handleExport('csv')}
              disabled={busy}
            >
              <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Export as CSV</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Import</Text>
          <Text style={styles.cardBody}>
            Load a previously exported JSON or CSV file from your iPhone's Files app
            (or an email attachment saved to Files).
          </Text>
          <Pressable style={[styles.button, styles.buttonSecondary]} onPress={handleImport} disabled={busy}>
            <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Import from File</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Backup & Restore</Text>
          <Text style={styles.cardBody}>
            Back up every tree, every person in them, and their photos to one file — the safest way to
            protect your work, or move it to a new phone. Restoring replaces everything currently in the
            app, so keep the file somewhere safe (Files, iCloud Drive, email to yourself).
          </Text>
          <Pressable style={[styles.button, { marginBottom: 10 }]} onPress={handleBackup} disabled={busy}>
            <Text style={styles.buttonText}>Back Up Everything</Text>
          </Pressable>
          <Pressable style={[styles.button, styles.buttonSecondary]} onPress={handleRestore} disabled={busy}>
            <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Restore from Backup</Text>
          </Pressable>
        </View>

        {busy && <ActivityIndicator style={{ marginTop: 16 }} />}
      </ScrollView>

      {preparingPackage && (
        <View style={styles.offscreen} pointerEvents="none">
          {hasTree && (
            <Svg ref={treeSvgRef} width={treeCanvasWidth} height={treeCanvasHeight}>
              <Rect x={0} y={0} width={treeCanvasWidth} height={treeCanvasHeight} fill={colors.background} />
              <SvgText
                x={treeCanvasWidth / 2}
                y={treeTop + 18}
                fontSize={16}
                fontWeight="bold"
                fill={colors.text}
                textAnchor="middle"
              >
                Family Tree
              </SvgText>
              {treeLayout.generationLabels.map((g) => {
                const range =
                  g.minYear !== undefined && g.maxYear !== undefined
                    ? g.minYear === g.maxYear
                      ? `${g.minYear}`
                      : `${g.minYear}–${g.maxYear}`
                    : undefined;
                const y = treeTop + SECTION_TITLE_HEIGHT + g.y;
                return (
                  <React.Fragment key={g.gen}>
                    <SvgText
                      x={treeOffsetX - 10}
                      y={y - 2}
                      fontSize={13}
                      fontWeight="bold"
                      fill={colors.text}
                      textAnchor="end"
                    >
                      {g.count}
                    </SvgText>
                    {range && (
                      <SvgText x={treeOffsetX - 10} y={y + 11} fontSize={9} fill={colors.textSecondary} textAnchor="end">
                        {range}
                      </SvgText>
                    )}
                  </React.Fragment>
                );
              })}
              {treeLayout.connectors.map((c) => {
                const trunkX = treeOffsetX + c.trunkX;
                const trunkTopY = treeTop + SECTION_TITLE_HEIGHT + c.trunkTopY;
                const busY = treeTop + SECTION_TITLE_HEIGHT + c.busY;
                const childXs = c.children.map((ch) => treeOffsetX + ch.x);
                const minX = Math.min(...childXs);
                const maxX = Math.max(...childXs);
                return (
                  <React.Fragment key={c.id}>
                    <Line x1={trunkX} y1={trunkTopY} x2={trunkX} y2={busY} stroke={colors.primary} strokeWidth={2} />
                    {c.children.length > 1 && (
                      <Line x1={minX} y1={busY} x2={maxX} y2={busY} stroke={colors.primary} strokeWidth={2} />
                    )}
                    {c.children.map((ch, i) => (
                      <Line
                        key={i}
                        x1={treeOffsetX + ch.x}
                        y1={busY}
                        x2={treeOffsetX + ch.x}
                        y2={treeTop + SECTION_TITLE_HEIGHT + ch.y}
                        stroke={colors.primary}
                        strokeWidth={2}
                      />
                    ))}
                  </React.Fragment>
                );
              })}
              {treeLayout.edges.map((edge) => (
                <Line
                  key={edge.id}
                  x1={treeOffsetX + edge.x1}
                  y1={treeTop + SECTION_TITLE_HEIGHT + edge.y1}
                  x2={treeOffsetX + edge.x2}
                  y2={treeTop + SECTION_TITLE_HEIGHT + edge.y2}
                  stroke={colors.lineageLine}
                  strokeWidth={2}
                  strokeDasharray="4,4"
                />
              ))}
              {treeLayout.nodes.map(({ person, x, y }) => (
                <React.Fragment key={person.id}>
                  <Rect
                    x={treeOffsetX + x}
                    y={treeTop + SECTION_TITLE_HEIGHT + y}
                    width={NODE_WIDTH}
                    height={NODE_HEIGHT}
                    rx={10}
                    fill={colors.surface}
                    stroke={colors.border}
                    strokeWidth={1}
                  />
                  <SvgText
                    x={treeOffsetX + x + NODE_WIDTH / 2}
                    y={treeTop + SECTION_TITLE_HEIGHT + y + 26}
                    fontSize={13}
                    fontWeight="bold"
                    fill={colors.text}
                    textAnchor="middle"
                  >
                    {person.firstName} {person.lastName}
                  </SvgText>
                  <SvgText
                    x={treeOffsetX + x + NODE_WIDTH / 2}
                    y={treeTop + SECTION_TITLE_HEIGHT + y + 44}
                    fontSize={11}
                    fill={colors.textSecondary}
                    textAnchor="middle"
                  >
                    {formatYear(person.birthDate) ?? '—'}
                    {person.deathDate ? ` – ${formatYear(person.deathDate)}` : ''}
                  </SvgText>
                </React.Fragment>
              ))}
            </Svg>
          )}

          {hasGlobe && (
            <Svg ref={globeSvgRef} width={globeCanvasSize} height={globeCanvasSize}>
              <Defs>
                <RadialGradient id="shareOcean" cx="35%" cy="30%" r="75%">
                  <Stop offset="0%" stopColor={colors.globeOceanStart} />
                  <Stop offset="100%" stopColor={colors.globeOceanEnd} />
                </RadialGradient>
              </Defs>
              <Rect x={0} y={0} width={globeCanvasSize} height={globeCanvasSize} fill={colors.background} />
              <SvgText
                x={globeCanvasSize / 2}
                y={globeTop + 18}
                fontSize={16}
                fontWeight="bold"
                fill={colors.text}
                textAnchor="middle"
              >
                Birthplaces
              </SvgText>
              <Circle
                cx={globeOffsetX + gcx}
                cy={globeTop + SECTION_TITLE_HEIGHT + gcy}
                r={globeRadius}
                fill="url(#shareOcean)"
                stroke={colors.globeBorder}
                strokeWidth={1.5}
              />
              {graticule.map((segment, i) => (
                <Polyline
                  key={i}
                  points={segment
                    .map((p) => `${globeOffsetX + gcx + p.x},${globeTop + SECTION_TITLE_HEIGHT + gcy + p.y}`)
                    .join(' ')}
                  stroke={colors.globeGrid}
                  strokeWidth={0.75}
                  strokeOpacity={0.45}
                  fill="none"
                />
              ))}
              {countryRings.map((ring) => (
                <Polygon
                  key={ring.key}
                  points={ring.points
                    .map((p) => `${globeOffsetX + gcx + p.x},${globeTop + SECTION_TITLE_HEIGHT + gcy + p.y}`)
                    .join(' ')}
                  fill={colors.globeLand}
                  stroke={colors.globeCountryBorder}
                  strokeWidth={1.25}
                />
              ))}
              {visibleLines.map(({ line, from, to }) => (
                <Line
                  key={line.id}
                  x1={globeOffsetX + gcx + from.x}
                  y1={globeTop + SECTION_TITLE_HEIGHT + gcy + from.y}
                  x2={globeOffsetX + gcx + to.x}
                  y2={globeTop + SECTION_TITLE_HEIGHT + gcy + to.y}
                  stroke={colors.lineageLine}
                  strokeWidth={line.longDistance ? 2.5 : 1.5}
                  strokeOpacity={line.longDistance ? 0.95 : 0.7}
                />
              ))}
              {pins.map(({ r, p }) => {
                const px = globeOffsetX + gcx + p.x;
                const py = globeTop + SECTION_TITLE_HEIGHT + gcy + p.y;
                const label = `${r.person.firstName} ${r.person.lastName}`;
                const birthYear = formatYear(r.person.birthDate);
                return (
                  <React.Fragment key={r.person.id}>
                    <Circle cx={px} cy={py} r={6} fill={colors.pin} stroke={colors.surface} strokeWidth={1.5} />
                    <SvgText
                      x={px}
                      y={py + 16}
                      fontSize={10}
                      fontWeight="bold"
                      fill="none"
                      stroke={colors.globeLabelHalo}
                      strokeWidth={2.5}
                      textAnchor="middle"
                      opacity={0.85}
                    >
                      {label}
                    </SvgText>
                    <SvgText x={px} y={py + 16} fontSize={10} fontWeight="bold" fill={colors.globeLabelText} textAnchor="middle">
                      {label}
                    </SvgText>
                    {birthYear && (
                      <>
                        <SvgText
                          x={px}
                          y={py + 27}
                          fontSize={9}
                          fill="none"
                          stroke={colors.globeLabelHalo}
                          strokeWidth={2.5}
                          textAnchor="middle"
                          opacity={0.85}
                        >
                          {birthYear}
                        </SvgText>
                        <SvgText x={px} y={py + 27} fontSize={9} fill={colors.globeLabelText} textAnchor="middle">
                          {birthYear}
                        </SvgText>
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </Svg>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
    title: { fontSize: 28, fontWeight: '700', color: colors.text },
    content: { paddingHorizontal: 16, paddingBottom: 24 },
    card: { backgroundColor: colors.surface, borderRadius: 12, padding: 16, marginBottom: 16 },
    cardTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6, color: colors.text },
    cardBody: { fontSize: 14, color: colors.textSecondary, marginBottom: 14, lineHeight: 20 },
    buttonRow: { flexDirection: 'row', gap: 12 },
    button: {
      backgroundColor: colors.primary,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    buttonHalf: { flex: 1 },
    buttonSecondary: { backgroundColor: colors.surfaceAlt },
    buttonText: { color: colors.primaryText, fontSize: 16, fontWeight: '700' },
    buttonTextSecondary: { color: colors.primary },
    offscreen: { position: 'absolute', left: -9999, top: -9999 },
  });
}
