import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TreeNameStyle, TREE_NAME_STYLES } from '../utils/treeName';

const STORAGE_KEY = 'genealogy.treeNameStyle.v1';
const PHOTOS_STORAGE_KEY = 'genealogy.showTreePhotos.v1';
const DEFAULT_STYLE: TreeNameStyle = 'firstInitialLast';

interface TreeSettingsContextValue {
  nameStyle: TreeNameStyle;
  setNameStyle: (style: TreeNameStyle) => void;
  showTreePhotos: boolean;
  setShowTreePhotos: (show: boolean) => void;
}

const TreeSettingsContext = createContext<TreeSettingsContextValue | undefined>(undefined);

function isTreeNameStyle(value: string): value is TreeNameStyle {
  return (TREE_NAME_STYLES as string[]).includes(value);
}

export function TreeSettingsProvider({ children }: { children: React.ReactNode }) {
  const [nameStyle, setNameStyleState] = useState<TreeNameStyle>(DEFAULT_STYLE);
  // Defaults off — a tree full of round photo nodes is a much bigger visual
  // change than this app's other display settings, so it's opt-in rather
  // than silently changing how every existing tree looks the moment
  // someone adds their first photo.
  const [showTreePhotos, setShowTreePhotosState] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved && isTreeNameStyle(saved)) setNameStyleState(saved);
    });
    AsyncStorage.getItem(PHOTOS_STORAGE_KEY).then((saved) => {
      if (saved === 'true') setShowTreePhotosState(true);
    });
  }, []);

  function setNameStyle(style: TreeNameStyle) {
    setNameStyleState(style);
    AsyncStorage.setItem(STORAGE_KEY, style);
  }

  function setShowTreePhotos(show: boolean) {
    setShowTreePhotosState(show);
    AsyncStorage.setItem(PHOTOS_STORAGE_KEY, show ? 'true' : 'false');
  }

  return (
    <TreeSettingsContext.Provider value={{ nameStyle, setNameStyle, showTreePhotos, setShowTreePhotos }}>
      {children}
    </TreeSettingsContext.Provider>
  );
}

export function useTreeSettings() {
  const ctx = useContext(TreeSettingsContext);
  if (!ctx) throw new Error('useTreeSettings must be used within a TreeSettingsProvider');
  return ctx;
}
