import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useResetConfigArgs } from './useResetConfigArgs';

const config = { alpha: 1, beta: 2 };
const leading = ['reset', undefined, undefined] as const;

describe('useResetConfigArgs', () => {
  it.each([
    { leading: ['reset'] as const, index: 1 },
    { leading: ['reset', undefined, undefined] as const, index: 3 },
    { leading: ['reset', -1, 0, 0] as const, index: 4 },
  ])('places config after $index leading args', ({ leading: before, index }) => {
    const { result } = renderHook(() => useResetConfigArgs({ leading: before, config, setConfig: vi.fn() }));
    expect(result.current.resetArgs()).toEqual([...before, config]);
    expect(result.current.resetArgs()).toHaveLength(index + 1);
  });

  it('wraps config when requested', () => {
    const { result } = renderHook(() =>
      useResetConfigArgs({ leading: ['reset'], config, setConfig: vi.fn(), wrap: true }),
    );
    expect(result.current.resetArgs()).toEqual(['reset', { config }]);
  });

  it.each([
    { leading: ['reset', undefined, undefined, undefined, undefined] as const, config: { cpuDifficulty: 2 } },
    { leading: ['reset', undefined, undefined, undefined] as const, config: { cpuDifficulty: 2, pointLimit: 21 } },
    { leading: ['reset', undefined] as const, config: { cpuDifficulty: 2, pointLimit: 7500 } },
  ])('keeps each page reset tuple shape', ({ leading: before, config: currentConfig }) => {
    const { result } = renderHook(() =>
      useResetConfigArgs({ leading: before, config: currentConfig, setConfig: vi.fn() }),
    );
    expect(result.current.resetArgs()).toEqual([...before, currentConfig]);
  });

  it('merges only defined keys from parsed config', () => {
    const setConfig = vi.fn();
    const { result } = renderHook(() => useResetConfigArgs({ leading, config, setConfig }));
    act(() => result.current.onResetArgs(['reset', undefined, undefined, { alpha: 9, beta: undefined }]));
    expect(setConfig).toHaveBeenCalledOnce();
    expect(setConfig.mock.calls[0][0](config)).toEqual({ alpha: 9, beta: 2 });
  });

  it('does not set config when no config is present', () => {
    const setConfig = vi.fn();
    const { result } = renderHook(() => useResetConfigArgs({ leading, config, setConfig }));
    act(() => result.current.onResetArgs(['reset', undefined, undefined]));
    expect(setConfig).not.toHaveBeenCalled();
  });
});
