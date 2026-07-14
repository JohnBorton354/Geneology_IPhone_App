import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  TextInput,
  SafeAreaView,
  ScrollView,
} from 'react-native';
import Svg, { Rect, Text as SvgText, Image as SvgImage } from 'react-native-svg';
import type { TabScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { Person } from '../types/person';
import { formatYear } from '../utils/date';
import { computeGenerations } from '../utils/treeLayout';
import { useListSettings, ListTextSize } from '../storage/ListSettingsContext';
import OptionPickerModal from '../components/OptionPickerModal';
import { fullNameWithSuffix, lifespanLabel, birthplaceLabel } from '../utils/personName';
import { appAlert } from '../components/AppAlert';
import { exportImage } from '../utils/importExport';

type Props = TabScreenProps<'FamilyList'>;

function fullName(p: Person) {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

function searchableText(p: Person) {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ').toLowerCase();
}

const ALL_LAST_NAMES = 'All';
const ALL_GENERATIONS = 'all';

type SortMode = 'firstName' | 'lastName' | 'birthDate';

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'firstName', label: 'First Name' },
  { value: 'lastName', label: 'Last Name' },
  { value: 'birthDate', label: 'Birth Year' },
];

function sortComparator(mode: SortMode) {
  return (a: Person, b: Person) => {
    if (mode === 'lastName') {
      return `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`);
    }
    if (mode === 'birthDate') {
      // People with no birth date on file sort to the end either way.
      if (!a.birthDate && !b.birthDate) return fullName(a).localeCompare(fullName(b));
      if (!a.birthDate) return 1;
      if (!b.birthDate) return -1;
      return a.birthDate.localeCompare(b.birthDate);
    }
    return fullName(a).localeCompare(fullName(b));
  };
}

