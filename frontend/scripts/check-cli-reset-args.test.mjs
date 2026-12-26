import { describe, expect, it } from 'vitest';
import { checkPage, declaredShape, loadPage } from './check-cli-reset-args.mjs';

const ROOT = process.cwd();
const none = { pending: new Set() };
const API = `export const xApi = { exec: (command: string, cardIndex?: number, config?: XConfig) => post(command) };`;
const check = (name, sources, parsers = [], options = none, api = API) =>
  checkPage(name, sources, parsers, api, options);

/** Load a real page and break it by replacing text that must be there. */
function broken(name, where, from, to) {
  const loaded = loadPage(ROOT, name);
  const texts = loaded[where];
  const index = texts.findIndex((text) => text.includes(from));
  if (index < 0) throw new Error(`${name}: "${from}" not found, so this case would prove nothing`);
  texts[index] = texts[index].replace(from, to);
  return check(name, loaded.sources, loaded.parsers, none, loaded.api).errors.join('\n');
}

const wired = `
  const LEADING = ['reset', undefined] as const;
  const { resetArgs, onResetArgs } = useResetConfigArgs({ leading: LEADING, config, setConfig });
  const cli = { parseCommand, resetArgs, onResetArgs };
  const reset = () => exec(...resetArgs());`;

describe('check-cli-reset-args', () => {
  it.each(['Belote', 'Napoleon', 'Aluette', 'BaccaratBanque', 'Sevens'])('accepts the wired page %s', (name) => {
    const { sources, parsers, api } = loadPage(ROOT, name);
    expect(check(name, sources, parsers, none, api)).toMatchObject({ status: 'wired', errors: [] });
  });

  it.each(['Holdem', 'Pineapple', 'FiveCardStud'])('reads the wired reset and selected API clients for %s', (name) => {
    const { sources, parsers, api } = loadPage(ROOT, name);
    expect(api).toBeTruthy();
    expect(check(name, sources, parsers, none, api)).toMatchObject({ status: 'wired', errors: [] });
  });

  it.each(['PigsTail', 'Bourre', 'Tichu', 'SixCardGolf', 'OldMaid', 'Horse', 'BlackJack'])(
    'checks the special reset form of %s',
    (name) => {
      const { sources, parsers, api } = loadPage(ROOT, name);
      expect(check(name, sources, parsers, none, api)).toMatchObject({ status: 'wired', errors: [] });
    },
  );

  it('rejects a special page left in PENDING', () => {
    const { sources, parsers, api } = loadPage(ROOT, 'PigsTail');
    expect(check('PigsTail', sources, parsers, { pending: new Set(['PigsTail']) }, api).errors.join()).toContain(
      'already wired',
    );
  });

  it('requires synchronization and every selected API for special pages', () => {
    expect(broken('Bourre', 'sources', '      onResetArgs,', '')).toContain('onResetArgs');
    const { sources, parsers, api } = loadPage(ROOT, 'Horse');
    expect(check('Horse', sources, parsers, none, [api[0], undefined]).errors.join()).toContain('cannot read API');
  });

  it('rejects broken real object and positional reset arguments', () => {
    expect(
      broken(
        'Bourre',
        'sources',
        "[{ command: 'reset', config: { cpuDifficulty } }]",
        "[{ command: 'reset', difficulty: cpuDifficulty }]",
      ),
    ).toContain('config');
    expect(
      broken('PigsTail', 'sources', "['reset', undefined, playerCount]", "['reset', playerCount, undefined]"),
    ).toContain('API parameter');
    expect(
      broken('OldMaid', 'sources', 'game.gameSettings.cpuPlacementStrategy,', 'game.gameSettings.mode,'),
    ).toContain('API parameter');
    expect(
      broken(
        'Horse',
        'sources',
        "['reset', { config: { seats, handsPerDiscipline } }]",
        "['reset', { seats, handsPerDiscipline }]",
      ),
    ).toContain('cannot read');
  });

  it('fails a real page that loses either CLI property', () => {
    expect(broken('Belote', 'sources', 'resetArgs: game.resetArgs,', '')).toContain('no resetArgs');
    expect(broken('Aluette', 'sources', 'onResetArgs: game.onResetArgs,', '')).toContain('no onResetArgs');
  });

  it('fails a real page whose hook puts the settings elsewhere', () => {
    expect(
      broken('Belote', 'sources', "['reset', undefined, undefined] as const", "['reset', undefined] as const"),
    ).toContain('position 3, resetArgs at position 2');
    expect(broken('Aluette', 'sources', 'wrap: true', 'wrap: false')).toContain('inside { config }');
  });

  it('fails a real page whose parser puts the settings elsewhere', () => {
    expect(broken('Aluette', 'parsers', '{ config: { cpuDifficulty: level } }', '{ cpuDifficulty: level }')).toContain(
      'the CLI parser puts the settings at position 1,',
    );
  });

  it.each([
    ['positional', `exec('reset', undefined, config);`],
    ['object form', `exec({ command: 'reset', cpuDifficulty });`],
    ['hook spread', `exec(...game.resetArgs());`],
  ])('fails an unwired page whose reset sends settings (%s)', (_, call) => {
    expect(check('X', [`const cli = { parseCommand }; ${call}`]).errors).toHaveLength(1);
  });

  it('ignores resets that send no settings and the reset made on mount', () => {
    const source = `const cli = { parseCommand }; exec('reset', undefined);
      useEffect(() => { exec('reset', DEFAULT_CONFIG); }, []);`;
    expect(check('X', [source])).toEqual({ status: 'none', compared: 0, errors: [] });
  });

  it('enforces server-kept settings on reset handlers', () => {
    const options = { pending: new Set(), serverKeepsSettings: new Map([['X', 'server retains config']]) };
    const page = (handler, cli = 'parseCommand') => [
      `const cli = { ${cli} }; const handleReset = useCallback(() => ${handler}, []); const setting = () => exec('reset', { config }); <Button onReset={handleReset} />;`,
    ];
    expect(check('X', page("exec('reset')"), [], options).errors).toEqual([]);
    expect(check('X', page("exec('reset', { config })"), [], options).errors.join()).toContain(
      'reset handler sends settings',
    );
    expect(check('X', page("exec('reset')", 'parseCommand, resetArgs'), [], options).errors.join()).toContain(
      'has resetArgs',
    );
    expect(
      check(
        'X',
        [page("exec('reset')")[0].replace('onReset={handleReset}', "onReset={() => exec('reset', { config })}")],
        [],
        options,
      ).errors.join(),
    ).toContain('reset button');
  });

  it('checks server-kept pages whose CLI can set config and manual reset delegates', () => {
    const options = {
      pending: new Set(),
      serverKeepsSettings: new Map([['X', { reason: 'server retains config', cliSetsFromState: true }]]),
    };
    const page = `const cli = { parseCommand }; const handleReset = () => exec('reset'); const handleManualReset = () => handleReset(); <Button onReset={handleManualReset} />;`;
    const parser = [`return { args: ['reset', undefined, { config }] };`];
    expect(check('X', [page], parser, options).errors).toEqual([]);
    expect(
      check('X', [page + 'const [drawSetting, setDrawSetting] = useState(1);'], parser, options).errors.join(),
    ).toContain('setting useState');
    expect(
      check('X', [page.replace("exec('reset')", "exec('reset', { config })")], parser, options).errors.join(),
    ).toContain('reset handler sends settings');
    expect(
      check(
        'X',
        [page.replace('handleReset(); <Button', "exec('reset', { config }); <Button")],
        parser,
        options,
      ).errors.join(),
    ).toContain('reset handler sends settings');
  });

  it.each(['Klondike', 'Whitehead', 'Spider', 'MrsMop'])('accepts server-kept page %s', (name) => {
    const { sources, parsers, api } = loadPage(ROOT, name);
    expect(checkPage(name, sources, parsers, api).errors).toEqual([]);
  });

  it.each(['Klondike', 'Whitehead'])('checks state-backed settings on %s', (name) => {
    const { sources, parsers, api } = loadPage(ROOT, name);
    expect(checkPage(name, sources, parsers, api)).toMatchObject({ status: 'wired', errors: [] });
    expect(broken(name, 'sources', 'parseCommand:', 'onResetArgs, parseCommand:')).toContain('unnecessary onResetArgs');
    expect(
      broken(name, 'sources', 'const resetArgs =', 'const [drawSetting] = useState(1); const resetArgs ='),
    ).toContain('setting useState');
    expect(
      broken(name, 'sources', "'reset',\n      undefined,\n      undefined,", "'reset',\n      undefined,"),
    ).toContain('position');
  });

  it('keeps the pending list shrinking', () => {
    const pending = { ...none, pending: new Set(['X']) };
    const unwired = [`const cli = { parseCommand }; exec('reset', config);`];
    expect(check('X', unwired, [], pending)).toEqual({ status: 'pending', compared: 0, errors: [] });
    expect(check('X', [wired], [], pending).errors.join()).toContain('already wired');
    expect(check('X', ['const cli = { parseCommand };'], [], pending).errors.join()).toContain('sends no settings');
  });

  it('reads the position from a resetArgs callback', () => {
    const page = (args) => `
      const resetArgs = useCallback((): Parameters<typeof xApi.exec> => [${args}], [level]);
      const cli = { parseCommand, resetArgs };
      const reset = () => exec(...resetArgs());`;
    const parser = [`return { args: ['reset'] };`];
    expect(check('X', [page("'reset', undefined, { level }")], parser).errors).toEqual([]);
    expect(check('X', [page("'reset', [], { level }")], parser).errors).toEqual([]);
    expect(check('X', [page("'reset', { level }")], parser).errors).toEqual([
      'the API client puts the settings at position 2, resetArgs at position 1',
    ]);
  });

  it('compares every selected API and ignores a command-name list', () => {
    const page = `const resetArgs = useCallback(() => ['reset', undefined, config], []);
      const cli = { parseCommand, resetArgs }; exec(...resetArgs());`;
    const parser = `const VALID_COMMANDS = ['reset', 'fold'] as const; return { args: [command, amount] };`;
    expect(check('X', [page], [parser], none, [API, API]).errors).toEqual([]);
    expect(
      check('X', [page], [parser], none, [API, 'const x = { exec: (command, config) => 1 };']).errors.join(),
    ).toContain('position 1');
  });

  it('reads delegated betting parsers and rejects an unreadable dynamic reset argument', () => {
    const loaded = loadPage(ROOT, 'Omaha');
    expect(loaded.parsers.some((text) => text.includes('function parseHoldemCommand'))).toBe(true);
    expect(loaded.parsers.some((text) => text.includes('function parseBettingCommand'))).toBe(true);
    const page = `const resetArgs = useCallback(() => ['reset', undefined, config], []);
      const cli = { parseCommand, resetArgs }; exec(...resetArgs());`;
    expect(check('X', [page], [`return { args: [command, amount, settings] };`]).errors.join()).toContain(
      'cannot tell',
    );
    expect(check('X', [page], [`return { args: [command, { cpuMetaAI: true }] };`]).errors.join()).toContain(
      'cannot tell',
    );
    expect(check('X', [page], [`return { args: [condition ? 'bet' : 'raise', amount, settings] };`]).errors).toEqual(
      [],
    );
  });

  it('needs onResetArgs only when a CLI command sends settings', () => {
    const source = wired.replace('resetArgs, onResetArgs };', 'resetArgs };');
    expect(check('X', [source], [`return { args: ['reset'] };`]).errors).toEqual([]);
    expect(check('X', [source], [`return { args: ['reset', undefined, { cpuDifficulty: n }] };`]).errors).toEqual([
      'a CLI command sends settings with reset but there is no onResetArgs',
    ]);
  });

  it('fails when it cannot tell where the settings go', () => {
    expect(check('X', [wired.replace('leading: LEADING', 'leading: makeLeading()')]).errors.join()).toContain(
      'cannot tell',
    );
  });

  it('reads the settings parameter from each form of API client', () => {
    expect(declaredShape(API)).toEqual({ index: 2, wrap: false });
    expect(declaredShape('const a = { exec: (c: string, o?: { bid?: number; config?: C }) => 1 };')).toEqual({
      index: 1,
      wrap: true,
    });
    expect(
      declaredShape(
        'const a = { exec: (c: string, params?: P) => post({ c, ...(params ? { config: params } : {}) }) };',
      ),
    ).toEqual({ index: 1, wrap: false });
    expect(declaredShape('interface O { config?: C } const a = { exec: (c: string, o?: O) => 1 };')).toEqual({
      index: 1,
      wrap: true,
    });
    expect(declaredShape('const a = { exec: (c: string) => 1 };')).toBeNull();
  });

  it('reads an API client made by a shared factory', () => {
    expect(declaredShape(loadPage(ROOT, 'Spades').api)).toEqual({ index: 3, wrap: false });
  });

  it('fails a wired page whose API client cannot be read', () => {
    expect(check('X', [wired], [], none, '').errors.join()).toContain('cannot tell where the API client');
  });
});
