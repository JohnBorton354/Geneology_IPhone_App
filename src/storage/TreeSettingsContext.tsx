import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TreeNameStyle, TREE_NAME_STYLES } from '../utils/treeName';

const STORAGE_KEY = 'genealogy.treeNameStyle.v1';
const DEFAULT_STYLE: TreeNameStyle = 'firstInitialLast';

interface TreeSettingsContextValue {
  nameStyle: TreeNameStyle;
  setNameStyle: (style: TreeNameStyle) => void;
}

const TreeSettingsContext = createContext<TreeSettingsContextValue | undefined>(undefined);

function isTreeNameStyle(value: string): value is TreeNameStyle {
  return (TREE_NAME_STYLES as string[]).includes(value);
}

export function TreeSettingsProvider({ children }: { children: React.ReactNode }) {
  const [nameStyle, setNameStyleState] = useState<TreeNameStyle>(DEFAULT_STYLE);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved && isTreeNameStyle(saved)) setNameStyleState(saved);
    });
  }, []);

  function setNameStyle(style: TreeNameStyle) {
    setNameStyleState(style);
    AsyncStorage.setItem(STORAGE_KEY, style);
  }

  return (
    <TreeSettingsContext.Provider value={{ nameStyle, setNameStyle }}>
      {children}
    </TreeSettingsContext.Provider>
  );
}

export function useTreeSettings() {
  const ctx = useContext(TreeSettingsContext);
  if (!ctx) throw new Error('useTreeSettings must be used within a TreeSettingsProvider');
  return ctx;
}
