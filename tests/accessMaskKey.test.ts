import { describe, expect, test } from 'bun:test';
import { maskKey } from '../src/features/access/maskKey';

describe('masking a client key', () => {
  test('shows only the ends of a long key', () => {
    expect(maskKey('sk-proxy-0123456789abcdef')).toBe('sk-p…cdef');
  });

  test('shows even less of a short key, and none of a tiny one', () => {
    expect(maskKey('short-key')).toBe('sh…ey');
    expect(maskKey('abcd')).toBe('…');
  });
});
