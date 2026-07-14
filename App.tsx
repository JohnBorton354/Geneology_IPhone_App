import { createContext, useContext, useState, type ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Text, View, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PeopleProvider } from './src/storage/PeopleContext';
import { ForestProvider } from './src/storage/ForestContext';
import { TreeSettingsProvider } from './src/storage/TreeSettingsContext';
import { ListSettingsProvider } from './src/storage/ListSettingsContext';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import type { ThemeColors } from './src/theme/colors';
import type { RootStackParamList, TabParamList } from './src/types/navigation';
import ForestScreen from './src/screens/ForestScreen';
import FamilyListScreen from './src/screens/FamilyListScreen';
import FamilyTreeScreen from './src/screens/FamilyTreeScreen';
import MapScreen from './src/screens/MapScreen';
import ShareScreen from './src/screens/ShareScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import PersonDetailScreen from './src/screens/PersonDetailScreen';
import PersonFormScreen from './src/screens/PersonFormScreen';
import AppAlertHost from './src/components/AppAlert';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

// Below this width the tab bar behaves like a normal iPhone bottom bar; at or
// above it, it becomes a left-hand sidebar — the shape a resizable iPad/Mac
// window settles into once it's wider than a phone, or a rotated phone in
// landscape. Handled natively by @react-navigation/bottom-tabs'
// `tabBarPosition`, so no custom layout needed.
const WIDE_LAYOUT_MIN_WIDTH = 700;
// A rotated phone is wide but still short; a real iPad/Mac window at that
// width is tall too. Below this height, treat "wide" as "rotated phone" and
// use a slim sidebar (small icon + label) instead of the full-size one, so
// it takes up about the same footprint the bottom bar did in portrait and
// the content (e.g. the tree) still gets most of the screen.
const COMPACT_SIDEBAR_MAX_HEIGHT = 500;

// `useWindowDimensions()` reports the real browser viewport on web, which is
// wrong inside the web preview's clipped phone-frame trick below (the frame
// can be far narrower/shorter than the actual browser window). WebPhoneFrame
// provides the frame's real rendered size here when it's clipping; native
// platforms and the unclipped 'mac' preview mode leave this null, so
// `useAppContentSize` just falls back to the real window size.
const AppContentSizeContext = createContext<{ width: number; height: number } | null>(null);

function useAppContentSize(): { width: number; height: number } {
  const { width, height } = useWindowDimensions();
  const override = useContext(AppContentSizeContext);
  return override ?? { width, height };
}

const COMPACT_SIDEBAR_WIDTH = 56;

// The built-in 'material' and 'uikit' sidebar variants both render at their
// own fixed internal width regardless of tabBarStyle/tabBarItemStyle
// overrides, so a rotated phone (wide enough to trigger the sidebar, but
// short — not a real tablet/Mac window) gets this fully custom, genuinely
// narrow sidebar instead, built directly from the same route/descriptor data
// the built-in bar uses — icon plus a small label, same as the bottom bar.
function CompactSidebarBar({ state, descriptors, navigation, colors }: BottomTabBarProps & { colors: ThemeColors }) {
  return (
    <View
      style={{
        width: COMPACT_SIDEBAR_WIDTH,
        backgroundColor: colors.surface,
        borderRightWidth: StyleSheet.hairlineWidth,
        borderRightColor: colors.border,
        paddingTop: 12,
      }}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const focused = state.index === index;
        const color = focused ? colors.primary : colors.textSecondary;
        return (
          <Pressable
            key={route.key}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
            }}
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              height: 56,
              marginHorizontal: 4,
              marginBottom: 4,
              borderRadius: 10,
              backgroundColor: focused ? colors.surfaceAlt : 'transparent',
            }}
          >
            {options.tabBarIcon?.({ focused, color, size: 22 })}
            <Text style={{ fontSize: 9, color, marginTop: 2 }} numberOfLines={1}>
              {typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Tabs() {
  const { colors } = useTheme();
  const { width, height } = useAppContentSize();
  const isWide = width >= WIDE_LAYOUT_MIN_WIDTH;
  const isCompactSidebar = isWide && height < COMPACT_SIDEBAR_MAX_HEIGHT;
  return (
    <Tab.Navigator
      tabBar={isCompactSidebar ? (props) => <CompactSidebarBar {...props} colors={colors} /> : undefined}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        // On a real iPhone, react-native-safe-area-context reports a
        // nonzero bottom inset (the home-indicator area) and React
        // Navigation pads the tab bar with it automatically. The web
        // preview's simulated phone has no real notch to detect, so that
        // inset comes back as 0 — leaving the tab bar flush against the
        // frame's bottom edge, where its rounded corners clip the labels.
        // Add that clearance back by hand, only for the bottom-bar (narrow)
        // layout on web.
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderRightColor: colors.border,
          ...(Platform.OS === 'web' && !isWide ? { height: 82, paddingTop: 6, paddingBottom: 28 } : null),
        },
        tabBarPosition: isWide ? 'left' : 'bottom',
        tabBarVariant: isWide ? 'material' : 'uikit',
      }}
    >
      <Tab.Screen
        name="Forest"
        component={ForestScreen}
        options={{
          tabBarLabel: 'Forest',
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>🌲</Text>,
        }}
      />
      <Tab.Screen
        name="FamilyList"
        component={FamilyListScreen}
        options={{
          tabBarLabel: 'People',
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>👪</Text>,
        }}
      />
      <Tab.Screen
        name="FamilyTree"
        component={FamilyTreeScreen}
        options={{
          tabBarLabel: 'Tree',
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>🌳</Text>,
        }}
      />
      <Tab.Screen
        name="Map"
        component={MapScreen}
        options={{
          tabBarLabel: 'Globe',
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>🌍</Text>,
        }}
      />
      <Tab.Screen
        name="Share"
        component={ShareScreen}
        options={{
          tabBarLabel: 'Share',
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>📤</Text>,
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          tabBarLabel: 'Settings',
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>⚙️</Text>,
        }}
      />
    </Tab.Navigator>
  );
}

