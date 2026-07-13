import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  SafeAreaView,
  ScrollView,
  FlatList,
  ActivityIndicator,
} from 'react-native';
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
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import {
  exportPeople,
  exportImage,
  pickPeopleFile,
  remapImportedIds,
  ExportFormat,
} from '../utils/importExport';
import { buildTreeLayout, NODE_WIDTH, NODE_HEIGHT } from '../utils/treeLayout';
import { computeGenerations } from '../utils/treeLayout';
import { resolveGlobePeople, computeLineageLines } from '../utils/globeData';
import { project, graticuleSegments, Rotation } from '../utils/orthographic';
import { projectRegions, Region } from '../utils/boundaries';
import { formatYear, generationYearRange } from '../utils/date';
import countryBoundariesData from '../data/countryBoundaries.json';

const COUNTRY_BOUNDARIES = countryBoundariesData as Region[];

type Props = TabScreenProps<'Share'>;

const ALL_GENERATIONS = 'all';
const DEG2RAD = Math.PI / 180;
const GLOBE_SIZE = 380;
const SECTION_TITLE_HEIGHT = 34;
const SECTION_GAP = 20;
const PADDING = 20;
const DEFAULT_ROTATION: Rotation = { lambda: -20 * DEG2RAD, phi: -25 * DEG2RAD };

