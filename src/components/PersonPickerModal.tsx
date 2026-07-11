import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, FlatList, Pressable, StyleSheet, SafeAreaView } from 'react-native';
import { Person } from '../types/person';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import AppModal from './AppModal';

interface Props {
  visible: boolean;
  title: string;
  candidates: Person[];
  onSelect: (personId: string | undefined) => void;
  onClose: () => void;
}

function fullName(p: Person) {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

export default function PersonPickerModal({ visible, title, candidates, onSelect, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((p) => fullName(p).toLowerCase().includes(q));
  }, [candidates, query]);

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
          <TextInput
            style={styles.search}
            value={query}
            onChangeText={setQuery}
            placeholder="Search by name"
            placeholderTextColor={colors.textSecondary}
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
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
                <Text style={styles.rowText}>{fullName(item)}</Text>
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
      margin: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      fontSize: 16,
      color: colors.text,
    },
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
