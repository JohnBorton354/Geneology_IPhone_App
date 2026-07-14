import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, SafeAreaView, FlatList } from 'react-native';
import type { TabScreenProps } from '../types/navigation';
import { useForest } from '../storage/ForestContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { FamilyTree } from '../types/forest';
import { appAlert } from '../components/AppAlert';
import AppModal from '../components/AppModal';
import PersonPickerModal from '../components/PersonPickerModal';

type Props = TabScreenProps<'Forest'>;

export default function ForestScreen({}: Props) {
  const { trees, selectedTreeIds, loading, createTree, renameTree, deleteTree, toggleTreeSelected, mergeTrees, splitTree } =
    useForest();
  const { colors } = useTheme();
  // On a rotated/landscape iPhone (or a wide tablet/Mac window) there's
  // room for tree cards side by side instead of one long vertical list.
  // Measured via onLayout rather than useWindowDimensions(), which on the
  // Windows web preview reports the real browser window's size — always
  // landscape-shaped — instead of the clipped phone-frame's actual size.
  const [contentSize, setContentSize] = useState({ width: 0, height: 0 });
  const twoColumns = contentSize.width > contentSize.height;
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [newTreeName, setNewTreeName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [namePrompt, setNamePrompt] = useState<{ kind: 'merge' | 'split'; defaultName: string; splitRootId?: string } | null>(
    null
  );
  const [splitPickerOpen, setSplitPickerOpen] = useState(false);

  const selectedTrees = trees.filter((t) => selectedTreeIds.includes(t.id));

  function handleCreate() {
    const name = newTreeName.trim();
    if (!name) return;
    createTree(name);
    setNewTreeName('');
  }

  function startRename(tree: FamilyTree) {
    setEditingId(tree.id);
    setEditingName(tree.name);
  }

  function commitRename() {
    if (editingId) renameTree(editingId, editingName);
    setEditingId(null);
  }

  function confirmDelete(tree: FamilyTree) {
    appAlert(
      'Delete Tree',
      `Delete "${tree.name}" and all ${tree.people.length} ${tree.people.length === 1 ? 'person' : 'people'} in it? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteTree(tree.id) },
      ]
    );
  }

  function confirmMerge() {
    appAlert(
      'Merge Trees',
      `Combine ${selectedTrees.map((t) => `"${t.name}"`).join(', ')} into one new tree? The originals will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Merge',
          onPress: () => setNamePrompt({ kind: 'merge', defaultName: selectedTrees.map((t) => t.name).join(' + ') }),
        },
      ]
    );
  }

  function handlePickSplitRoot(personId?: string) {
    setSplitPickerOpen(false);
    if (!personId) return;
    const source = selectedTrees[0];
    const person = source?.people.find((p) => p.id === personId);
    setNamePrompt({
      kind: 'split',
      splitRootId: personId,
      defaultName: person ? `${person.firstName} ${person.lastName}'s Branch` : 'Split Tree',
    });
  }

  function handleNamePromptConfirm(name: string) {
    if (!namePrompt) return;
    if (namePrompt.kind === 'merge') {
      mergeTrees(selectedTreeIds, name);
    } else if (namePrompt.kind === 'split' && namePrompt.splitRootId) {
      splitTree(selectedTrees[0].id, namePrompt.splitRootId, name);
    }
    setNamePrompt(null);
  }

  return (
    <SafeAreaView style={styles.safe} onLayout={(e) => setContentSize(e.nativeEvent.layout)}>
      <View style={styles.header}>
        <Text style={styles.title}>Your Forest</Text>
      </View>
      <Text style={styles.subtitle}>
        Keep separate family trees — one per side of the family, or per research project. Check a tree to include
        it in the List, Tree, Map, and Share tabs; check more than one to combine them there.
      </Text>

      {(selectedTreeIds.length >= 2 || selectedTreeIds.length === 1) && (
        <View style={styles.actionRow}>
          {selectedTreeIds.length >= 2 && (
            <Pressable style={styles.actionButton} onPress={confirmMerge}>
              <Text style={styles.actionButtonText}>Merge Trees</Text>
            </Pressable>
          )}
          {selectedTreeIds.length === 1 && (
            <Pressable style={styles.actionButton} onPress={() => setSplitPickerOpen(true)}>
              <Text style={styles.actionButtonText}>Split Tree</Text>
            </Pressable>
          )}
        </View>
      )}

      {loading ? (
        <Text style={styles.empty}>Loading…</Text>
      ) : (
        <FlatList
          key={twoColumns ? 'two-col' : 'one-col'}
          data={trees}
          keyExtractor={(t) => t.id}
          numColumns={twoColumns ? 2 : 1}
          columnWrapperStyle={twoColumns ? styles.columnWrap : undefined}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const isSelected = selectedTreeIds.includes(item.id);
            const isEditing = editingId === item.id;
            return (
              <Pressable
                style={[styles.card, twoColumns && styles.cardHalf, isSelected && styles.cardSelected]}
                onPress={() => toggleTreeSelected(item.id)}
              >
                <View style={styles.checkboxBox}>
                  {isSelected && <View style={[styles.checkboxFill, { backgroundColor: item.color }]} />}
                </View>
                <View style={[styles.colorSwatch, { backgroundColor: item.color }]} />
                <View style={styles.cardBody}>
                  {isEditing ? (
                    <TextInput
                      style={styles.renameInput}
                      value={editingName}
                      onChangeText={setEditingName}
                      autoFocus
                      onSubmitEditing={commitRename}
                      onBlur={commitRename}
                      onPressIn={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        startRename(item);
                      }}
                    >
                      <Text style={styles.cardName} numberOfLines={1}>
                        {item.name}
                      </Text>
                    </Pressable>
                  )}
                  <Text style={styles.cardMeta}>
                    {item.people.length} {item.people.length === 1 ? 'person' : 'people'}
                  </Text>
                </View>
                <Pressable
                  style={styles.deleteButton}
                  onPress={(e) => {
                    e.stopPropagation();
                    confirmDelete(item);
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.deleteButtonText}>Delete</Text>
                </Pressable>
              </Pressable>
            );
          }}
          ListEmptyComponent={<Text style={styles.empty}>No trees yet — create one below.</Text>}
        />
      )}

      <View style={styles.createRow}>
        <TextInput
          style={styles.createInput}
          placeholder="New tree name (e.g. Mom's Side)"
          placeholderTextColor={colors.textSecondary}
          value={newTreeName}
          onChangeText={setNewTreeName}
          onSubmitEditing={handleCreate}
          returnKeyType="done"
        />
        <Pressable style={styles.createButton} onPress={handleCreate}>
          <Text style={styles.createButtonText}>+ Create</Text>
        </Pressable>
      </View>

      <PersonPickerModal
        visible={splitPickerOpen}
        title="Split Off Whose Branch?"
        candidates={selectedTrees[0]?.people ?? []}
        onClose={() => setSplitPickerOpen(false)}
        onSelect={handlePickSplitRoot}
      />

      <NamePromptModal
        visible={namePrompt !== null}
        title={namePrompt?.kind === 'merge' ? 'Name the Merged Tree' : 'Name the Split-Off Tree'}
        defaultValue={namePrompt?.defaultName ?? ''}
        colors={colors}
        onCancel={() => setNamePrompt(null)}
        onConfirm={handleNamePromptConfirm}
      />
    </SafeAreaView>
  );
}

