import { describe, it, expect } from 'vitest';
import { colorHex, TASK_COLORS } from './taskColors';

describe('task colors', () => {
  it('resolves each named palette color', () => {
    for (const { id, hex } of TASK_COLORS) {
      expect(colorHex(id)).toBe(hex);
    }
  });

  it.each(['#abc', '#1234', '#12ABEF', '#12345678'])('preserves a valid stored hex color %s', (color) => {
    expect(colorHex(color)).toBe(color);
  });

  it.each([undefined, null, '', 'unknown', 'constructor', 'toString', '#12', '#12345', '#1234567', '#123456789', '#aBcG'])(
    'ignores an unset or invalid color (%s)',
    (color) => {
      expect(colorHex(color)).toBeUndefined();
    }
  );
});
