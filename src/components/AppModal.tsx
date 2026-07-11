import React from 'react';
import { Modal, View, StyleSheet, Platform, ModalProps } from 'react-native';

interface Props extends ModalProps {
  children: React.ReactNode;
}

/** A drop-in replacement for React Native's `Modal`. RN Web's `Modal` portals
 *  straight to `document.body`, which escapes our web-only phone-frame
 *  wrapper (App.tsx) and covers the whole browser window instead of just the
 *  simulated phone screen. On web we render a plain absolutely-positioned
 *  overlay within the normal component tree instead, so it stays clipped to
 *  the phone frame like everything else. Native platforms are unaffected —
 *  they get the real `Modal`. */
export default function AppModal({ visible, onRequestClose, children, transparent }: Props) {
  if (Platform.OS === 'web') {
    if (!visible) return null;
    return (
      <View style={styles.webOverlay} pointerEvents="box-none">
        {children}
      </View>
    );
  }

  return (
    <Modal visible={visible} onRequestClose={onRequestClose} transparent={transparent} animationType="slide">
      {children}
    </Modal>
  );
}

const styles = StyleSheet.create({
  webOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
  },
});
