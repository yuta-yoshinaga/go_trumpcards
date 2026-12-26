import { describe, expect, it } from 'vitest';
import { mergeResetArgs } from './mergeResetArgs';

describe('mergeResetArgs', () => {
  it.each([
    { base: ['reset', { config: { a: 1 } }], parsed: ['reset'], expected: ['reset', { config: { a: 1 } }] },
    { base: ['reset', { a: 1 }], parsed: ['reset', { a: 2 }], expected: ['reset', { a: 2 }] },
    { base: ['reset', undefined, { a: 1 }], parsed: ['reset'], expected: ['reset', undefined, { a: 1 }] },
    {
      base: ['reset', undefined, undefined, undefined, undefined, undefined, { a: 1 }],
      parsed: ['reset'],
      expected: ['reset', undefined, undefined, undefined, undefined, undefined, { a: 1 }],
    },
    { base: ['reset', 0], parsed: ['reset', undefined, 2], expected: ['reset', 0, 2] },
    {
      base: ['reset', { n: { x: 1, y: 2 } }],
      parsed: ['reset', { n: { x: 3 } }],
      expected: ['reset', { n: { x: 3, y: 2 } }],
    },
    { base: ['reset', [1, 2]], parsed: ['reset', [9]], expected: ['reset', [9]] },
    { base: ['reset'], parsed: ['reset', 'tail'], expected: ['reset', 'tail'] },
  ] as { base: unknown[]; parsed: unknown[]; expected: unknown[] }[])(
    'merges $base with $parsed',
    ({ base, parsed, expected }) => {
      expect(mergeResetArgs(base, parsed)).toEqual(expected);
    },
  );

  it('does not mutate the base', () => {
    const base: unknown[] = ['reset', { config: { a: 1, b: 2 } }];
    mergeResetArgs(base, ['reset', { config: { a: 3 } }]);
    expect(base).toEqual(['reset', { config: { a: 1, b: 2 } }]);
  });
});
