import {
  createGuestUser,
  validPresenceUser,
  type PresenceUser,
} from '@formd/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PROFILE_STORAGE_KEY = 'formd.profile';

export function createDefaultMobileProfile(): PresenceUser {
  return createGuestUser('mobile');
}

export function getAvatarInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  return trimmed.slice(0, 1).toUpperCase();
}

export async function loadProfile(): Promise<PresenceUser> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (validPresenceUser(parsed)) {
        return { ...parsed, client: 'mobile' };
      }
    }
  } catch {
    // Fall back to a fresh profile
  }
  const fresh = createDefaultMobileProfile();
  await saveProfile(fresh);
  return fresh;
}

export async function saveProfile(profile: PresenceUser): Promise<void> {
  try {
    await AsyncStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore transient storage errors
  }
}
