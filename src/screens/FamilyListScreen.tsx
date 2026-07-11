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
import { formatDisplayDate } from '../utils/date';

type Props = TabScreenProps<'FamilyList'>;

function fullName(p: Person) {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

function searchableText(p: Person) {
  return [p.firstName, p.middleName, p.lastName, p.maidenName].filter(Boolean).join(' ').toLowerCase();
}

const ALL_LAST_NAMES = 'All';

export default function FamilyListScreen({ navigation }: Props) {
  const { people, loading } = usePeople();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState('');
  const [lastNameFilter, setLastNameFilter] = useState(ALL_LAST_NAMES);

  const lastNames = useMemo(() => {
    const unique = Array.from(new Set(people.map((p) => p.lastName).filter(Boolean)));
    unique.sort((a, b) => a.localeCompare(b));
    return [ALL_LAST_NAMES, ...unique];
  }, [people]);

  const filtered = useMemo(() => {
    const sorted = [...people].sort((a, b) => fullName(a).localeCompare(fullName(b)));
    const q = query.trim().toLowerCase();
    return sorted.filter((p) => {
      const matchesLastName = lastNameFilter === ALL_LAST_NAMES || p.lastName === lastNameFilter;
      const matchesQuery = !q || searchableText(p).includes(q);
      return matchesLastName && matchesQuery;
    });
  }, [people, query, lastNameFilter]);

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

      {lastNames.length > 2 && (
        <FlatList
          horizontal
          data={lastNames}
          keyExtractor={(item) => item}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          renderItem={({ item }) => (
            <Pressable
              style={[styles.chip, lastNameFilter === item && styles.chipActive]}
              onPress={() => setLastNameFilter(item)}
            >
              <Text style={[styles.chipText, lastNameFilter === item && styles.chipTextActive]}>
                {item}
              </Text>
            </Pressable>
          )}
        />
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
                <Text style={styles.rowName}>{fullName(item)}</Text>
                <Text style={styles.rowSub}>
                  {item.birthDate ? `b. ${formatDisplayDate(item.birthDate)}` : 'Birth date unknown'}
                  {item.deathDate ? ` · d. ${formatDisplayDate(item.deathDate)}` : ''}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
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
    chipRow: { paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colors.surfaceAlt,
      marginRight: 8,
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
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.avatar,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    avatarText: { color: colors.primaryText, fontWeight: '700', fontSize: 16 },
    rowText: { flex: 1 },
    rowName: { fontSize: 17, fontWeight: '600', color: colors.text },
    rowSub: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
    chevron: { fontSize: 22, color: colors.textSecondary },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 6, color: colors.text },
    empty: { color: colors.textSecondary, textAlign: 'center' },
  });
}
