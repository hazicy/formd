import AsyncStorage from '@react-native-async-storage/async-storage';
import { PortalHost } from '@rn-primitives/portal';
import * as Crypto from 'expo-crypto';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '../components/ui';
import {
  BackendContext,
  backendStorageKey,
  defaultBackend,
} from '../lib/backend';
import { WorkspaceProvider } from '../lib/workspace';

if (typeof globalThis.crypto === 'undefined') {
  Object.defineProperty(globalThis, 'crypto', {
    value: {
      getRandomValues: Crypto.getRandomValues,
      randomUUID: Crypto.randomUUID,
    },
    configurable: true,
  });
}

export default function RootLayout() {
  const [url, setUrl] = useState(
    Platform.OS === 'android' ? null : defaultBackend,
  );

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let cancelled = false;
    void AsyncStorage.getItem(backendStorageKey)
      .then((saved) => {
        if (!cancelled) setUrl(saved || defaultBackend);
      })
      .catch(() => {
        if (cancelled) return;
        setUrl(defaultBackend);
        Alert.alert('无法读取服务器设置', '本次先使用默认服务器。');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(next: string) {
    await AsyncStorage.setItem(backendStorageKey, next);
    setUrl(next);
  }

  return (
    <SafeAreaProvider style={{ backgroundColor: colors.canvas }}>
      {url !== null && (
        <BackendContext.Provider value={{ url, save }}>
          <WorkspaceProvider apiUrl={url}>
            <Stack
              screenOptions={{
                headerShown: false,
                gestureEnabled: true,
                contentStyle: { backgroundColor: colors.canvas },
              }}
            />
          </WorkspaceProvider>
        </BackendContext.Provider>
      )}
      <PortalHost />
    </SafeAreaProvider>
  );
}
