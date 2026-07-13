import React, { useEffect, useMemo, useState } from 'react';
import { Alert as RNAlert, Platform, View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { ThemeColors } from '../theme/colors';
import AppModal from './AppModal';

export interface AppAlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

interface AlertState {
  title: string;
  message?: string;
  buttons: AppAlertButton[];
}

// react-native-web's Alert.alert is a hard no-op (see
// node_modules/react-native-web/dist/exports/Alert/index.js — the whole
// implementation is `static alert() {}`), so every confirm/cancel dialog in
// this app — delete-person, remove-child, "first name required", etc. —
// silently did nothing when running in the Windows web preview: no dialog,
// no callback, no visible failure either. `appAlert` is a drop-in
// replacement with the same (title, message, buttons) shape: native
// platforms — where the real Alert.alert works fine — still get the real
// OS dialog; web renders an equivalent dialog through AppModal instead.
let showAlertImpl: ((state: AlertState) => void) | null = null;

export function appAlert(title: string, message?: string, buttons?: AppAlertButton[]): void {
  if (Platform.OS !== 'web') {
    RNAlert.alert(title, message, buttons);
    return;
  }
  const finalButtons = buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }];
  showAlertImpl?.({ title, message, buttons: finalButtons });
}

/** Mounted once near the app root (web only does anything visible) — hosts
 *  whatever alert is currently showing. */
export default function AppAlertHost() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [state, setState] = useState<AlertState | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    showAlertImpl = setState;
    return () => {
      showAlertImpl = null;
    };
  }, []);

  if (Platform.OS !== 'web') return null;

  function handlePress(button: AppAlertButton) {
    setState(null);
    button.onPress?.();
  }

  return (
    <AppModal visible={!!state} transparent onRequestClose={() => setState(null)}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{state?.title}</Text>
          {!!state?.message && <Text style={styles.message}>{state.message}</Text>}
          <View style={styles.buttonRow}>
            {state?.buttons.map((button, i) => (
              <Pressable key={i} style={styles.button} onPress={() => handlePress(button)}>
                <Text
                  style={[
                    styles.buttonText,
                    button.style === 'destructive' && styles.destructiveText,
                    button.style === 'cancel' && styles.cancelText,
                  ]}
                >
                  {button.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </AppModal>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.4)',
      padding: 32,
    },
    card: {
      width: '100%',
      maxWidth: 300,
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingTop: 20,
      paddingHorizontal: 20,
      paddingBottom: 8,
    },
    title: { fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center' },
    message: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 19 },
    buttonRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 18,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: 4,
    },
    button: { paddingHorizontal: 12, paddingVertical: 10 },
    buttonText: { fontSize: 15, fontWeight: '600', color: colors.primary },
    cancelText: { color: colors.textSecondary, fontWeight: '500' },
    destructiveText: { color: colors.danger },
  });
}
