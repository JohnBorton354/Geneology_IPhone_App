import type { ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Text, View, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { PeopleProvider } from './src/storage/PeopleContext';
import { TreeSettingsProvider } from './src/storage/TreeSettingsContext';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import type { RootStackParamList, TabParamList } from './src/types/navigation';
import FamilyListScreen from './src/screens/FamilyListScreen';
import FamilyTreeScreen from './src/screens/FamilyTreeScreen';
import MapScreen from './src/screens/MapScreen';
import ShareScreen from './src/screens/ShareScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import PersonDetailScreen from './src/screens/PersonDetailScreen';
import PersonFormScreen from './src/screens/PersonFormScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

function Tabs() {
  const { colors } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
      }}
    >
      <Tab.Screen
        name="FamilyList"
        component={FamilyListScreen}
        options={{
          tabBarLabel: 'List',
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
          tabBarLabel: 'Map',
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
    </NavigationContainer>
  );
}

// A typical iPhone's logical screen size, so the web preview used for Windows
// testing looks and behaves like a phone instead of stretching to fill the
// browser window.
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;

function WebPhoneFrame({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'web') return <>{children}</>;

  const frameWidth = Math.min(PHONE_WIDTH, width - 40);
  const frameHeight = Math.min(PHONE_HEIGHT, height - 40);

  return (
    <View style={frameStyles.page}>
      <View style={[frameStyles.frame, { width: frameWidth, height: frameHeight }]}>{children}</View>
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
});

export default function App() {
  return (
    <WebPhoneFrame>
      <ThemeProvider>
        <PeopleProvider>
          <TreeSettingsProvider>
            <AppNavigation />
          </TreeSettingsProvider>
        </PeopleProvider>
      </ThemeProvider>
    </WebPhoneFrame>
  );
}
