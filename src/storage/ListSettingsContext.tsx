import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ListTextSize = 'small' | 'medium' | 'large';
export const LIST_TEXT_SIZES: ListTextSize[] = ['small', 'medium', 'large'];
export const LIST_TEXT_SIZE_LABELS: Record<ListTextSize, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
};

const STORAGE_KEY = 'genealogy.listTextSize.v1';
// The List tab's original fixed sizes, kept as the default so anyone who
// never touches this setting sees no change.
const DEFAULT_SIZE: ListTextSize = 'large';

interface ListSettingsContextValue {
  listTextSize: ListTextSize;
  setListTextSize: (size: ListTextSize) => void;
}

const ListSettingsContext = createContext<ListSettingsContextValue | undefined>(undefined);

function isListTextSize(value: string): value is ListTextSize {
  return (LIST_TEXT_SIZES as string[]).includes(value);
}

export function ListSettingsProvider({ children }: { children: React.ReactNode }) {
  const [listTextSize, setListTextSizeState] = useState<ListTextSize>(DEFAULT_SIZE);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved && isListTextSize(saved)) setListTextSizeState(saved);
    });
  }, []);

  function setListTextSize(size: ListTextSize) {
    setListTextSizeState(size);
    AsyncStorage.setItem(STORAGE_KEY, size);
  }

  return (
    <ListSettingsContext.Provider value={{ listTextSize, setListTextSize }}>
      {children}
    </ListSettingsContext.Provider>
  );
}

export function useListSettings() {
  const ctx = useContext(ListSettingsContext);
  if (!ctx) throw new Error('useListSettings must be used within a ListSettingsProvider');
  return ctx;
}
