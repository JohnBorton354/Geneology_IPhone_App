import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  TextInput,
  SafeAreaView,
} from 'react-native';
import type { TabScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { Person } from '../types/person';
import { formatYear } from '../utils/date';
import { computeGenerations } from '../utils/treeLayout';
import { useListSettings, ListTextSize } from '../storage/ListSettingsContext';
import OptionPickerModal from '../components/OptionPickerModal';
import { fullNameWithSuffix } from '../utils/personName';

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
  const [query, setQuery] = useState('');
  const [lastNameFilter, setLastNameFilter] = useState(ALL_LAST_NAMES);
  const [generationFilter, setGenerationFilter] = useState<number | typeof ALL_GENERATIONS>(ALL_GENERATIONS);
  const [sortMode, setSortMode] = useState<SortMode>('firstName');
  const [lastNamePickerOpen, setLastNamePickerOpen] = useState(false);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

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

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Family Tree</Text>
        <Pressable
          style={styles.addButton}
          onPress={() => navigation.navigate('PersonForm', {})}
        >
          <Text style={styles.addButtonText}>+ Add</Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.search}
        placeholder="Search family members"
        placeholderTextColor={colors.textSecondary}
        value={query}
        onChangeText={setQuery}
        clearButtonMode="while-editing"
      />

      {/* Sort and filter chips are always the same height, whether or not
         an option is selected — nothing here expands or reflows on tap. */}
      <View style={styles.sortRow}>
        <Text style={styles.sortLabel}>Sort</Text>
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

      {lastNames.length > 2 && (
        <View style={styles.dropdownRow}>
          <Text style={styles.sortLabel}>Last Name</Text>
          <Pressable style={styles.dropdownButton} onPress={() => setLastNamePickerOpen(true)}>
            <Text style={styles.dropdownButtonText} numberOfLines={1}>
              {lastNameFilter}
            </Text>
            <Text style={styles.dropdownCaret}>▾</Text>
          </Pressable>
        </View>
      )}

      {(lastNames.length > 2 || maxGeneration > 0) && <View style={styles.separator} />}

      {maxGeneration > 0 && (
        <View style={styles.chipWrapRow}>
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
      )}

      {loading ? (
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
            <Pressable
              style={styles.row}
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
          )}
        />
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
    sortRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingBottom: 10,
      gap: 8,
    },
    sortLabel: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, textTransform: 'uppercase' },
    dropdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingBottom: 10,
      gap: 8,
    },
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
    dropdownButtonText: { fontSize: 13, fontWeight: '600', color: colors.text, flexShrink: 1 },
    dropdownCaret: { fontSize: 11, color: colors.textSecondary },
    separator: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      marginHorizontal: 16,
      marginBottom: 10,
    },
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
