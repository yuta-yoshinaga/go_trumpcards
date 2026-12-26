import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { actionLogApi } from '../api/gameApi';
import { formatActionLog } from '../utils/cli/formatActionLog';
import { mergeResetArgs } from '../utils/cli/mergeResetArgs';
import type { CliGameConfig } from '../utils/cli/types';

/** Log callbacks provided by useCliMode. */
export interface CliLogCallbacks {
  addInput: (text: string) => void;
  addOutput: (text: string) => void;
  addError: (text: string) => void;
  clearLog?: () => void;
}

/**
 * Hook that wires CLI command input to a game API exec function.
 *
 * `options.onCommandSuccess` runs with the parsed args after `exec` resolves for a
 * command. `exec` reports API failures through its own error state rather than
 * rejecting, so this signals "the command was dispatched", not "the server
 * accepted it" (matching the web buttons, which also act after dispatch).
 */
export function useCliGame<TState, TArgs extends unknown[]>(
  exec: (...args: TArgs) => Promise<unknown>,
  config: CliGameConfig<TState, TArgs>,
  state: TState | null,
  callbacks: CliLogCallbacks,
  options: { onCommandSuccess?: (args: TArgs) => void } = {},
) {
  const { t } = useTranslation('common');
  const configRef = useRef(config);
  configRef.current = config;
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const execRef = useRef(exec);
  execRef.current = exec;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const pendingCommandRef = useRef(false);

  // Format and output state when it changes after a CLI command
  useEffect(() => {
    if (pendingCommandRef.current && state !== null) {
      pendingCommandRef.current = false;
      callbacksRef.current.addOutput(configRef.current.formatResponse(state));
    }
  }, [state]);

  const handleCommand = useCallback(
    async (input: string) => {
      const { addInput, addOutput, addError, clearLog } = callbacksRef.current;
      const cfg = configRef.current;
      const cmd = input.trim().toLowerCase();

      // Built-in commands
      if (cmd === 'help' || cmd === '?') {
        addInput(input);
        addOutput(cfg.helpText.join('\n'));
        return;
      }
      if (cmd === 'clear') {
        clearLog?.();
        return;
      }

      addInput(input);

      // Parse command
      // **API を呼ばずに答えられるコマンドもある (#4792)。**手元の状態を読むだけの
      // 問い合わせ (Wasp の legal など) は、何も計算しない API アクションを
      // 増やさずに済む。parseCommand より先に見る。
      const local = cfg.localCommand?.(input, cfg.gameName);
      if (local != null) {
        addOutput(local);
        return;
      }

      const parsed = cfg.parseCommand(input);
      if ('error' in parsed) {
        addError(parsed.error);
        return;
      }

      if (isLogRequest(parsed.args)) {
        try {
          const { entries } = await actionLogApi[cfg.gameName]();
          addOutput(entries.length === 0 ? t('actionLog.empty') : formatActionLog(entries, t));
        } catch (e) {
          addError(e instanceof Error ? e.message : 'Error fetching action log');
        }
        return;
      }

      const args =
        cfg.resetArgs && isResetRequest(parsed.args) ? mergeResetArgs(cfg.resetArgs(), parsed.args) : parsed.args;

      // Execute API call — state will be formatted in useEffect after re-render
      try {
        pendingCommandRef.current = true;
        const succeeded = await execRef.current(...args);
        if (cfg.resetArgs && isResetRequest(parsed.args) && succeeded === true) {
          cfg.onResetArgs?.(parsed.args);
        }
        optionsRef.current.onCommandSuccess?.(args);
      } catch (e) {
        pendingCommandRef.current = false;
        addError(e instanceof Error ? e.message : 'Error executing command');
      }
    },
    [t],
  );

  return { handleCommand };
}

function isLogRequest(args: unknown[]): boolean {
  return (
    args.length === 1 &&
    (args[0] === 'log' ||
      (typeof args[0] === 'object' && args[0] !== null && 'command' in args[0] && args[0].command === 'log'))
  );
}

function isResetRequest(args: unknown[]): boolean {
  return (
    args[0] === 'reset' ||
    (args.length === 1 &&
      typeof args[0] === 'object' &&
      args[0] !== null &&
      'command' in args[0] &&
      args[0].command === 'reset')
  );
}
