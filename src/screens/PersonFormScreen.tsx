import React, { useLayoutEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import type { RootStackScreenProps } from '../types/navigation';
import { usePeople } from '../storage/PeopleContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { Gender, Person } from '../types/person';
import PersonPickerModal from '../components/PersonPickerModal';
import OptionPickerModal from '../components/OptionPickerModal';
import DateField from '../components/DateField';
import { COUNTRY_NAMES, US_STATE_NAMES } from '../data/geoCentroids';

type Props = RootStackScreenProps<'PersonForm'>;

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'unspecified', label: 'Unspecified' },
];

type PickerField = 'fatherId' | 'motherId' | 'spouseId' | null;

const STATE_OPTIONS = US_STATE_NAMES.map((name) => ({ label: name, value: name }));
const COUNTRY_OPTIONS = COUNTRY_NAMES.map((name) => ({ label: name, value: name }));

export default function PersonFormScreen({ route, navigation }: Props) {
  const { personId } = route.params;
  const { people, getPerson, addPerson, updatePerson } = usePeople();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const existing = personId ? getPerson(personId) : undefined;
  const isEditing = !!existing;

  const [firstName, setFirstName] = useState(existing?.firstName ?? '');
  const [middleName, setMiddleName] = useState(existing?.middleName ?? '');
  const [lastName, setLastName] = useState(existing?.lastName ?? '');
  const [maidenName, setMaidenName] = useState(existing?.maidenName ?? '');
  const [gender, setGender] = useState<Gender>(existing?.gender ?? 'unspecified');
  const [birthDate, setBirthDate] = useState<string | undefined>(existing?.birthDate);
  const [birthCity, setBirthCity] = useState(existing?.birthCity ?? '');
  const [birthState, setBirthState] = useState(existing?.birthState ?? '');
  const [birthCountry, setBirthCountry] = useState(existing?.birthCountry ?? '');
  const [deathDate, setDeathDate] = useState<string | undefined>(existing?.deathDate);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [fatherId, setFatherId] = useState(existing?.fatherId);
  const [motherId, setMotherId] = useState(existing?.motherId);
  const [spouseId, setSpouseId] = useState(existing?.spouseId);
  const [pickerField, setPickerField] = useState<PickerField>(null);
  const [statePickerOpen, setStatePickerOpen] = useState(false);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);

  const candidates = useMemo(
    () => people.filter((p) => p.id !== personId),
    [people, personId]
  );

  function nameFor(id?: string) {
    const p = id ? people.find((x) => x.id === id) : undefined;
    return p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ') : 'None';
  }

  useLayoutEffect(() => {
    navigation.setOptions({ title: isEditing ? 'Edit Person' : 'Add Person' });
  }, [navigation, isEditing]);

  async function handleSave() {
    if (!firstName.trim()) {
      Alert.alert('First name required', 'Please enter at least a first name.');
      return;
    }

    if (birthDate && deathDate && deathDate < birthDate) {
      Alert.alert('Check the dates', 'Death date cannot be before birth date.');
      return;
    }

    const payload: Omit<Person, 'id'> = {
      firstName: firstName.trim(),
      middleName: middleName.trim() || undefined,
      lastName: lastName.trim(),
      maidenName: gender === 'female' ? maidenName.trim() || undefined : undefined,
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
    };

    if (existing) {
      await updatePerson({ ...existing, ...payload });
      navigation.goBack();
    } else {
      const created = await addPerson(payload);
      navigation.replace('PersonDetail', { personId: created.id });
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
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

        {gender === 'female' && (
          <Field styles={styles} label="Maiden Name">
            <TextInput
              style={styles.input}
              value={maidenName}
              onChangeText={setMaidenName}
              placeholder="Name before marriage"
              placeholderTextColor={colors.textSecondary}
            />
          </Field>
        )}

        <Field styles={styles} label="Birth Date">
          <DateField label="Birth Date" value={birthDate} onChange={setBirthDate} placeholder="Select birth date" />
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
        <Field styles={styles} label="Death Date">
          <DateField label="Death Date" value={deathDate} onChange={setDeathDate} placeholder="Leave blank if living" />
        </Field>

        <Text style={styles.sectionTitle}>Relationships</Text>
        <PickerRow styles={styles} label="Father" value={nameFor(fatherId)} onPress={() => setPickerField('fatherId')} />
        <PickerRow styles={styles} label="Mother" value={nameFor(motherId)} onPress={() => setPickerField('motherId')} />
        <PickerRow styles={styles} label="Spouse" value={nameFor(spouseId)} onPress={() => setPickerField('spouseId')} />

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
        title={pickerField === 'fatherId' ? 'Select Father' : pickerField === 'motherId' ? 'Select Mother' : 'Select Spouse'}
        candidates={candidates}
        onClose={() => setPickerField(null)}
        onSelect={(id) => {
          if (pickerField === 'fatherId') setFatherId(id);
          if (pickerField === 'motherId') setMotherId(id);
          if (pickerField === 'spouseId') setSpouseId(id);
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
  });
}