function AppNavigation() {
  const { themeName, colors } = useTheme();
  const isDark = themeName === 'dark';
  const navigationTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <NavigationContainer theme={navigationTheme}>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
        <Stack.Screen name="PersonDetail" component={PersonDetailScreen} />
        <Stack.Screen
          name="PersonForm"
          component={PersonFormScreen}
          options={{ presentation: 'modal' }}
        />
      </Stack.Navigator>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AppAlertHost />
    </NavigationContainer>
  );
}

// A typical iPhone's logical screen size, so the web preview used for Windows
// testing looks and behaves like a phone instead of stretching to fill the
// browser window.
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;

// Set at dev-server-start time by `npm run server:start:iphone` / `:mac`
// (see scripts/start-server.ps1) — baked into the web bundle by Expo like any
// other EXPO_PUBLIC_* var. 'iphone' (the default) clips the preview to a
// fixed phone-sized frame, mirroring how a real iPhone-only app can't be
// resized even on an Apple Silicon Mac. 'mac' removes that clipping so the
// preview fills — and can be resized with — the actual browser window,
// mirroring a Universal (supportsTablet) app's resizable Mac window, letting
// the tabBarPosition breakpoint above react to real width.
const PREVIEW_DEVICE = process.env.EXPO_PUBLIC_PREVIEW_DEVICE === 'mac' ? 'mac' : 'iphone';

function WebPhoneFrame({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'web') return <>{children}</>;

  if (PREVIEW_DEVICE === 'mac') {
    return (
      <View style={frameStyles.macPage} nativeID="phone-frame-root">
        {children}
      </View>
    );
  }

  return <RotatablePhoneFrame windowWidth={width} windowHeight={height}>{children}</RotatablePhoneFrame>;
}

// A real iPhone can be physically turned sideways; the Windows web preview
// obviously can't, so this button simulates that rotation for testing
// screens (like the Tree tab) that are meant to also work landscape.
function RotatablePhoneFrame({
  children,
  windowWidth,
  windowHeight,
}: {
  children: ReactNode;
  windowWidth: number;
  windowHeight: number;
}) {
  const [rotated, setRotated] = useState(false);

  const portraitWidth = Math.min(PHONE_WIDTH, windowWidth - 40);
  const portraitHeight = Math.min(PHONE_HEIGHT, windowHeight - 80);
  const frameWidth = rotated ? portraitHeight : portraitWidth;
  const frameHeight = rotated ? portraitWidth : portraitHeight;

  return (
    <View style={frameStyles.page}>
      <View
        // Used by AppModal (web only) to find this exact element's on-screen
        // rect so nested modals can portal to document.body while still
        // rendering clipped to the phone frame instead of the whole window.
        nativeID="phone-frame-root"
        style={[frameStyles.frame, { width: frameWidth, height: frameHeight }]}
      >
        <AppContentSizeContext.Provider value={{ width: frameWidth, height: frameHeight }}>
          {children}
        </AppContentSizeContext.Provider>
      </View>
      <Pressable style={frameStyles.rotateButton} onPress={() => setRotated((r) => !r)}>
        <Text style={frameStyles.rotateButtonText}>⟳ Rotate</Text>
      </Pressable>
    </View>
  );
}

const frameStyles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2B2B2E',
  },
  frame: {
    overflow: 'hidden',
    borderRadius: 44,
    borderWidth: 10,
    borderColor: '#111113',
    backgroundColor: '#000',
  },
  macPage: {
    flex: 1,
  },
  rotateButton: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#3A3A3E',
  },
  rotateButtonText: {
    color: '#F2F2F7',
    fontSize: 14,
    fontWeight: '600',
  },
});

export default function App() {
  return (
    <WebPhoneFrame>
      <SafeAreaProvider>
        <ThemeProvider>
          <ForestProvider>
            <PeopleProvider>
              <TreeSettingsProvider>
                <ListSettingsProvider>
                  <AppNavigation />
                </ListSettingsProvider>
              </TreeSettingsProvider>
            </PeopleProvider>
          </ForestProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </WebPhoneFrame>
  );
}
