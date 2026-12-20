/** A client key is a secret, so only its ends are shown, and a very short key is not shown at all. */
export function maskKey(key: string): string {
  if (key.length <= 4) return '…';
  if (key.length <= 12) return `${key.slice(0, 2)}…${key.slice(-2)}`;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}
