import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, FlatList, Pressable, StyleSheet, SafeAreaView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import AppModal from './AppModal';

export interface Option {
  label: string;
  value: string;
}

interface Props {
  visible: boolean;
  title: string;
  options: Option[];
  selectedValue?: string;
  onSelect: (value: string) => void;
  onClose: () => void;
  searchPlaceholder?: string;
}

export default function OptionPickerModal({
  visible,
  title,
  options,
  selectedValue,
  onSelect,
  onClose,
  searchPlaceholder,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <AppModal visible={visible} onRequestClose={onClose} transparent>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose}>
              <Text style={styles.done}>Done</Text>
            </Pressable>
          </View>
          {options.length > 8 && (
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder={searchPlaceholder ?? `Search ${title.toLowerCase()}`}
              placeholderTextColor={colors.textSecondary}
              autoCorrect={false}
              autoCapitalize="words"
              clearButtonMode="while-editing"
            />
          )}
          {filtered.length === 0 ? (
            <Text style={styles.noResults}>No matches</Text>
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.value}
              keyboardShouldPersistTaps="handled"
              getItemLayout={(_, index) => ({ length: 48, offset: 48 * index, index })}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.row}
                  onPress={() => {
                    onSelect(item.value);
                  }}
                >
                  <Text
                    style={[styles.rowText, item.value === selectedValue && styles.rowTextSelected]}
                  >
                    {item.label}
                  </Text>
                  {item.value === selectedValue && <Text style={styles.checkmark}>✓</Text>}
                </Pressable>
              )}
            />
          )}
        </SafeAreaView>
      </View>
    </AppModal>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      maxHeight: '70%',
    },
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
      height: 48,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowText: { fontSize: 16, color: colors.text },
    rowTextSelected: { color: colors.primary, fontWeight: '700' },
    checkmark: { color: colors.primary, fontWeight: '700' },
  });
}
