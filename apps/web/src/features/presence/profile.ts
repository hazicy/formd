import {
  createGuestUser,
  validPresenceUser,
  type PresenceUser,
} from '@formd/shared';

export function loadProfile(): PresenceUser {
  try {
    const saved = JSON.parse(localStorage.getItem('formd.profile') ?? 'null');
    if (validPresenceUser(saved)) return { ...saved, client: 'web' };
  } catch {
    /* anonymous defaults */
  }
  const guest = createGuestUser('web');
  saveProfile(guest);
  return guest;
}

export function saveProfile(profile: PresenceUser) {
  try {
    localStorage.setItem('formd.profile', JSON.stringify(profile));
  } catch {
    /* private browsing */
  }
}
