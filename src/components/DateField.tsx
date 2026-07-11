import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, SafeAreaView } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import AppModal from './AppModal';
import OptionPickerModal, { Option } from './OptionPickerModal';
import {
  MONTH_NAMES,
  daysInMonth,
  dayOfWeek,
  formatIsoDate,
  formatDisplayDate,
  parseIsoDate,
} from '../utils/date';

interface Props {
  label: string;
  value?: string;
  onChange: (value: string | undefined) => void;
  placeholder?: string;
}

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function yearOptions(): Option[] {
  const current = new Date().getFullYear();
  const options: Option[] = [];
  for (let y = current + 1; y >= current - 150; y--) {
    options.push({ label: String(y), value: String(y) });
  }
  return options;
}

export default function DateField({ label, value, onChange, placeholder }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const years = useMemo(yearOptions, []);
  const months: Option[] = useMemo(
    () => MONTH_NAMES.map((m, i) => ({ label: m, value: String(i + 1) })),
    []
  );

  const [modalVisible, setModalVisible] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const [dayPickerOpen, setDayPickerOpen] = useState(false);
  const [viewYear, setViewYear] = useState(new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(new Date().getMonth() + 1);

  const parsed = parseIsoDate(value);

  function openModal() {
    const now = new Date();
    setViewYear(parsed?.year ?? now.getFullYear());
    setViewMonth(parsed?.month ?? now.getMonth() + 1);
    setModalVisible(true);
  }

  function commit(day: number) {
    onChange(formatIsoDate(viewYear, viewMonth, day));
    setModalVisible(false);
  }

  function goPrevMonth() {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const totalDays = daysInMonth(viewYear, viewMonth);
  const firstDow = dayOfWeek(viewYear, viewMonth, 1);
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: totalDays }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const dayOptions: Option[] = Array.from({ length: totalDays }, (_, i) => ({
    label: String(i + 1),
    value: String(i + 1),
  }));

  const isSelectedDay = (day: number | null) =>
    day !== null &&
    parsed !== null &&
    parsed.year === viewYear &&
    parsed.month === viewMonth &&
    parsed.day === day;

  return (
    <>
      <Pressable style={styles.input} onPress={openModal}>
        <Text style={value ? styles.valueText : styles.placeholderText}>
          {value ? formatDisplayDate(value) : (placeholder ?? 'Select a date')}
        </Text>
      </Pressable>

      <AppModal
        visible={modalVisible}
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.backdrop}>
          <SafeAreaView style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <Text style={styles.done}>Done</Text>
              </Pressable>
            </View>

            <View style={styles.dropdownRow}>
              <Pressable style={[styles.dropdownButton, { flex: 1.6 }]} onPress={() => setMonthPickerOpen(true)}>
                <Text style={styles.dropdownText}>{MONTH_NAMES[viewMonth - 1]}</Text>
              </Pressable>
              <Pressable style={styles.dropdownButton} onPress={() => setDayPickerOpen(true)}>
                <Text style={styles.dropdownText}>{parsed && isSelectedDay(parsed.day) ? parsed.day : 'Day'}</Text>
              </Pressable>
              <Pressable style={styles.dropdownButton} onPress={() => setYearPickerOpen(true)}>
                <Text style={styles.dropdownText}>{viewYear}</Text>
              </Pressable>
            </View>

            <View style={styles.calendarNav}>
              <Pressable onPress={goPrevMonth} hitSlop={8}>
                <Text style={styles.navArrow}>‹</Text>
              </Pressable>
              <Text style={styles.calendarTitle}>
                {MONTH_NAMES[viewMonth - 1]} {viewYear}
              </Text>
              <Pressable onPress={goNextMonth} hitSlop={8}>
                <Text style={styles.navArrow}>›</Text>
              </Pressable>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAY_LABELS.map((d, i) => (
                <Text key={i} style={styles.weekDayLabel}>
                  {d}
                </Text>
              ))}
            </View>

            {weeks.map((week, wi) => (
              <View key={wi} style={styles.weekRow}>
                {week.map((day, di) => (
                  <Pressable
                    key={di}
                    disabled={day === null}
                    style={[styles.dayCell, isSelectedDay(day) && styles.dayCellSelected]}
                    onPress={() => day !== null && commit(day)}
                  >
                    {day !== null && (
                      <Text style={[styles.dayText, isSelectedDay(day) && styles.dayTextSelected]}>
                        {day}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
            ))}

            <View style={styles.footerRow}>
              <Pressable
                onPress={() => {
                  const now = new Date();
                  setViewYear(now.getFullYear());
                  setViewMonth(now.getMonth() + 1);
                  commit(now.getDate());
                }}
              >
                <Text style={styles.footerLink}>Today</Text>
              </Pressable>
              {!!value && (
                <Pressable
                  onPress={() => {
                    onChange(undefined);
                    setModalVisible(false);
                  }}
                >
                  <Text style={[styles.footerLink, styles.clearLink]}>Clear</Text>
                </Pressable>
              )}
            </View>
          </SafeAreaView>
        </View>
      </AppModal>

      <OptionPickerModal
        visible={monthPickerOpen}
        title="Month"
        options={months}
        selectedValue={String(viewMonth)}
        onSelect={(v) => {
          setViewMonth(Number(v));
          setMonthPickerOpen(false);
        }}
        onClose={() => setMonthPickerOpen(false)}
      />
      <OptionPickerModal
        visible={yearPickerOpen}
        title="Year"
        options={years}
        selectedValue={String(viewYear)}
        onSelect={(v) => {
          setViewYear(Number(v));
          setYearPickerOpen(false);
        }}
        onClose={() => setYearPickerOpen(false)}
      />
      <OptionPickerModal
        visible={dayPickerOpen}
        title="Day"
        options={dayOptions}
        selectedValue={parsed && parsed.year === viewYear && parsed.month === viewMonth ? String(parsed.day) : undefined}
        onSelect={(v) => {
          setDayPickerOpen(false);
          commit(Number(v));
        }}
        onClose={() => setDayPickerOpen(false)}
      />
    </>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: colors.surface,
    },
    valueText: { fontSize: 16, color: colors.text },
    placeholderText: { fontSize: 16, color: colors.textSecondary },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      paddingHorizontal: 16,
      paddingBottom: 16,
    },
    sheetHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      marginBottom: 12,
    },
    sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
    done: { color: colors.primary, fontSize: 16, fontWeight: '600' },
    dropdownRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
    dropdownButton: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingVertical: 8,
      alignItems: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    dropdownText: { fontSize: 15, fontWeight: '600', color: colors.text },
    calendarNav: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    navArrow: { fontSize: 24, color: colors.primary, paddingHorizontal: 12 },
    calendarTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
    weekDayLabel: {
      width: 36,
      textAlign: 'center',
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 4,
    },
    dayCell: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    dayCellSelected: { backgroundColor: colors.primary },
    dayText: { fontSize: 14, color: colors.text },
    dayTextSelected: { color: colors.primaryText, fontWeight: '700' },
    footerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    footerLink: { fontSize: 15, fontWeight: '600', color: colors.primary },
    clearLink: { color: colors.danger },
  });
}