export default function FamilyListScreen({ navigation }: Props) {
  const { people, loading } = usePeople();
  const { colors } = useTheme();
  const { listTextSize } = useListSettings();
  const styles = useMemo(() => makeStyles(colors, listTextSize), [colors, listTextSize]);
  // On a rotated/landscape iPhone (or a wide tablet/Mac window) there's
  // room to put the search/sort/filter controls in a side column instead of
  // stacking them above the list, which would otherwise eat into the
  // already-short vertical space. Measured via onLayout rather than
  // useWindowDimensions() — see ForestScreen for why.
  const [contentSize, setContentSize] = useState({ width: 0, height: 0 });
  const isLandscape = contentSize.width > contentSize.height;
  const [query, setQuery] = useState('');
  const [lastNameFilter, setLastNameFilter] = useState(ALL_LAST_NAMES);
  const [generationFilter, setGenerationFilter] = useState<number | typeof ALL_GENERATIONS>(ALL_GENERATIONS);
  const [sortMode, setSortMode] = useState<SortMode>('firstName');
  const [lastNamePickerOpen, setLastNamePickerOpen] = useState(false);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  // Sharing a person's summary card: an off-screen (positioned far outside
  // the visible area, not display:none — the SVG still needs to actually
  // render for toDataURL to capture it) card gets built for whichever
  // person is being shared, then snapshotted to PNG a tick after it mounts.
  const [sharePersonId, setSharePersonId] = useState<string | null>(null);
  const shareSvgRef = useRef<Svg>(null);
  const sharePerson = sharePersonId ? byId.get(sharePersonId) : undefined;
  const shareCard = useMemo(() => {
    if (!sharePerson) return null;
    const width = 440;
    const padding = 24;
    const photos = sharePerson.photos ?? [];
    const hasProfilePhoto = photos.length > 0;
    const profileSize = 120;
    const extraPhotos = photos.slice(1);
    const thumbSize = 64;
    const thumbGap = 10;
    // Text centers under the profile picture when there is one, for a
    // cohesive "profile card" look; falls back to the original left-aligned
    // layout when there's no photo, so the common no-photo case is
    // unchanged.
    const textX = hasProfilePhoto ? width / 2 : padding;
    const textAnchor: 'start' | 'middle' = hasProfilePhoto ? 'middle' : 'start';

    const lines: { text: string; size: number; bold?: boolean; color: string }[] = [
      { text: fullNameWithSuffix(sharePerson, byId), size: 22, bold: true, color: colors.text },
      { text: lifespanLabel(sharePerson), size: 14, color: colors.textSecondary },
    ];
    const bp = birthplaceLabel(sharePerson);
    if (bp) lines.push({ text: `Born in ${bp}`, size: 13, color: colors.textSecondary });
    const father = sharePerson.fatherId ? byId.get(sharePerson.fatherId) : undefined;
    const mother = sharePerson.motherId ? byId.get(sharePerson.motherId) : undefined;
    if (father || mother) {
      const parentNames = [father, mother]
        .filter((p): p is Person => !!p)
        .map((p) => fullNameWithSuffix(p, byId))
        .join(' & ');
      lines.push({ text: `Parents: ${parentNames}`, size: 13, color: colors.text });
    }
    const children = people.filter((p) => p.fatherId === sharePerson.id || p.motherId === sharePerson.id);
    if (children.length > 0) {
      lines.push({
        text: `${children.length === 1 ? 'Child' : 'Children'}: ${children
          .map((c) => fullNameWithSuffix(c, byId))
          .join(', ')}`,
        size: 13,
        color: colors.text,
      });
    }
    if (extraPhotos.length > 0) {
      lines.push({ text: 'Additional Photos', size: 12, color: colors.textSecondary });
    }

    let y = padding;
    const profileY = hasProfilePhoto ? y : undefined;
    if (hasProfilePhoto) y += profileSize + 18;
    y += 22;
    const positioned = lines.map((line) => {
      const placed = { ...line, x: textX, textAnchor, y };
      y += line.size + 16;
      return placed;
    });

    let thumbsY: number | undefined;
    const columns = Math.max(1, Math.floor((width - padding * 2 + thumbGap) / (thumbSize + thumbGap)));
    if (extraPhotos.length > 0) {
      thumbsY = y - 8;
      const rows = Math.ceil(extraPhotos.length / columns);
      y = thumbsY + rows * thumbSize + (rows - 1) * thumbGap;
    }

    return {
      width,
      height: y + padding - 16,
      lines: positioned,
      profilePhoto: hasProfilePhoto
        ? { uri: photos[0], x: (width - profileSize) / 2, y: profileY!, size: profileSize }
        : undefined,
      extraPhotos: extraPhotos.map((uri, i) => ({
        uri,
        x: padding + (i % columns) * (thumbSize + thumbGap),
        y: thumbsY! + Math.floor(i / columns) * (thumbSize + thumbGap),
        size: thumbSize,
      })),
    };
  }, [sharePerson, byId, people, colors]);

  function handleSharePerson(person: Person) {
    setSharePersonId(person.id);
  }

  // Runs after the render where the off-screen card above has actually
  // mounted with this person's content (setting state inside the press
  // handler and reading `shareCard` there would still see the *previous*
  // render's stale value) — a short extra delay past that gives the SVG a
  // tick to attach its ref before it's captured.
  useEffect(() => {
    if (!sharePersonId || !shareCard || !sharePerson) return;
    const timer = setTimeout(() => {
      if (!shareSvgRef.current) {
        setSharePersonId(null);
        return;
      }
      shareSvgRef.current.toDataURL(
        (base64: string) => {
          exportImage(base64, sharePerson.firstName || 'person')
            .catch((err) => appAlert('Share failed', err instanceof Error ? err.message : String(err)))
            .finally(() => setSharePersonId(null));
        },
        { width: shareCard.width, height: shareCard.height }
      );
    }, 50);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharePersonId, shareCard]);

  const lastNames = useMemo(() => {
    const unique = Array.from(new Set(people.map((p) => p.lastName).filter(Boolean)));
    unique.sort((a, b) => a.localeCompare(b));
    return [ALL_LAST_NAMES, ...unique];
  }, [people]);

  const generations = useMemo(() => computeGenerations(people), [people]);
  const maxGeneration = useMemo(() => {
    let max = 0;
    generations.forEach((g) => {
      max = Math.max(max, g);
    });
    return max;
  }, [generations]);

  const generationChips: (number | typeof ALL_GENERATIONS)[] = useMemo(
    () => [ALL_GENERATIONS, ...Array.from({ length: maxGeneration + 1 }, (_, i) => i)],
    [maxGeneration]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = people.filter((p) => {
      const matchesLastName = lastNameFilter === ALL_LAST_NAMES || p.lastName === lastNameFilter;
      const matchesQuery = !q || searchableText(p).includes(q);
      const matchesGeneration =
        generationFilter === ALL_GENERATIONS || (generations.get(p.id) ?? 0) === generationFilter;
      return matchesLastName && matchesQuery && matchesGeneration;
    });
    result.sort(sortComparator(sortMode));
    return result;
  }, [people, query, lastNameFilter, generationFilter, sortMode, generations]);

  // Sort and filter chips are always the same height, whether or not an
  // option is selected — nothing here expands or reflows on tap. In
  // landscape the label sits above its chips instead of inline with them
  // (see *Stacked styles), since a side column is too narrow for both on
  // one line.
  const searchInput = (
    <TextInput
      style={[styles.search, isLandscape && styles.searchSidebar]}
      placeholder="Search family members"
      placeholderTextColor={colors.textSecondary}
      value={query}
      onChangeText={setQuery}
      clearButtonMode="while-editing"
    />
  );

  const sortSection = (
    <View style={[styles.sortRow, isLandscape && styles.sortRowStacked]}>
      <Text style={styles.sortLabel}>Sort</Text>
      <View style={styles.sortChipsWrap}>
        {SORT_OPTIONS.map((opt) => (
          <Pressable
            key={opt.value}
            style={[styles.sortChip, sortMode === opt.value && styles.chipActive]}
            onPress={() => setSortMode(opt.value)}
          >
            <Text style={[styles.chipText, sortMode === opt.value && styles.chipTextActive]}>{opt.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const lastNameSection = lastNames.length > 2 && (
    <View style={[styles.dropdownRow, isLandscape && styles.dropdownRowStacked]}>
      <Text style={styles.sortLabel}>Last Name</Text>
      <Pressable
        style={[styles.dropdownButton, isLandscape && styles.dropdownButtonFull]}
        onPress={() => setLastNamePickerOpen(true)}
      >
        <Text style={styles.dropdownButtonText} numberOfLines={1}>
          {lastNameFilter}
        </Text>
        <Text style={styles.dropdownCaret}>▾</Text>
      </Pressable>
    </View>
  );

  const separatorSection = (lastNames.length > 2 || maxGeneration > 0) && (
    <View style={[styles.separator, isLandscape && styles.separatorSidebar]} />
  );

  const generationSection = maxGeneration > 0 && (
    <View style={[styles.chipWrapRow, isLandscape && styles.chipWrapRowSidebar]}>
      {generationChips.map((item) => (
        <Pressable
          key={String(item)}
          style={[styles.chip, generationFilter === item && styles.chipActive]}
          onPress={() => setGenerationFilter(item)}
        >
          <Text style={[styles.chipText, generationFilter === item && styles.chipTextActive]}>
            {item === ALL_GENERATIONS ? 'All Gens' : `Gen ${item}`}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const listBody = loading ? (
    <Text style={styles.empty}>Loading…</Text>
  ) : filtered.length === 0 ? (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>No family members yet</Text>
      <Text style={styles.empty}>Tap "+ Add" to start your family tree.</Text>
    </View>
  ) : (
    <FlatList
      data={filtered}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Pressable
            style={styles.rowMain}
            onPress={() => navigation.navigate('PersonForm', { personId: item.id })}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(item.firstName[0] ?? '?').toUpperCase()}
              </Text>
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{fullNameWithSuffix(item, byId)}</Text>
              <Text style={styles.rowSub}>
                {item.birthDate ? `b. ${formatYear(item.birthDate)}` : 'Birth year unknown'}
                {item.deathDate ? ` · d. ${formatYear(item.deathDate)}` : ''}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
          <View style={styles.rowActions}>
            <Pressable
              style={styles.rowActionButton}
              onPress={() => navigation.navigate('FamilyTree', { focusPersonId: item.id })}
            >
              <Text style={styles.rowActionIcon}>🌳</Text>
              <Text style={styles.rowActionLabel}>Go To</Text>
            </Pressable>
            <Pressable
              style={styles.rowActionButton}
              onPress={() => handleSharePerson(item)}
              disabled={sharePersonId === item.id}
            >
              <Text style={styles.rowActionIcon}>{sharePersonId === item.id ? '…' : '📤'}</Text>
              <Text style={styles.rowActionLabel}>Share</Text>
            </Pressable>
          </View>
        </View>
      )}
    />
  );

  return (
    <SafeAreaView style={styles.safe} onLayout={(e) => setContentSize(e.nativeEvent.layout)}>
      <View style={styles.header}>
        <Text style={styles.title}>Your People</Text>
        <Pressable
          style={styles.addButton}
          onPress={() => navigation.navigate('PersonForm', {})}
        >
          <Text style={styles.addButtonText}>+ Add</Text>
        </Pressable>
      </View>

      {isLandscape ? (
        <View style={styles.landscapeBody}>
          <View style={styles.landscapeList}>{listBody}</View>
          <ScrollView style={styles.landscapeFilters} contentContainerStyle={styles.landscapeFiltersContent}>
            {searchInput}
            {sortSection}
            {lastNameSection}
            {separatorSection}
            {generationSection}
          </ScrollView>
        </View>
      ) : (
        <>
          {searchInput}
          {sortSection}
          {lastNameSection}
          {separatorSection}
          {generationSection}
          {listBody}
        </>
      )}

      {/* Off-screen (not display:none — toDataURL needs it actually
         rendered) share card for whichever person "Share" was tapped for,
         snapshotted to PNG by the effect above. */}
      {shareCard && (
        <View style={styles.offscreen} pointerEvents="none">
          <Svg ref={shareSvgRef} width={shareCard.width} height={shareCard.height}>
            <Rect x={0} y={0} width={shareCard.width} height={shareCard.height} fill={colors.surface} />
            {shareCard.profilePhoto && (
              <SvgImage
                x={shareCard.profilePhoto.x}
                y={shareCard.profilePhoto.y}
                width={shareCard.profilePhoto.size}
                height={shareCard.profilePhoto.size}
                href={shareCard.profilePhoto.uri}
                preserveAspectRatio="xMidYMid slice"
              />
            )}
            {shareCard.lines.map((line, i) => (
              <SvgText
                key={i}
                x={line.x}
                y={line.y}
                fontSize={line.size}
                fontWeight={line.bold ? 'bold' : 'normal'}
                fill={line.color}
                textAnchor={line.textAnchor}
              >
                {line.text}
              </SvgText>
            ))}
            {shareCard.extraPhotos.map((photo, i) => (
              <SvgImage
                key={i}
                x={photo.x}
                y={photo.y}
                width={photo.size}
                height={photo.size}
                href={photo.uri}
                preserveAspectRatio="xMidYMid slice"
              />
            ))}
          </Svg>
        </View>
      )}

      <OptionPickerModal
        visible={lastNamePickerOpen}
        title="Filter by Last Name"
        options={lastNames.map((name) => ({ label: name, value: name }))}
        selectedValue={lastNameFilter}
        onClose={() => setLastNamePickerOpen(false)}
        onSelect={(v) => {
          setLastNameFilter(v);
          setLastNamePickerOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const LIST_SIZE_METRICS: Record<ListTextSize, { avatar: number; avatarText: number; rowName: number; rowSub: number }> = {
  small: { avatar: 34, avatarText: 13, rowName: 14, rowSub: 11 },
  medium: { avatar: 38, avatarText: 14.5, rowName: 15.5, rowSub: 12 },
  large: { avatar: 42, avatarText: 16, rowName: 17, rowSub: 13 },
};

function makeStyles(colors: ThemeColors, listTextSize: ListTextSize) {
  const size = LIST_SIZE_METRICS[listTextSize];
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 8,
    },
    title: { fontSize: 28, fontWeight: '700', color: colors.text },
    addButton: {
      backgroundColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
    },
    addButtonText: { color: colors.primaryText, fontWeight: '600' },
    search: {
      marginHorizontal: 16,
      marginBottom: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      fontSize: 16,
      color: colors.text,
    },
    searchSidebar: { marginHorizontal: 0, marginBottom: 12 },
    sortRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingBottom: 10,
      gap: 8,
    },
    // In the landscape sidebar, the label sits above its chips (which wrap
    // in their own row below) instead of inline — a side column isn't wide
    // enough for both on one line.
    sortRowStacked: { flexDirection: 'column', alignItems: 'flex-start', paddingHorizontal: 0, gap: 6 },
    sortChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    sortLabel: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, textTransform: 'uppercase' },
    dropdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingBottom: 10,
      gap: 8,
    },
    dropdownRowStacked: { flexDirection: 'column', alignItems: 'flex-start', paddingHorizontal: 0, gap: 6 },
    dropdownButton: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: colors.surfaceAlt,
      gap: 6,
    },
    dropdownButtonFull: { alignSelf: 'stretch' },
    dropdownButtonText: { fontSize: 13, fontWeight: '600', color: colors.text, flexShrink: 1 },
    dropdownCaret: { fontSize: 11, color: colors.textSecondary },
    separator: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      marginHorizontal: 16,
      marginBottom: 10,
    },
    separatorSidebar: { marginHorizontal: 0 },
    sortChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colors.surfaceAlt,
    },
    chipWrapRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: 16,
      paddingBottom: 10,
      gap: 8,
    },
    chipWrapRowSidebar: { paddingHorizontal: 0 },
    // Filters move into this right-hand column only in landscape — the list
    // (left, flex: 1) keeps the bulk of the space, and the sidebar scrolls
    // independently in case a tall generation-chip list doesn't fit the
    // short landscape height.
    landscapeBody: { flex: 1, flexDirection: 'row' },
    landscapeList: { flex: 1 },
    landscapeFilters: {
      width: 190,
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: colors.border,
    },
    landscapeFiltersContent: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 24 },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colors.surfaceAlt,
    },
    chipActive: { backgroundColor: colors.primary },
    chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
    chipTextActive: { color: colors.primaryText },
    list: { paddingHorizontal: 16, paddingBottom: 24 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    rowActions: { flexDirection: 'row', gap: 6, marginLeft: 8 },
    rowActionButton: {
      minWidth: 46,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 10,
      backgroundColor: colors.surfaceAlt,
    },
    rowActionIcon: { fontSize: 14 },
    rowActionLabel: { fontSize: 9, fontWeight: '600', color: colors.textSecondary, marginTop: 1 },
    offscreen: { position: 'absolute', left: -9999, top: -9999 },
    avatar: {
      width: size.avatar,
      height: size.avatar,
      borderRadius: size.avatar / 2,
      backgroundColor: colors.avatar,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    avatarText: { color: colors.primaryText, fontWeight: '700', fontSize: size.avatarText },
    rowText: { flex: 1 },
    rowName: { fontSize: size.rowName, fontWeight: '600', color: colors.text },
    rowSub: { fontSize: size.rowSub, color: colors.textSecondary, marginTop: 2 },
    chevron: { fontSize: 22, color: colors.textSecondary },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 6, color: colors.text },
    empty: { color: colors.textSecondary, textAlign: 'center' },
  });
}
