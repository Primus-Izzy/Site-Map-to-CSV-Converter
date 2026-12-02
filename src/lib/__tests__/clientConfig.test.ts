import { describe, it, expect } from 'vitest';
import { positiveInt } from '../clientConfig';

describe('positiveInt', () => {
  it('falls back for anything but a positive whole number', () => {
    // Regression: parseInt('10MB') is 10 and parseInt('abc') is NaN, and a NaN
    // limit made `file.size > limit` always false, so uploads had no limit.
    for (const raw of [undefined, '', '  ', 'abc', '10MB', '-5', '0', '1.5']) {
      expect(positiveInt(raw, 42), String(raw)).toBe(42);
    }
  });

  it('accepts a positive whole number', () => {
    expect(positiveInt('5242880', 42)).toBe(5242880);
  });
});