function NamePromptModal({
  visible,
  title,
  defaultValue,
  colors,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  defaultValue: string;
  colors: ThemeColors;
  onCancel: () => void;
  onConfirm: (name: string) => void;
}) {
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [value, setValue] = useState(defaultValue);

  // Re-seed the field with the caller's suggested default each time a new
  // prompt is opened, rather than carrying over whatever was typed last.
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) setValue(defaultValue);
  }

  return (
    <AppModal visible={visible} onRequestClose={onCancel} transparent>
      <View style={styles.promptBackdrop}>
        <View style={styles.promptCard}>
          <Text style={styles.promptTitle}>{title}</Text>
          <TextInput
            style={styles.promptInput}
            value={value}
            onChangeText={setValue}
            placeholder="Tree name"
            placeholderTextColor={colors.textSecondary}
            autoFocus
          />
          <View style={styles.promptButtonRow}>
            <Pressable style={styles.promptCancelButton} onPress={onCancel}>
              <Text style={styles.promptCancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={styles.promptConfirmButton} onPress={() => onConfirm(value)}>
              <Text style={styles.promptConfirmText}>Confirm</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </AppModal>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
    title: { fontSize: 28, fontWeight: '700', color: colors.text },
    subtitle: { fontSize: 13, color: colors.textSecondary, paddingHorizontal: 16, paddingBottom: 10, lineHeight: 18 },
    list: { paddingHorizontal: 16, paddingBottom: 12 },
    columnWrap: { gap: 10 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 12,
      padding: 12,
      marginBottom: 10,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    cardHalf: { flex: 1, maxWidth: '50%' },
    cardSelected: { borderColor: colors.primary },
    checkboxBox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
    },
    checkboxFill: { width: 12, height: 12, borderRadius: 3 },
    colorSwatch: { width: 10, height: 34, borderRadius: 5, marginRight: 10 },
    cardBody: { flex: 1 },
    cardName: { fontSize: 16, fontWeight: '600', color: colors.text },
    cardMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    renameInput: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.text,
      borderBottomWidth: 1,
      borderBottomColor: colors.primary,
      paddingVertical: 2,
    },
    deleteButton: { paddingHorizontal: 4, paddingVertical: 2, marginLeft: 8 },
    deleteButtonText: { fontSize: 11, fontWeight: '600', color: colors.danger },
    empty: { color: colors.textSecondary, textAlign: 'center', marginTop: 24, paddingHorizontal: 32 },
    createRow: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    createInput: {
      flex: 1,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      fontSize: 15,
      color: colors.text,
    },
    createButton: {
      backgroundColor: colors.primary,
      borderRadius: 10,
      paddingHorizontal: 16,
      justifyContent: 'center',
    },
    createButtonText: { color: colors.primaryText, fontWeight: '700' },
    actionRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
    actionButton: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 10,
      alignItems: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    actionButtonText: { fontSize: 13, fontWeight: '700', color: colors.primary },
    promptBackdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.4)',
      padding: 32,
    },
    promptCard: {
      width: '100%',
      maxWidth: 320,
      backgroundColor: colors.surface,
      borderRadius: 14,
      padding: 20,
    },
    promptTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 12, textAlign: 'center' },
    promptInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
      color: colors.text,
      backgroundColor: colors.background,
    },
    promptButtonRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
    promptCancelButton: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: colors.surfaceAlt },
    promptCancelText: { fontSize: 14, fontWeight: '600', color: colors.text },
    promptConfirmButton: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: colors.primary },
    promptConfirmText: { fontSize: 14, fontWeight: '700', color: colors.primaryText },
  });
}
