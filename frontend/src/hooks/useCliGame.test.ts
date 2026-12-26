import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { actionLogApi } from '../api/gameApi';
import type { CliGameConfig } from '../utils/cli/types';
import { useCliGame } from './useCliGame';

vi.mock('../api/gameApi', () => ({ actionLogApi: { aluette: vi.fn() } }));

type MockState = { score: number };
type MockArgs = [string, number?];

function makeConfig(overrides?: Partial<CliGameConfig<MockState, MockArgs>>): CliGameConfig<MockState, MockArgs> {
  return {
    gameName: 'aluette',
    parseCommand: (input) => {
      if (input === 'hit') return { args: ['hit'] };
      if (input.startsWith('bet ')) return { args: ['bet', Number(input.split(' ')[1])] };
      return { error: `Unknown: ${input}` };
    },
    formatResponse: (state) => `score: ${state.score}`,
    helpText: ['hit - draw card', 'bet <n> - place bet'],
    ...overrides,
  };
}

describe('useCliGame', () => {
  it.each([
    { label: 'string argument', args: ['log'] },
    { label: 'command object', args: [{ command: 'log' }] },
    { label: 'wrapped command object', args: [{ command: 'log', extra: true }] },
  ])('routes parsed $label to action log without changing state', async ({ args }) => {
    vi.mocked(actionLogApi.aluette).mockClear();
    const exec = vi.fn().mockResolvedValue(undefined);
    const formatResponse = vi.fn(() => 'formatted state');
    const addOutput = vi.fn();
    const addError = vi.fn();
    vi.mocked(actionLogApi.aluette).mockResolvedValueOnce({
      entries: [{ turnNumber: 1, playerIdx: 0, actionType: 'play', detail: 'played' }],
    });
    const parseCommand = () => ({ args: args as MockArgs });
    const { result, rerender } = renderHook(
      ({ state }: { state: MockState | null }) =>
        useCliGame(exec, makeConfig({ parseCommand, formatResponse }), state, {
          addInput: vi.fn(),
          addOutput,
          addError,
        }),
      { initialProps: { state: { score: 4 } as MockState | null } },
    );

    await act(async () => {
      await result.current.handleCommand('log');
    });
    expect(actionLogApi.aluette).toHaveBeenCalledOnce();
    expect(exec).not.toHaveBeenCalled();
    expect(formatResponse).not.toHaveBeenCalled();
    expect(addOutput).toHaveBeenCalledWith(expect.stringContaining('played'));
    rerender({ state: { score: 5 } });
    expect(formatResponse).not.toHaveBeenCalled();
  });

  it('shows the translated empty message and leaves l aliases to the parser', async () => {
    vi.mocked(actionLogApi.aluette).mockClear();
    const exec = vi.fn().mockResolvedValue(undefined);
    const addOutput = vi.fn();
    const parseCommand = (input: string) =>
      input === 'log' ? { args: ['log'] as MockArgs } : { args: ['l'] as MockArgs };
    vi.mocked(actionLogApi.aluette).mockResolvedValueOnce({ entries: [] });
    const { result } = renderHook(() =>
      useCliGame(exec, makeConfig({ parseCommand }), null, {
        addInput: vi.fn(),
        addOutput,
        addError: vi.fn(),
      }),
    );
    await act(async () => {
      await result.current.handleCommand('log');
    });
    expect(addOutput).toHaveBeenCalledWith('棋譜はありません。');
    await act(async () => {
      await result.current.handleCommand('l');
    });
    expect(actionLogApi.aluette).toHaveBeenCalledOnce();
    expect(exec).toHaveBeenCalledWith('l');
  });

  it('reports action log API errors and preserves normal command formatting', async () => {
    const exec = vi.fn().mockResolvedValue(undefined);
    const formatResponse = vi.fn(() => 'updated state');
    const addError = vi.fn();
    const addOutput = vi.fn();
    vi.mocked(actionLogApi.aluette).mockRejectedValueOnce(new Error('log unavailable'));
    const parseCommand = (input: string) =>
      input === 'log' ? { args: ['log'] as MockArgs } : makeConfig().parseCommand(input);
    const { result, rerender } = renderHook(
      ({ state }: { state: MockState | null }) =>
        useCliGame(exec, makeConfig({ formatResponse, parseCommand }), state, {
          addInput: vi.fn(),
          addOutput,
          addError,
        }),
      { initialProps: { state: null as MockState | null } },
    );
    await act(async () => {
      await result.current.handleCommand('log');
    });
    expect(addError).toHaveBeenCalledWith('log unavailable');
    await act(async () => {
      await result.current.handleCommand('hit');
    });
    rerender({ state: { score: 9 } });
    expect(formatResponse).toHaveBeenCalledWith({ score: 9 });
    expect(addOutput).toHaveBeenCalledWith('updated state');
  });

  it('calls exec with parsed args on valid command', async () => {
    const exec = vi.fn().mockResolvedValue(undefined);
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();

    const { result } = renderHook(() =>
      useCliGame(exec, makeConfig(), { score: 21 }, { addInput, addOutput, addError }),
    );

    await act(async () => {
      await result.current.handleCommand('hit');
    });

    expect(addInput).toHaveBeenCalledWith('hit');
    expect(exec).toHaveBeenCalledWith('hit');
  });

  it('merges reset arguments for exec and reports parsed arguments to reset config', async () => {
    const exec = vi.fn().mockResolvedValue(true);
    const onCommandSuccess = vi.fn();
    const onResetArgs = vi.fn();
    const { result } = renderHook(() =>
      useCliGame(
        exec,
        makeConfig({
          resetArgs: () => ['reset', { config: { cpuDifficulty: 2, targetPoints: 7 } }] as unknown as MockArgs,
          onResetArgs,
          parseCommand: () => ({ args: ['reset', { config: { cpuDifficulty: 0 } }] as unknown as MockArgs }),
        }),
        null,
        { addInput: vi.fn(), addOutput: vi.fn(), addError: vi.fn() },
        { onCommandSuccess },
      ),
    );

    await act(async () => result.current.handleCommand('reset'));

    const expected = ['reset', { config: { cpuDifficulty: 0, targetPoints: 7 } }];
    expect(exec).toHaveBeenCalledWith(...(expected as MockArgs));
    expect(onCommandSuccess).toHaveBeenCalledWith(expected);
    expect(onResetArgs).toHaveBeenCalledWith(['reset', { config: { cpuDifficulty: 0 } }]);
  });

  it('recognizes object-form reset commands', async () => {
    const exec = vi.fn().mockResolvedValue(true);
    const onResetArgs = vi.fn();
    const parsed = [{ command: 'reset', cpuDifficulty: 2 }] as unknown as MockArgs;
    const { result } = renderHook(() =>
      useCliGame(
        exec,
        makeConfig({ resetArgs: () => ['reset', 0] as MockArgs, parseCommand: () => ({ args: parsed }), onResetArgs }),
        null,
        { addInput: vi.fn(), addOutput: vi.fn(), addError: vi.fn() },
      ),
    );
    await act(async () => result.current.handleCommand('reset'));
    expect(exec).toHaveBeenCalledWith({ command: 'reset', cpuDifficulty: 2 }, 0);
    expect(onResetArgs).toHaveBeenCalledWith(parsed);
  });

  it.each([false, undefined])('does not call onResetArgs when reset exec returns %s', async (resultValue) => {
    const exec = vi.fn().mockResolvedValue(resultValue);
    const onResetArgs = vi.fn();
    const { result } = renderHook(() =>
      useCliGame(
        exec,
        makeConfig({ resetArgs: () => ['reset'] as MockArgs, parseCommand: () => ({ args: ['reset'] }), onResetArgs }),
        null,
        { addInput: vi.fn(), addOutput: vi.fn(), addError: vi.fn() },
      ),
    );
    await act(async () => result.current.handleCommand('reset'));
    expect(exec).toHaveBeenCalledOnce();
    expect(onResetArgs).not.toHaveBeenCalled();
  });

  it('does not call onResetArgs for non-reset commands', async () => {
    const exec = vi.fn().mockResolvedValue(true);
    const onResetArgs = vi.fn();
    const { result } = renderHook(() =>
      useCliGame(exec, makeConfig({ resetArgs: () => ['reset'] as MockArgs, onResetArgs }), null, {
        addInput: vi.fn(),
        addOutput: vi.fn(),
        addError: vi.fn(),
      }),
    );
    await act(async () => result.current.handleCommand('hit'));
    expect(exec).toHaveBeenCalledWith('hit');
    expect(onResetArgs).not.toHaveBeenCalled();
  });

  it('does not merge non-reset commands or configs without resetArgs', async () => {
    const exec = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      useCliGame(exec, makeConfig({ parseCommand: () => ({ args: ['bet', 3] }) }), null, {
        addInput: vi.fn(),
        addOutput: vi.fn(),
        addError: vi.fn(),
      }),
    );

    await act(async () => result.current.handleCommand('bet 3'));
    expect(exec).toHaveBeenCalledWith('bet', 3);
  });

  it('formats output via useEffect when state changes after command', async () => {
    const exec = vi.fn().mockResolvedValue(undefined);
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();
    const { result, rerender } = renderHook(
      ({ s }: { s: MockState | null }) => useCliGame(exec, makeConfig(), s, { addInput, addOutput, addError }),
      { initialProps: { s: null as MockState | null } },
    );

    await act(async () => {
      await result.current.handleCommand('hit');
    });

    // State hasn't changed yet — no output
    expect(addOutput).not.toHaveBeenCalled();

    // Simulate state update (as would happen after exec updates useGameApi state)
    rerender({ s: { score: 21 } });

    expect(addOutput).toHaveBeenCalledWith('score: 21');
  });

  it('handles a command with arguments', async () => {
    const exec = vi.fn().mockResolvedValue(undefined);
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();

    const { result } = renderHook(() =>
      useCliGame(exec, makeConfig(), { score: 10 }, { addInput, addOutput, addError }),
    );

    await act(async () => {
      await result.current.handleCommand('bet 100');
    });

    expect(exec).toHaveBeenCalledWith('bet', 100);
  });

  it('handles parse error', async () => {
    const exec = vi.fn();
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();

    const { result } = renderHook(() => useCliGame(exec, makeConfig(), null, { addInput, addOutput, addError }));

    await act(async () => {
      await result.current.handleCommand('xyz');
    });

    expect(addInput).toHaveBeenCalledWith('xyz');
    expect(exec).not.toHaveBeenCalled();
    expect(addError).toHaveBeenCalledWith('Unknown: xyz');
  });

  it('handles exec error with message', async () => {
    const exec = vi.fn().mockRejectedValue(new Error('Network error'));
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();

    const { result } = renderHook(() => useCliGame(exec, makeConfig(), null, { addInput, addOutput, addError }));

    await act(async () => {
      await result.current.handleCommand('hit');
    });

    expect(addError).toHaveBeenCalledWith('Network error');
  });

  it('handles exec error without message', async () => {
    const exec = vi.fn().mockRejectedValue('unknown');
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();

    const { result } = renderHook(() => useCliGame(exec, makeConfig(), null, { addInput, addOutput, addError }));

    await act(async () => {
      await result.current.handleCommand('hit');
    });

    expect(addError).toHaveBeenCalledWith('Error executing command');
  });

  it('shows help text', async () => {
    const exec = vi.fn();
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();

    const { result } = renderHook(() => useCliGame(exec, makeConfig(), null, { addInput, addOutput, addError }));

    await act(async () => {
      await result.current.handleCommand('help');
    });

    expect(addInput).toHaveBeenCalledWith('help');
    expect(addOutput).toHaveBeenCalledWith('hit - draw card\nbet <n> - place bet');
    expect(exec).not.toHaveBeenCalled();
  });

  it('handles ? as help alias', async () => {
    const exec = vi.fn();
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();

    const { result } = renderHook(() => useCliGame(exec, makeConfig(), null, { addInput, addOutput, addError }));

    await act(async () => {
      await result.current.handleCommand('?');
    });

    expect(addOutput).toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });

  it('handles clear command', async () => {
    const exec = vi.fn();
    const addInput = vi.fn();
    const addOutput = vi.fn();
    const addError = vi.fn();
    const clearLog = vi.fn();

    const { result } = renderHook(() =>
      useCliGame(exec, makeConfig(), null, { addInput, addOutput, addError, clearLog }),
    );

    await act(async () => {
      await result.current.handleCommand('clear');
    });

    expect(clearLog).toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });
});
