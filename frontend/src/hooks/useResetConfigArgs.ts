import type { Dispatch, SetStateAction } from 'react';
import { useCallback } from 'react';

/**
 * Builds API reset arguments and applies explicitly supplied reset settings.
 * Pass `leading` from a module constant so callback identity stays stable across renders.
 */
export function useResetConfigArgs<TArgs extends unknown[], TConfig extends object>({
  leading,
  config,
  setConfig,
  wrap = false,
}: {
  leading: readonly unknown[];
  config: TConfig;
  setConfig: Dispatch<SetStateAction<TConfig>>;
  wrap?: boolean;
}) {
  const resetArgs = useCallback(() => [...leading, wrap ? { config } : config] as TArgs, [config, leading, wrap]);
  const onResetArgs = useCallback(
    (args: TArgs) => {
      const value = args[leading.length];
      const settings = wrap && value !== null && typeof value === 'object' && 'config' in value ? value.config : value;
      if (settings === null || typeof settings !== 'object') return;
      const definedSettings = Object.fromEntries(Object.entries(settings).filter(([, item]) => item !== undefined));
      setConfig((current) => ({ ...current, ...definedSettings }));
    },
    [leading, setConfig, wrap],
  );
  return { resetArgs, onResetArgs };
}
