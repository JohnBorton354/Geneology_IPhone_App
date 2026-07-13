import React, { useEffect, useState } from 'react';
import { Modal, View, StyleSheet, Platform, ModalProps } from 'react-native';

interface Props extends ModalProps {
  children: React.ReactNode;
}

type Rect = { left: number; top: number; width: number; height: number };

function usePhoneFrameRect(active: boolean): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    if (!active) return;
    const measure = () => {
      const node = document.getElementById('phone-frame-root');
      if (!node) return;
      const box = node.getBoundingClientRect();
      setRect({ left: box.left, top: box.top, width: box.width, height: box.height });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [active]);

  return rect;
}

/** A drop-in replacement for React Native's `Modal`. RN Web's `Modal` portals
 *  straight to `document.body`, which escapes our web-only phone-frame
 *  wrapper (App.tsx) and covers the whole browser window instead of just the
 *  simulated phone screen.
 *
 *  On web we also portal to `document.body` (portaling is the only reliable
 *  way to guarantee we sit above everything, including other modals), but we
 *  pin the portaled content to the phone frame's exact on-screen rect via
 *  `position: fixed` + measured pixel coordinates read from the frame's DOM
 *  node (`nativeID="phone-frame-root"` in App.tsx). Every React Native View
 *  defaults to `position: relative`, so an in-tree `position: absolute`
 *  overlay only sizes itself against the *nearest* such ancestor — which
 *  breaks the moment a modal is opened from inside another modal (e.g. the
 *  Year picker opened from within the date picker's own overlay), since that
 *  nearest ancestor is the small inner sheet, not the full phone screen.
 *  Measuring the frame's real rect sidesteps that ambiguity entirely.
 *
 *  Native platforms are unaffected — they get the real `Modal`. */
export default function AppModal({ visible, onRequestClose, children, transparent }: Props) {
  const isWeb = Platform.OS === 'web';
  const rect = usePhoneFrameRect(isWeb && !!visible);

  if (isWeb) {
    if (!visible || !rect) return null;
    const ReactDOM = require('react-dom');
    return ReactDOM.createPortal(
      <View
        style={[
          styles.webOverlay,
          { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        ]}
        pointerEvents="box-none"
      >
        {children}
      </View>,
      document.body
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
    position: 'fixed' as any,
    overflow: 'hidden',
    zIndex: 1000,
  },
});
