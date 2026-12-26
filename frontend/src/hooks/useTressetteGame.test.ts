import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tressetteApi } from '../api/gameApi';
import { makeTressetteState } from '../test/stateFactories';
import { useTressetteGame } from './useTressetteGame';

vi.mock('../api/gameApi', () => ({
  tressetteApi: { exec: vi.fn() },
}));

const mockExec = vi.mocked(tressetteApi.exec);

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
}

const defaultState = makeTressetteState();

beforeEach(() => {
  mockExec.mockResolvedValue(defaultState);
});

describe('useTressetteGame', () => {
  it('exposes reset arguments from the current config', async () => {
    const { result } = renderHook(() => useTressetteGame(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.state).not.toBeNull());

    expect(result.current.resetArgs()).toEqual(['reset', undefined, undefined, result.current.tressetteConfig]);
  });

  it('calls reset on mount with default config', async () => {
    renderHook(() => useTressetteGame(), { wrapper: createWrapper() });
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        targetPoints: 21,
      }),
    );
  });

  it('returns initial state after mount', async () => {
    const { result } = renderHook(() => useTressetteGame(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.state).toEqual(defaultState));
  });

  it('handlePlay dispatches play with the single selected card', async () => {
    const { result } = renderHook(() => useTressetteGame(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.state).not.toBeNull());

    act(() => {
      result.current.toggleCard(1);
    });
    mockExec.mockClear();
    mockExec.mockResolvedValue(defaultState);
    act(() => {
      result.current.handlePlay();
    });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', undefined, 1));
  });

  it('handleNextTrick dispatches next command', async () => {
    const { result } = renderHook(() => useTressetteGame(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.state).not.toBeNull());

    mockExec.mockClear();
    mockExec.mockResolvedValue(defaultState);
    act(() => {
      result.current.handleNextTrick();
    });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
  });

  it('handleNextRound dispatches nextround command', async () => {
    const { result } = renderHook(() => useTressetteGame(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.state).not.toBeNull());

    mockExec.mockClear();
    mockExec.mockResolvedValue(defaultState);
    act(() => {
      result.current.handleNextRound();
    });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });
});
