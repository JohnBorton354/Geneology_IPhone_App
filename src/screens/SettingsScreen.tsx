import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, SafeAreaView, ScrollView, Switch } from 'react-native';
import type { TabScreenProps } from '../types/navigation';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors, ThemeName, THEME_LABELS, THEMES } from '../theme/colors';
import { useTreeSettings } from '../storage/TreeSettingsContext';
import { TREE_NAME_STYLES, TREE_NAME_STYLE_LABELS, exampleTreeName } from '../utils/treeName';
import { useListSettings, LIST_TEXT_SIZES, LIST_TEXT_SIZE_LABELS } from '../storage/ListSettingsContext';

type Props = TabScreenProps<'Settings'>;

const THEME_ORDER: ThemeName[] = ['default', 'dark', 'nature'];

const THEME_DESCRIPTIONS: Record<ThemeName, string> = {
  default: 'The original light blue look.',
  dark: 'Low-light, easy on the eyes.',
  nature: 'Warm greens, an organic feel.',
};

export default function SettingsScreen({}: Props) {
  const { themeName, colors, setThemeName } = useTheme();
  const { nameStyle, setNameStyle, showTreePhotos, setShowTreePhotos } = useTreeSettings();
  const { listTextSize, setListTextSize } = useListSettings();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Color Scheme</Text>
        {THEME_ORDER.map((name) => {
          const preview = THEMES[name];
          const selected = name === themeName;
          return (
            <Pressable
              key={name}
              style={[styles.card, selected && styles.cardSelected]}
              onPress={() => setThemeName(name)}
            >
              <View style={styles.swatchRow}>
                <View style={[styles.swatch, { backgroundColor: preview.background }]} />
                <View style={[styles.swatch, { backgroundColor: preview.primary }]} />
                <View style={[styles.swatch, { backgroundColor: preview.surfaceAlt }]} />
              </View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{THEME_LABELS[name]}</Text>
                <Text style={styles.cardBody}>{THEME_DESCRIPTIONS[name]}</Text>
              </View>
              <Text style={[styles.checkmark, !selected && styles.checkmarkHidden]}>✓</Text>
            </Pressable>
          );
        })}

        <Text style={[styles.sectionTitle, { marginTop: 20 }]}>Tree Names</Text>
        <Text style={styles.sectionHint}>How names appear on nodes in the Tree tab. Tap a person there to see their full details.</Text>
        {TREE_NAME_STYLES.map((style) => {
          const selected = style === nameStyle;
          return (
            <Pressable
              key={style}
              style={[styles.card, selected && styles.cardSelected]}
              onPress={() => setNameStyle(style)}
            >
              <View style={styles.exampleBadge}>
                <Text style={styles.exampleBadgeText}>{exampleTreeName(style)}</Text>
              </View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{TREE_NAME_STYLE_LABELS[style]}</Text>
              </View>
              <Text style={[styles.checkmark, !selected && styles.checkmarkHidden]}>✓</Text>
            </Pressable>
          );
        })}

        <Text style={[styles.sectionTitle, { marginTop: 20 }]}>Tree Photos</Text>
        <Text style={styles.sectionHint}>
          Show each person's profile picture right on their node in the Tree tab, instead of just their name.
        </Text>
        <View style={styles.card}>
          <View style={styles.cardText}>
            <Text style={styles.cardTitle}>Show Profile Pictures</Text>
          </View>
          <Switch
            value={showTreePhotos}
            onValueChange={setShowTreePhotos}
            trackColor={{ true: colors.primary }}
          />
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 20 }]}>List Text Size</Text>
        <Text style={styles.sectionHint}>How large names and details appear in the List tab.</Text>
        {LIST_TEXT_SIZES.map((size) => {
          const selected = size === listTextSize;
          return (
            <Pressable
              key={size}
              style={[styles.card, selected && styles.cardSelected]}
              onPress={() => setListTextSize(size)}
            >
              <View style={styles.exampleBadge}>
                <Text style={[styles.exampleBadgeText, { fontSize: size === 'small' ? 12 : size === 'medium' ? 15 : 18 }]}>
                  Aa
                </Text>
              </View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{LIST_TEXT_SIZE_LABELS[size]}</Text>
              </View>
              <Text style={[styles.checkmark, !selected && styles.checkmarkHidden]}>✓</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
    title: { fontSize: 28, fontWeight: '700', color: colors.text },
    content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
    sectionTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 8,
      textTransform: 'uppercase',
    },
    sectionHint: { fontSize: 12, color: colors.textSecondary, marginBottom: 10, lineHeight: 16 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 12,
      padding: 14,
      marginBottom: 12,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    cardSelected: { borderColor: colors.primary },
    swatchRow: { flexDirection: 'row', marginRight: 14 },
    swatch: {
      width: 18,
      height: 36,
      borderRadius: 6,
      marginRight: 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    exampleBadge: {
      minWidth: 76,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 8,
      marginRight: 14,
    },
    exampleBadgeText: { fontSize: 13, fontWeight: '700', color: colors.text },
    cardText: { flex: 1 },
    cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    cardBody: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
    checkmark: { fontSize: 20, fontWeight: '700', color: colors.primary, marginLeft: 8 },
    checkmarkHidden: { opacity: 0 },
  });
}
