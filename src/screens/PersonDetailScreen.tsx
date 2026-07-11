import React, { useLayoutEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert } from 'react-native';
import type { RootStackScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { Person } from '../types/person';
import PersonPickerModal from '../components/PersonPickerModal';
import { formatDisplayDate } from '../utils/date';

type ParentRole = 'fatherId' | 'motherId';

type Props = RootStackScreenProps<'PersonDetail'>;

function fullName(p?: Person) {
  if (!p) return 'Unknown';
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

export default function PersonDetailScreen({ route, navigation }: Props) {
  const { personId } = route.params;
  const { getPerson, people, deletePerson, updatePerson } = usePeople();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const person = getPerson(personId);
  const [addingChildRole, setAddingChildRole] = useState<ParentRole | null>(null);

  const father = person?.fatherId ? getPerson(person.fatherId) : undefined;
  const mother = person?.motherId ? getPerson(person.motherId) : undefined;
  const spouse = person?.spouseId ? getPerson(person.spouseId) : undefined;
  const children = useMemo(
    () => people.filter((p) => p.fatherId === personId || p.motherId === personId),
    [people, personId]
  );
  const childCandidates = useMemo(
    () => people.filter((p) => p.id !== personId),
    [people, personId]
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      title: person ? fullName(person) : 'Person',
      headerRight: () =>
        person ? (
          <Pressable
            style={({ pressed }) => [styles.editButton, pressed && styles.editButtonPressed]}
            onPress={() => navigation.navigate('PersonForm', { personId })}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${fullName(person)}`}
          >
            <Text style={styles.editButtonText}>Edit</Text>
          </Pressable>
        ) : null,
    });
  }, [navigation, person, personId, styles]);

  if (!person) {
    return (
      <View style={styles.center}>
        <Text>This person no longer exists.</Text>
      </View>
    );
  }

  function startAddChild() {
    if (person!.gender === 'male') {
      setAddingChildRole('fatherId');
      return;
    }
    if (person!.gender === 'female') {
      setAddingChildRole('motherId');
      return;
    }
    Alert.alert('Add Child', `Add this child as the father or mother's side?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'As Father', onPress: () => setAddingChildRole('fatherId') },
      { text: 'As Mother', onPress: () => setAddingChildRole('motherId') },
    ]);
  }

  function handlePickChild(childId?: string) {
    const role = addingChildRole;
    setAddingChildRole(null);
    if (!childId || !role) return;
    const child = getPerson(childId);
    if (!child) return;
    updatePerson({ ...child, [role]: personId });
  }

  function handleRemoveChild(child: Person) {
    Alert.alert('Remove Child', `Remove ${fullName(child)} as a child of ${fullName(person)}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          updatePerson({
            ...child,
            fatherId: child.fatherId === personId ? undefined : child.fatherId,
            motherId: child.motherId === personId ? undefined : child.motherId,
          });
        },
      },
    ]);
  }

  function handleDelete() {
    Alert.alert(
      'Delete Person',
      `Remove ${fullName(person)} from the family tree? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deletePerson(personId);
            navigation.goBack();
          },
        },
      ]
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.heroAvatar}>
        <Text style={styles.heroAvatarText}>{(person.firstName[0] ?? '?').toUpperCase()}</Text>
      </View>
      <Text style={styles.name}>{fullName(person)}</Text>
      {!!person.maidenName && <Text style={styles.maiden}>née {person.maidenName}</Text>}

      <View style={styles.card}>
        <InfoRow styles={styles} label="Born" value={formatDisplayDate(person.birthDate)} />
        <InfoRow styles={styles} label="Birth City" value={person.birthCity} />
        <InfoRow styles={styles} label="Birth State" value={person.birthState} />
        <InfoRow styles={styles} label="Birth Country" value={person.birthCountry} />
        <InfoRow styles={styles} label="Died" value={formatDisplayDate(person.deathDate)} />
        <InfoRow styles={styles} label="Maiden Name" value={person.maidenName} />
      </View>

      <Text style={styles.sectionTitle}>Family</Text>
      <View style={styles.card}>
        <RelationRow
          styles={styles}
          label="Father"
          person={father}
          onPress={father ? () => navigation.push('PersonDetail', { personId: father.id }) : undefined}
        />
        <RelationRow
          styles={styles}
          label="Mother"
          person={mother}
          onPress={mother ? () => navigation.push('PersonDetail', { personId: mother.id }) : undefined}
        />
        <RelationRow
          styles={styles}
          label="Spouse"
          person={spouse}
          onPress={spouse ? () => navigation.push('PersonDetail', { personId: spouse.id }) : undefined}
        />
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { marginTop: 0 }]}>Children</Text>
        <Pressable onPress={startAddChild}>
          <Text style={styles.addChildLink}>+ Add Child</Text>
        </Pressable>
      </View>
      {children.length > 0 && (
        <View style={styles.card}>
          {children.map((child) => (
            <View key={child.id} style={styles.relationRow}>
              <Pressable
                style={styles.childNamePress}
                onPress={() => navigation.push('PersonDetail', { personId: child.id })}
              >
                <Text style={[styles.infoValue, styles.link]}>{fullName(child)}</Text>
              </Pressable>
              <Pressable onPress={() => handleRemoveChild(child)} hitSlop={8}>
                <Text style={styles.removeLink}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <PersonPickerModal
        visible={addingChildRole !== null}
        title={addingChildRole === 'fatherId' ? "Select Child (as Father)" : 'Select Child (as Mother)'}
        candidates={childCandidates}
        onClose={() => setAddingChildRole(null)}
        onSelect={handlePickChild}
      />

      {!!person.notes && (
        <>
          <Text style={styles.sectionTitle}>Notes</Text>
          <View style={styles.card}>
            <Text style={styles.notes}>{person.notes}</Text>
          </View>
        </>
      )}

      <Pressable style={styles.deleteButton} onPress={handleDelete}>
        <Text style={styles.deleteButtonText}>Delete Person</Text>
      </Pressable>
    </ScrollView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function InfoRow({ styles, label, value }: { styles: Styles; label: string; value?: string }) {
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function RelationRow({
  styles,
  label,
  person,
  onPress,
}: {
  styles: Styles;
  label: string;
  person?: Person;
  onPress?: () => void;
}) {
  return (
    <Pressable
      style={styles.relationRow}
      onPress={onPress}
      disabled={!onPress}
    >
      {!!label && <Text style={styles.infoLabel}>{label}</Text>}
      <Text style={[styles.infoValue, onPress && styles.link, !label && { flex: 1 }]}>
        {fullName(person)}
      </Text>
    </Pressable>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, alignItems: 'stretch' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    heroAvatar: {
      alignSelf: 'center',
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: colors.avatar,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 8,
    },
    heroAvatarText: { color: colors.primaryText, fontSize: 34, fontWeight: '700' },
    name: { fontSize: 22, fontWeight: '700', textAlign: 'center', marginTop: 12, marginBottom: 2, color: colors.text },
    maiden: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', fontStyle: 'italic', marginBottom: 12 },
    sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginTop: 20, marginBottom: 6, marginLeft: 4, textTransform: 'uppercase' },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 20,
      marginBottom: 6,
    },
    addChildLink: { color: colors.primary, fontSize: 13, fontWeight: '600' },
    childNamePress: { flex: 1 },
    removeLink: { color: colors.danger, fontSize: 13, fontWeight: '600', marginLeft: 12 },
    card: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
    infoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    relationRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    infoLabel: { fontSize: 15, color: colors.text },
    infoValue: { fontSize: 15, color: colors.textSecondary },
    link: { color: colors.primary, fontWeight: '600' },
    notes: { fontSize: 15, color: colors.text, padding: 14, lineHeight: 21 },
    editButton: {
      backgroundColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      marginRight: 4,
    },
    editButtonPressed: { opacity: 0.7 },
    editButtonText: { color: colors.primaryText, fontSize: 15, fontWeight: '700' },
    deleteButton: { marginTop: 28, alignItems: 'center', paddingVertical: 12 },
    deleteButtonText: { color: colors.danger, fontSize: 16, fontWeight: '600' },
  });
}
