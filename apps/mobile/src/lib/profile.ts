export function getAvatarInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";

  return trimmed.slice(0, 1).toUpperCase();
}
