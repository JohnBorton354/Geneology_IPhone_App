import React, { useLayoutEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import type { RootStackScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { Gender, Person } from '../types/person';
import PersonPickerModal from '../components/PersonPickerModal';
import OptionPickerModal from '../components/OptionPickerModal';
import { COUNTRY_NAMES, US_STATE_NAMES } from '../data/geoCentroids';
import { formatYear, yearOptions } from '../utils/date';
import { fullNameWithSuffix } from '../utils/personName';
import { appAlert } from '../components/AppAlert';
import { pickPersonPhoto, MAX_PHOTOS_PER_PERSON } from '../utils/photos';

type Props = RootStackScreenProps<'PersonForm'>;

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'unspecified', label: 'Unspecified' },
];

type PickerField = 'fatherId' | 'motherId' | 'spouseId' | null;
type ParentRole = 'fatherId' | 'motherId';

const STATE_OPTIONS = US_STATE_NAMES.map((name) => ({ label: name, value: name }));
const COUNTRY_OPTIONS = COUNTRY_NAMES.map((name) => ({ label: name, value: name }));
const YEAR_OPTIONS = [{ label: 'None', value: '' }, ...yearOptions()];

export default function PersonFormScreen({ route, navigation }: Props) {
  const { personId } = route.params;
  const { getPerson, getPersonTreeId, getPersonRealId, getEditableId, activeTrees, addPerson, updatePerson, deletePerson } =
    usePeople();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const existing = personId ? getPerson(personId) : undefined;
  const isEditing = !!existing;

  // Editing an existing person keeps them in whichever tree they're
  // already in; adding a new one can go to any active tree — the picker
  // below only shows up once there's actually a choice to make.
  const [targetTreeId, setTargetTreeId] = useState(
    () => (personId ? getPersonTreeId(personId) : undefined) ?? activeTrees[0]?.id
  );
  const [treePickerOpen, setTreePickerOpen] = useState(false);
  const targetTree = activeTrees.find((t) => t.id === targetTreeId);

  const [firstName, setFirstName] = useState(existing?.firstName ?? '');
  const [middleName, setMiddleName] = useState(existing?.middleName ?? '');
  const [lastName, setLastName] = useState(existing?.lastName ?? '');
  const [gender, setGender] = useState<Gender>(existing?.gender ?? 'unspecified');
  const [birthDate, setBirthDate] = useState<string | undefined>(existing?.birthDate);
  const [birthCity, setBirthCity] = useState(existing?.birthCity ?? '');
  const [birthState, setBirthState] = useState(existing?.birthState ?? '');
  const [birthCountry, setBirthCountry] = useState(existing?.birthCountry ?? '');
  const [deathDate, setDeathDate] = useState<string | undefined>(existing?.deathDate);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  // First entry is the designated profile picture — "set as profile" just
  // moves a photo to the front rather than tracking a separate index/id,
  // so there's nothing to keep in sync when a photo gets removed.
  const [photos, setPhotos] = useState<string[]>(existing?.photos ?? []);
  const [fatherId, setFatherId] = useState(existing?.fatherId);
  const [motherId, setMotherId] = useState(existing?.motherId);
  const [spouseId, setSpouseId] = useState(existing?.spouseId);
  const [pickerField, setPickerField] = useState<PickerField>(null);
  const [statePickerOpen, setStatePickerOpen] = useState(false);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [birthYearPickerOpen, setBirthYearPickerOpen] = useState(false);
  const [deathYearPickerOpen, setDeathYearPickerOpen] = useState(false);
  const [addingChildRole, setAddingChildRole] = useState<ParentRole | null>(null);

  // Scoped to the target tree's own (plain-id) people, not the combined
  // cross-tree list — a father/mother/partner/child link only ever makes
  // sense within a single tree's own data. `personId` (as received via
  // navigation) may be tree-prefixed, so it's unwrapped to the plain id
  // that actually matches records in `treePeople`.
  const treePeople = targetTree?.people ?? [];
  const realPersonId = personId ? getPersonRealId(personId) : undefined;

  const candidates = useMemo(
    () => treePeople.filter((p) => p.id !== realPersonId),
    [treePeople, realPersonId]
  );

  // Children link to this person by id, so this section only makes sense
  // once the person has actually been saved (editing an existing record).
  const children = useMemo(
    () =>
      realPersonId ? treePeople.filter((p) => p.fatherId === realPersonId || p.motherId === realPersonId) : [],
    [treePeople, realPersonId]
  );

  const byId = useMemo(() => new Map(treePeople.map((p) => [p.id, p])), [treePeople]);
  function nameFor(id?: string) {
    const p = id ? treePeople.find((x) => x.id === id) : undefined;
    return p ? fullNameWithSuffix(p, byId) : 'None';
  }

  async function handleSave() {
    if (!firstName.trim()) {
      appAlert('First name required', 'Please enter at least a first name.');
      return;
    }

    if (birthDate && deathDate && deathDate < birthDate) {
      appAlert('Check the dates', 'Death date cannot be before birth date.');
      return;
    }

    if (!targetTreeId) {
      appAlert('No active tree', 'Activate a tree from the Forest tab first.');
      return;
    }

    const payload: Omit<Person, 'id'> = {
      firstName: firstName.trim(),
      middleName: middleName.trim() || undefined,
      lastName: lastName.trim(),
      gender,
      birthDate,
      birthCity: birthCity.trim() || undefined,
      birthState: birthState.trim() || undefined,
      birthCountry: birthCountry.trim() || undefined,
      deathDate,
      notes: notes.trim() || undefined,
      fatherId,
      motherId,
      spouseId,
      photos: photos.length ? photos : undefined,
    };

    if (existing) {
      await updatePerson({ ...existing, ...payload });
      navigation.goBack();
    } else {
      const created = await addPerson(payload, targetTreeId);
      navigation.replace('PersonDetail', { personId: created.id });
    }
  }

  async function handleAddPhoto() {
    if (photos.length >= MAX_PHOTOS_PER_PERSON) return;
    try {
      const uri = await pickPersonPhoto();
      if (uri) setPhotos((prev) => [...prev, uri]);
    } catch (err) {
      appAlert('Could not add photo', err instanceof Error ? err.message : String(err));
    }
  }

  function handleRemovePhoto(index: number) {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSetProfilePhoto(index: number) {
    if (index === 0) return;
    setPhotos((prev) => [prev[index], ...prev.slice(0, index), ...prev.slice(index + 1)]);
  }

  function handleDelete() {
    if (!existing) return;
    appAlert(
      'Delete Person',
      `Remove ${fullNameWithSuffix(existing, byId)} from the family tree? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deletePerson(personId!);
            navigation.goBack();
          },
        },
      ]
    );
  }

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isEditing ? 'Edit Person' : 'Add Person',
      headerRight: () => (
        <View style={styles.headerButtonRow}>
          {isEditing && (
            <Pressable onPress={handleDelete} hitSlop={8}>
              <Text style={styles.headerDeleteText}>Delete</Text>
            </Pressable>
          )}
          <Pressable onPress={handleSave} hitSlop={8}>
            <Text style={styles.headerSaveText}>Save</Text>
          </Pressable>
        </View>
      ),
    });
  });

  function startAddChild() {
    if (gender === 'male') {
      setAddingChildRole('fatherId');
      return;
    }
    if (gender === 'female') {
      setAddingChildRole('motherId');
      return;
    }
    appAlert('Add Child', `Add this child as the father or mother's side?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'As Father', onPress: () => setAddingChildRole('fatherId') },
      { text: 'As Mother', onPress: () => setAddingChildRole('motherId') },
    ]);
  }

  function handlePickChild(childId?: string) {
    const role = addingChildRole;
    setAddingChildRole(null);
    if (!childId || !role || !realPersonId || !targetTreeId) return;
    // childId comes from `candidates` (the target tree's own plain-id
    // list), so the lookup and the write both stay within that same tree.
    const child = treePeople.find((p) => p.id === childId);
    if (!child) return;
    updatePerson({ ...child, id: getEditableId(targetTreeId, child.id), [role]: realPersonId });
  }

  function handleRemoveChild(child: Person) {
    appAlert('Remove Child', `Remove ${nameFor(child.id)} as a child?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          if (!targetTreeId) return;
          updatePerson({
            ...child,
            id: getEditableId(targetTreeId, child.id),
            fatherId: child.fatherId === realPersonId ? undefined : child.fatherId,
            motherId: child.motherId === realPersonId ? undefined : child.motherId,
          });
        },
      },
    ]);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.photosSection}>
          {photos[0] ? (
            <Image source={{ uri: photos[0] }} style={styles.profilePhoto} />
          ) : (
            <View style={styles.profilePhotoPlaceholder}>
              <Text style={styles.profilePhotoPlaceholderText}>{(firstName[0] ?? '?').toUpperCase()}</Text>
            </View>
          )}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.photoThumbRow}
          >
            {photos.map((uri, i) => (
              <View key={i} style={styles.photoThumbWrap}>
                <Pressable onPress={() => handleSetProfilePhoto(i)}>
                  <Image source={{ uri }} style={[styles.photoThumb, i === 0 && styles.photoThumbProfile]} />
                </Pressable>
                {i === 0 && (
                  <View style={styles.profileBadge}>
                    <Text style={styles.profileBadgeText}>★</Text>
                  </View>
                )}
                <Pressable style={styles.photoRemoveButton} onPress={() => handleRemovePhoto(i)} hitSlop={6}>
                  <Text style={styles.photoRemoveButtonText}>×</Text>
                </Pressable>
              </View>
            ))}
            {photos.length < MAX_PHOTOS_PER_PERSON && (
              <Pressable style={styles.addPhotoButton} onPress={handleAddPhoto}>
                <Text style={styles.addPhotoButtonText}>{'+\nAdd'}</Text>
              </Pressable>
            )}
          </ScrollView>
          <Text style={styles.photosHint}>
            {photos.length > 0
              ? 'Tap a photo to make it the profile picture.'
              : `Add up to ${MAX_PHOTOS_PER_PERSON} photos.`}
          </Text>
        </View>

        {!isEditing && activeTrees.length > 1 && (
          <PickerRow
            styles={styles}
            label="Save To"
            value={targetTree?.name ?? 'Select a tree'}
            onPress={() => setTreePickerOpen(true)}
          />
        )}
        <Field styles={styles} label="First Name">
          <TextInput
            style={styles.input}
            value={firstName}
            onChangeText={setFirstName}
            placeholder="Jane"
            placeholderTextColor={colors.textSecondary}
          />
        </Field>
        <Field styles={styles} label="Middle Name">
          <TextInput
            style={styles.input}
            value={middleName}
            onChangeText={setMiddleName}
            placeholder="Marie"
            placeholderTextColor={colors.textSecondary}
          />
        </Field>
        <Field styles={styles} label="Last Name">
          <TextInput
            style={styles.input}
            value={lastName}
            onChangeText={setLastName}
            placeholder="Doe"
            placeholderTextColor={colors.textSecondary}
          />
        </Field>

        <Field styles={styles} label="Gender">
          <View style={styles.segment}>
            {GENDERS.map((g) => (
              <Pressable
                key={g.value}
                style={[styles.segmentOption, gender === g.value && styles.segmentOptionActive]}
                onPress={() => setGender(g.value)}
              >
                <Text style={[styles.segmentText, gender === g.value && styles.segmentTextActive]}>
                  {g.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Field>

        <Field styles={styles} label="Birth Year">
          <Pressable style={styles.input} onPress={() => setBirthYearPickerOpen(true)}>
            <Text style={birthDate ? styles.dropdownValue : styles.dropdownPlaceholder}>
              {formatYear(birthDate) ?? 'Select birth year'}
            </Text>
          </Pressable>
        </Field>
        <Field styles={styles} label="Birth City">
          <TextInput
            style={styles.input}
            value={birthCity}
            onChangeText={setBirthCity}
            placeholder="e.g. Springfield"
            placeholderTextColor={colors.textSecondary}
          />
        </Field>
        <View style={styles.row}>
          <Field styles={styles} label="State" style={styles.rowField}>
            <Pressable style={styles.input} onPress={() => setStatePickerOpen(true)}>
              <Text style={birthState ? styles.dropdownValue : styles.dropdownPlaceholder}>
                {birthState || 'Select state'}
              </Text>
            </Pressable>
          </Field>
          <Field styles={styles} label="Country" style={styles.rowField}>
            <Pressable style={styles.input} onPress={() => setCountryPickerOpen(true)}>
              <Text style={birthCountry ? styles.dropdownValue : styles.dropdownPlaceholder}>
                {birthCountry || 'Select country'}
              </Text>
            </Pressable>
          </Field>
        </View>
        <Field styles={styles} label="Death Year">
          <Pressable style={styles.input} onPress={() => setDeathYearPickerOpen(true)}>
            <Text style={deathDate ? styles.dropdownValue : styles.dropdownPlaceholder}>
              {formatYear(deathDate) ?? 'Leave blank if living'}
            </Text>
          </Pressable>
        </Field>

        <Text style={styles.sectionTitle}>Relationships</Text>
        <PickerRow styles={styles} label="Father" value={nameFor(fatherId)} onPress={() => setPickerField('fatherId')} />
        <PickerRow styles={styles} label="Mother" value={nameFor(motherId)} onPress={() => setPickerField('motherId')} />
        <PickerRow styles={styles} label="Partner" value={nameFor(spouseId)} onPress={() => setPickerField('spouseId')} />

        {isEditing && (
          <>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { marginTop: 0, marginBottom: 0 }]}>Children</Text>
              <Pressable onPress={startAddChild}>
                <Text style={styles.addChildLink}>+ Add Child</Text>
              </Pressable>
            </View>
            {children.length === 0 ? (
              <Text style={styles.noChildrenText}>No children linked yet.</Text>
            ) : (
              children.map((child) => (
                <View key={child.id} style={styles.pickerRow}>
                  <Text style={styles.dropdownValue}>{nameFor(child.id)}</Text>
                  <Pressable onPress={() => handleRemoveChild(child)} hitSlop={8}>
                    <Text style={styles.removeLink}>Remove</Text>
                  </Pressable>
                </View>
              ))
            )}
          </>
        )}

        <Field styles={styles} label="Notes">
          <TextInput
            style={[styles.input, styles.notesInput]}
            value={notes}
            onChangeText={setNotes}
            placeholder="Anything worth remembering"
            placeholderTextColor={colors.textSecondary}
            multiline
          />
        </Field>

        <Pressable style={styles.saveButton} onPress={handleSave}>
          <Text style={styles.saveButtonText}>{isEditing ? 'Save Changes' : 'Add Person'}</Text>
        </Pressable>
      </ScrollView>

      <PersonPickerModal
        visible={pickerField !== null}
        title={pickerField === 'fatherId' ? 'Select Father' : pickerField === 'motherId' ? 'Select Mother' : 'Select Partner'}
        candidates={candidates}
        onClose={() => setPickerField(null)}
        onSelect={(id) => {
          if (pickerField === 'fatherId') setFatherId(id);
          if (pickerField === 'motherId') setMotherId(id);
          if (pickerField === 'spouseId') setSpouseId(id);
        }}
      />

      <PersonPickerModal
        visible={addingChildRole !== null}
        title={addingChildRole === 'fatherId' ? 'Select Child (as Father)' : 'Select Child (as Mother)'}
        candidates={candidates}
        onClose={() => setAddingChildRole(null)}
        onSelect={handlePickChild}
      />

      <OptionPickerModal
        visible={birthYearPickerOpen}
        title="Select Birth Year"
        options={YEAR_OPTIONS}
        selectedValue={formatYear(birthDate) ?? ''}
        onClose={() => setBirthYearPickerOpen(false)}
        onSelect={(v) => {
          setBirthDate(v ? `${v}-01-01` : undefined);
          setBirthYearPickerOpen(false);
        }}
      />
      <OptionPickerModal
        visible={deathYearPickerOpen}
        title="Select Death Year"
        options={YEAR_OPTIONS}
        selectedValue={formatYear(deathDate) ?? ''}
        onClose={() => setDeathYearPickerOpen(false)}
        onSelect={(v) => {
          setDeathDate(v ? `${v}-01-01` : undefined);
          setDeathYearPickerOpen(false);
        }}
      />

      <OptionPickerModal
        visible={statePickerOpen}
        title="Select State"
        options={[{ label: 'None', value: '' }, ...STATE_OPTIONS]}
        selectedValue={birthState}
        onClose={() => setStatePickerOpen(false)}
        onSelect={(v) => {
          setBirthState(v);
          setStatePickerOpen(false);
        }}
      />
      <OptionPickerModal
        visible={countryPickerOpen}
        title="Select Country"
        options={[{ label: 'None', value: '' }, ...COUNTRY_OPTIONS]}
        selectedValue={birthCountry}
        onClose={() => setCountryPickerOpen(false)}
        onSelect={(v) => {
          setBirthCountry(v);
          setCountryPickerOpen(false);
        }}
      />

      <OptionPickerModal
        visible={treePickerOpen}
        title="Save To Which Tree?"
        options={activeTrees.map((t) => ({ label: t.name, value: t.id }))}
        selectedValue={targetTreeId ?? ''}
        onClose={() => setTreePickerOpen(false)}
        onSelect={(v) => {
          setTargetTreeId(v);
          setFatherId(undefined);
          setMotherId(undefined);
          setSpouseId(undefined);
          setTreePickerOpen(false);
        }}
      />
    </KeyboardAvoidingView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function Field({
  styles,
  label,
  children,
  style,
}: {
  styles: Styles;
  label: string;
  children: React.ReactNode;
  style?: object;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function PickerRow({
  styles,
  label,
  value,
  onPress,
}: {
  styles: Styles;
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.pickerRow} onPress={onPress}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.pickerValue}>{value}</Text>
    </Pressable>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 48 },
    photosSection: { alignItems: 'center', marginBottom: 20 },
    profilePhoto: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.surfaceAlt, marginBottom: 12 },
    profilePhotoPlaceholder: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: colors.avatar,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 12,
    },
    profilePhotoPlaceholderText: { fontSize: 36, fontWeight: '700', color: colors.primaryText },
    photoThumbRow: { gap: 10, paddingHorizontal: 4 },
    photoThumbWrap: { position: 'relative' },
    photoThumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: colors.surfaceAlt },
    photoThumbProfile: { borderWidth: 2, borderColor: colors.primary },
    profileBadge: {
      position: 'absolute',
      top: -4,
      left: -4,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    profileBadgeText: { fontSize: 10, color: colors.primaryText },
    photoRemoveButton: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoRemoveButtonText: { fontSize: 12, color: '#FFFFFF', fontWeight: '700', lineHeight: 14 },
    addPhotoButton: {
      width: 56,
      height: 56,
      borderRadius: 10,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    addPhotoButtonText: { fontSize: 10, color: colors.primary, fontWeight: '600', textAlign: 'center' },
    photosHint: { fontSize: 12, color: colors.textSecondary, marginTop: 8, textAlign: 'center' },
    field: { marginBottom: 16 },
    row: { flexDirection: 'row', gap: 12 },
    rowField: { flex: 1 },
    label: { fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginBottom: 6, textTransform: 'uppercase' },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 16,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    notesInput: { minHeight: 80, textAlignVertical: 'top' },
    dropdownValue: { fontSize: 16, color: colors.text },
    dropdownPlaceholder: { fontSize: 16, color: colors.textSecondary },
    segment: {
      flexDirection: 'row',
      borderRadius: 10,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
    },
    segmentOption: { flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: colors.surface },
    segmentOptionActive: { backgroundColor: colors.primary },
    segmentText: { color: colors.text, fontWeight: '600' },
    segmentTextActive: { color: colors.primaryText },
    sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginTop: 8, marginBottom: 8, textTransform: 'uppercase' },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 20,
      marginBottom: 4,
    },
    addChildLink: { color: colors.primary, fontSize: 13, fontWeight: '600' },
    removeLink: { color: colors.danger, fontSize: 13, fontWeight: '600', marginLeft: 12 },
    noChildrenText: { fontSize: 14, color: colors.textSecondary, paddingVertical: 8 },
    pickerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    pickerValue: { fontSize: 16, color: colors.primary },
    saveButton: {
      marginTop: 28,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    saveButtonText: { color: colors.primaryText, fontSize: 17, fontWeight: '700' },
    headerButtonRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginRight: 4 },
    headerSaveText: { color: colors.primary, fontSize: 16, fontWeight: '700' },
    headerDeleteText: { color: colors.danger, fontSize: 16, fontWeight: '600' },
  });
}
