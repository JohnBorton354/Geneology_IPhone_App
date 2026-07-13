import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, FlatList, Pressable, StyleSheet, SafeAreaView } from 'react-native';
import { Person } from '../types/person';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { parseIsoDate } from '../utils/date';
import { fullNameWithSuffix } from '../utils/personName';
import AppModal from './AppModal';

interface Props {
  visible: boolean;
  title: string;
  candidates: Person[];
  onSelect: (personId: string | undefined) => void;
  onClose: () => void;
}

const ALL_YEAR_RANGES = 'all';
const YEAR_BUCKET_SIZE = 50;
type SortMode = 'firstName' | 'lastName' | 'birthDate';

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'firstName', label: 'First Name' },
  { value: 'lastName', label: 'Last Name' },
  { value: 'birthDate', label: 'Birth Year' },
];

function fullName(p: Person) {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

function sortComparator(mode: SortMode) {
  return (a: Person, b: Person) => {
    if (mode === 'lastName') {
      return `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`);
    }
    if (mode === 'birthDate') {
      if (!a.birthDate && !b.birthDate) return fullName(a).localeCompare(fullName(b));
      if (!a.birthDate) return 1;
      if (!b.birthDate) return -1;
      return a.birthDate.localeCompare(b.birthDate);
    }
    return fullName(a).localeCompare(fullName(b));
  };
}

function yearBucketFor(birthDate?: string): string | undefined {
  const year = parseIsoDate(birthDate)?.year;
  if (year === undefined) return undefined;
  const start = Math.floor(year / YEAR_BUCKET_SIZE) * YEAR_BUCKET_SIZE;
  return `${start}–${start + YEAR_BUCKET_SIZE - 1}`;
}

export default function PersonPickerModal({ visible, title, candidates, onSelect, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('firstName');
  const [yearRangeFilter, setYearRangeFilter] = useState(ALL_YEAR_RANGES);
  const byId = useMemo(() => new Map(candidates.map((p) => [p.id, p])), [candidates]);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setSortMode('firstName');
      setYearRangeFilter(ALL_YEAR_RANGES);
    }
  }, [visible]);

  const yearBuckets = useMemo(() => {
    const unique = Array.from(
      new Set(candidates.map((p) => yearBucketFor(p.birthDate)).filter((b): b is string => !!b))
    );
    unique.sort();
    return unique;
  }, [candidates]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = candidates.filter((p) => {
      const matchesQuery = !q || fullName(p).toLowerCase().includes(q);
      const matchesYearRange = yearRangeFilter === ALL_YEAR_RANGES || yearBucketFor(p.birthDate) === yearRangeFilter;
      return matchesQuery && matchesYearRange;
    });
    result.sort(sortComparator(sortMode));
    return result;
  }, [candidates, query, yearRangeFilter, sortMode]);

  return (
    <AppModal visible={visible} onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={onClose}>
            <Text style={styles.done}>Done</Text>
          </Pressable>
        </View>
        {candidates.length > 6 && (
          <>
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search by name"
              placeholderTextColor={colors.textSecondary}
              autoCorrect={false}
              clearButtonMode="while-editing"
            />
            <View style={styles.sortRow}>
              <Text style={styles.sortLabel}>Sort</Text>
              {SORT_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.value}
                  style={[styles.chip, sortMode === opt.value && styles.chipActive]}
                  onPress={() => setSortMode(opt.value)}
                >
                  <Text style={[styles.chipText, sortMode === opt.value && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {yearBuckets.length > 1 && (
              <View style={styles.chipWrapRow}>
                {[ALL_YEAR_RANGES, ...yearBuckets].map((item) => (
                  <Pressable
                    key={item}
                    style={[styles.chip, yearRangeFilter === item && styles.chipActive]}
                    onPress={() => setYearRangeFilter(item)}
                  >
                    <Text style={[styles.chipText, yearRangeFilter === item && styles.chipTextActive]}>
                      {item === ALL_YEAR_RANGES ? 'All Years' : item}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
        {filtered.length === 0 ? (
          <Text style={styles.noResults}>No matches</Text>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <Pressable
                style={styles.row}
                onPress={() => {
                  onSelect(undefined);
                  onClose();
                }}
              >
                <Text style={styles.rowTextNone}>None</Text>
              </Pressable>
            }
            renderItem={({ item }) => (
              <Pressable
                style={styles.row}
                onPress={() => {
                  onSelect(item.id);
                  onClose();
                }}
              >
                <Text style={styles.rowText}>{fullNameWithSuffix(item, byId)}</Text>
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </AppModal>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    title: { fontSize: 17, fontWeight: '700', color: colors.text },
    done: { color: colors.primary, fontSize: 16, fontWeight: '600' },
    search: {
      marginHorizontal: 12,
      marginTop: 12,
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
      flexWrap: 'wrap',
      paddingHorizontal: 12,
      paddingTop: 10,
      gap: 6,
    },
    sortLabel: { fontSize: 11, fontWeight: '600', color: colors.textSecondary, textTransform: 'uppercase' },
    chipWrapRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: 12,
      paddingTop: 8,
      paddingBottom: 4,
      gap: 6,
    },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
    },
    chipActive: { backgroundColor: colors.primary },
    chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
    chipTextActive: { color: colors.primaryText },
    noResults: { padding: 24, textAlign: 'center', color: colors.textSecondary },
    row: {
      paddingHorizontal: 16,
      paddingVertical: 14,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowText: { fontSize: 16, color: colors.text },
    rowTextNone: { fontSize: 16, color: colors.textSecondary, fontStyle: 'italic' },
  });
}