export default function ShareScreen({}: Props) {
  const { people, replaceAllPeople, mergePeople } = usePeople();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const [selectedGeneration, setSelectedGeneration] = useState<number | typeof ALL_GENERATIONS>(
    ALL_GENERATIONS
  );
  const svgRef = useRef<Svg>(null);

  const generations = useMemo(() => computeGenerations(people), [people]);
  const maxGeneration = useMemo(() => {
    let max = 0;
    generations.forEach((g) => {
      max = Math.max(max, g);
    });
    return max;
  }, [generations]);
  const generationChips: (number | typeof ALL_GENERATIONS)[] = [
    ALL_GENERATIONS,
    ...Array.from({ length: maxGeneration + 1 }, (_, i) => i),
  ];

  const filteredPeople = useMemo(
    () =>
      selectedGeneration === ALL_GENERATIONS
        ? people
        : people.filter((p) => (generations.get(p.id) ?? 0) === selectedGeneration),
    [people, generations, selectedGeneration]
  );

  // --- Tree section ---
  const treeLayout = useMemo(() => buildTreeLayout(filteredPeople), [filteredPeople]);

  // --- Globe section (auto-centered on the average of the shown pins) ---
  const resolvedAll = useMemo(() => resolveGlobePeople(people, generations), [people, generations]);
  const visibleGlobePeople = useMemo(
    () =>
      selectedGeneration === ALL_GENERATIONS
        ? resolvedAll
        : resolvedAll.filter((r) => r.generation === selectedGeneration),
    [resolvedAll, selectedGeneration]
  );
  const lineageLines = useMemo(
    () => computeLineageLines(resolvedAll, visibleGlobePeople),
    [resolvedAll, visibleGlobePeople]
  );
  const rotation = useMemo<Rotation>(() => {
    if (visibleGlobePeople.length === 0) return DEFAULT_ROTATION;
    const avgLat = visibleGlobePeople.reduce((s, p) => s + p.lat, 0) / visibleGlobePeople.length;
    const avgLon = visibleGlobePeople.reduce((s, p) => s + p.lon, 0) / visibleGlobePeople.length;
    return { lambda: avgLon * DEG2RAD, phi: avgLat * DEG2RAD };
  }, [visibleGlobePeople]);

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
      visibleGlobePeople
        .map((r) => ({ r, p: project(r.lat, r.lon, rotation, globeRadius) }))
        .filter((x) => x.p.visible),
    [visibleGlobePeople, rotation, globeRadius]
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

  const hasTree = treeLayout.nodes.length > 0;
  const hasGlobe = visibleGlobePeople.length > 0;

  const treeWidth = Math.max(treeLayout.width, 240);
  const treeSectionHeight = hasTree ? SECTION_TITLE_HEIGHT + treeLayout.height : 0;
  const globeSectionHeight = hasGlobe ? SECTION_TITLE_HEIGHT + GLOBE_SIZE : 0;
  const compositeWidth = Math.max(treeWidth, GLOBE_SIZE) + PADDING * 2;
  const compositeHeight =
    PADDING * 2 +
    treeSectionHeight +
    (hasTree && hasGlobe ? SECTION_GAP : 0) +
    globeSectionHeight;

  const treeOffsetX = PADDING + (compositeWidth - PADDING * 2 - treeWidth) / 2;
  const globeOffsetX = PADDING + (compositeWidth - PADDING * 2 - GLOBE_SIZE) / 2;
  const treeTop = PADDING;
  const globeTop = PADDING + treeSectionHeight + (hasTree && hasGlobe ? SECTION_GAP : 0);

  const generationLabel =
    selectedGeneration === ALL_GENERATIONS ? 'All Generations' : `Generation ${selectedGeneration}`;

  async function handleShareImage() {
    if (!svgRef.current || (!hasTree && !hasGlobe)) {
      appAlert('Nothing to share', 'Add some family members first.');
      return;
    }
    setBusy(true);
    try {
      await new Promise<void>((resolve, reject) => {
        svgRef.current!.toDataURL(
          (base64: string) => {
            exportImage(base64, 'family-tree').then(resolve, reject);
          },
          { width: compositeWidth, height: compositeHeight }
        );
      });
    } catch (err) {
      appAlert('Share failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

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

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Share</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Share a Graphic</Text>
          <Text style={styles.cardBody}>
            A picture of the family tree and birthplace globe you can text or email. Pick which
            generations to include.
          </Text>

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

          {!hasTree && !hasGlobe ? (
            <Text style={styles.empty}>
              No family members in {generationLabel.toLowerCase()} yet.
            </Text>
          ) : (
            <ScrollView horizontal style={styles.previewScroll}>
              <ScrollView style={{ height: compositeHeight }}>
                <Svg ref={svgRef} width={compositeWidth} height={compositeHeight}>
                  <Defs>
                    <RadialGradient id="shareOcean" cx="35%" cy="30%" r="75%">
                      <Stop offset="0%" stopColor={colors.globeOceanStart} />
                      <Stop offset="100%" stopColor={colors.globeOceanEnd} />
                    </RadialGradient>
                  </Defs>
                  <Rect x={0} y={0} width={compositeWidth} height={compositeHeight} fill={colors.background} />

                  {hasTree && (
                    <>
                      <SvgText
                        x={compositeWidth / 2}
                        y={treeTop + 18}
                        fontSize={16}
                        fontWeight="bold"
                        fill={colors.text}
                        textAnchor="middle"
                      >
                        Family Tree — {generationLabel}
                      </SvgText>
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
                    </>
                  )}

                  {hasGlobe && (
                    <>
                      <SvgText
                        x={compositeWidth / 2}
                        y={globeTop + 18}
                        fontSize={16}
                        fontWeight="bold"
                        fill={colors.text}
                        textAnchor="middle"
                      >
                        Birthplaces — {generationLabel}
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
                            .map(
                              (p) =>
                                `${globeOffsetX + gcx + p.x},${globeTop + SECTION_TITLE_HEIGHT + gcy + p.y}`
                            )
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
                            .map(
                              (p) =>
                                `${globeOffsetX + gcx + p.x},${globeTop + SECTION_TITLE_HEIGHT + gcy + p.y}`
                            )
                            .join(' ')}
                          fill={colors.globeLand}
                          stroke={colors.globeCountryBorder}
                          strokeWidth={0.75}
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
                        return (
                          <React.Fragment key={r.person.id}>
                            <SvgText
                              x={px}
                              y={py - 10}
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
                            <SvgText
                              x={px}
                              y={py - 10}
                              fontSize={10}
                              fontWeight="bold"
                              fill={colors.globeLabelText}
                              textAnchor="middle"
                            >
                              {label}
                            </SvgText>
                            <Circle cx={px} cy={py} r={6} fill={colors.pin} stroke={colors.surface} strokeWidth={1.5} />
                          </React.Fragment>
                        );
                      })}
                    </>
                  )}
                </Svg>
              </ScrollView>
            </ScrollView>
          )}

          <Pressable
            style={[styles.button, { marginTop: 16 }]}
            onPress={handleShareImage}
            disabled={busy || (!hasTree && !hasGlobe)}
          >
            <Text style={styles.buttonText}>Share Image</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Export Data</Text>
          <Text style={styles.cardBody}>
            Save your family tree as a file you can email, AirDrop, or store in Files.
            CSV opens in Excel/Numbers/Sheets; JSON round-trips perfectly on import.
          </Text>
          <View style={styles.buttonRow}>
            <Pressable
              style={[styles.button, styles.buttonHalf]}
              onPress={() => handleExport('json')}
              disabled={busy}
            >
              <Text style={styles.buttonText}>Export as JSON</Text>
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

        {busy && <ActivityIndicator style={{ marginTop: 16 }} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
    title: { fontSize: 28, fontWeight: '700', color: colors.text },
    content: { paddingHorizontal: 16, paddingBottom: 24 },
    count: { color: colors.textSecondary, marginBottom: 16 },
    card: { backgroundColor: colors.surface, borderRadius: 12, padding: 16, marginBottom: 16 },
    cardTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6, color: colors.text },
    cardBody: { fontSize: 14, color: colors.textSecondary, marginBottom: 14, lineHeight: 20 },
    chipRow: { paddingBottom: 12, gap: 6 },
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
    previewScroll: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      maxHeight: 420,
      backgroundColor: colors.background,
    },
    empty: { color: colors.textSecondary, textAlign: 'center', paddingVertical: 24 },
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
  });
}
