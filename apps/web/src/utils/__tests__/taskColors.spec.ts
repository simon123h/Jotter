import { describe, it, expect } from 'vitest';
import { getTaskColorHex, getTaskCardTintStyle, TASK_COLOR_HEX } from '../taskColors';

describe('task colors', () => {
  it('resolves each named palette color', () => {
    for (const [name, hex] of Object.entries(TASK_COLOR_HEX)) {
      expect(getTaskColorHex(name)).toBe(hex);
    }
  });

  it.each(['#abc', '#1234', '#12ABEF', '#12345678'])('uses the stored hex color %s to tint the card', (color) => {
    expect(getTaskColorHex(color)).toBe(color);
    expect(getTaskCardTintStyle(color)).toEqual({
      '--card-tint': color,
      'background-color': `color-mix(in srgb, ${color} 20%, var(--theme-bg-card))`,
      'border-color': `color-mix(in srgb, ${color} 40%, var(--theme-border))`,
    });
  });

  it.each([undefined, null, '', 'unknown', 'constructor', 'toString', '#12', '#12345', '#1234567', '#123456789', '#aBcG'])(
    'ignores an unset or invalid color (%s)',
    (color) => {
      expect(getTaskColorHex(color)).toBeUndefined();
      expect(getTaskCardTintStyle(color)).toEqual({});
    }
  );
});
