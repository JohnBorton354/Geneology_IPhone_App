import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_THEME, ThemeColors, ThemeName, THEMES } from './colors';

const STORAGE_KEY = 'genealogy.theme.v1';

interface ThemeContextValue {
  themeName: ThemeName;
  colors: ThemeColors;
  setThemeName: (name: ThemeName) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function isThemeName(value: string): value is ThemeName {
  return value === 'default' || value === 'dark' || value === 'nature';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeName, setThemeNameState] = useState<ThemeName>(DEFAULT_THEME);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved && isThemeName(saved)) setThemeNameState(saved);
    });
  }, []);

  function setThemeName(name: ThemeName) {
    setThemeNameState(name);
    AsyncStorage.setItem(STORAGE_KEY, name);
  }

  return (
    <ThemeContext.Provider value={{ themeName, colors: THEMES[themeName], setThemeName }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx;
}
