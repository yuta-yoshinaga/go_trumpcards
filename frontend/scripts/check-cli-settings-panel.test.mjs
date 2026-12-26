import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const GUARD = join(process.cwd(), 'scripts/check-cli-settings-panel.mjs');
if (!existsSync(GUARD)) throw new Error(`guard not found at ${GUARD}`);
const dirs = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function run(page, file = 'XPage.tsx') {
  const root = mkdtempSync(join(tmpdir(), 'cli-settings-guard-'));
  dirs.push(root);
  mkdirSync(join(root, 'src/pages'), { recursive: true });
  writeFileSync(join(root, 'src/pages', file), page);
  return spawnSync('bun', [GUARD], { encoding: 'utf8', env: { ...process.env, CLI_SETTINGS_GUARD_ROOT: root } });
}

const base = (body) =>
  `function X() { const cliEnabled = useCli(); return <>{cliEnabled ? <CliTerminal /> : <main>${body}</main>}</>; }`;

describe('check-cli-settings-panel', () => {
  it('fails when a settings panel only appears in GUI mode', () => {
    const r = run(base('<SettingsPanel />'));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('XPage.tsx');
  });

  it('fails when a settings panel variable is only inserted into GUI content', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); const settingsPanel = <SettingsPanel />; return cliEnabled ? <CliTerminal /> : <main>{settingsPanel}</main>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('SettingsPanel');
  });

  it('fails when a landscape banner is not hidden in CLI mode', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); return <><LandscapeBanner />{cliEnabled ? <CliTerminal /> : <main />}</>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('LandscapeBanner');
  });

  it('fails when a landscape banner is in the CLI branch of a ternary', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); return cliEnabled ? <><CliTerminal /><LandscapeBanner /></> : <main><SettingsPanel /></main>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('LandscapeBanner');
  });

  it('requires an AST negation of cliEnabled in a banner guard', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); return <>{cliEnabled && <LandscapeBanner />}{cliEnabled ? <CliTerminal /> : <main><SettingsPanel /></main>}</>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('LandscapeBanner');
  });

  it('accepts a negated CLI condition combined with other conditions', () => {
    expect(
      run(
        `function X() { const cliEnabled = useCli(); const x = true; return <><SettingsPanel />{!cliEnabled && x && <LandscapeBanner />}{cliEnabled ? <CliTerminal /> : <main />}</>; }`,
      ).status,
    ).toBe(0);
  });

  it('fails when an if-return CLI page has no settings panel in its CLI branch', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); if (cliEnabled) return <CliTerminal />; return <main><SettingsPanel /></main>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('SettingsPanel');
  });

  it('fails closed when a settings panel is outside every recognized placement', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); return <>{cliEnabled ? <CliTerminal /> : <main />}{mode && <SettingsPanel />}</>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('SettingsPanel');
  });

  it('detects deleting the real FourteenOut CLI settings placement', () => {
    const source = readFileSync(join(process.cwd(), 'src/pages/FourteenOutPage.tsx'), 'utf8');
    const placement = '\n          {settingsPanel}';
    const start = source.indexOf(placement, source.indexOf('<CliTerminal'));
    const changed = source.slice(0, start) + source.slice(start + placement.length);
    expect(changed).not.toBe(source);
    const r = run(changed, 'FourteenOutPage.tsx');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('FourteenOutPage.tsx');
  });

  it('detects deleting the real GUI-only banner condition', () => {
    const source = readFileSync(join(process.cwd(), 'src/components/game/createGamePage.tsx'), 'utf8');
    const changed = source.replace(
      '!cliMode.cliEnabled && def.landscapeBanner && <LandscapeBanner',
      'def.landscapeBanner && <LandscapeBanner',
    );
    expect(changed).not.toBe(source);
    const banner = changed.match(/\{def\.landscapeBanner && <LandscapeBanner[^\n]*/)?.[0];
    expect(banner).toBeDefined();
    const r = run(
      `function X() { const cliEnabled = useCli(); return cliEnabled ? <><CliTerminal />${banner}</> : <main><SettingsPanel /></main>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('LandscapeBanner');
  });

  it('passes when settings are always rendered and banner is GUI only', () => {
    expect(
      run(
        `function X() { const cliEnabled = useCli(); return <><SettingsPanel />{!cliEnabled && <LandscapeBanner />}{cliEnabled ? <CliTerminal /> : <main />}</>; }`,
      ).status,
    ).toBe(0);
  });

  it('fails when a page has no settings panel at all', () => {
    const page = `function X() { const cliEnabled = useCli(); return cliEnabled ? <CliTerminal /> : <main />; }`;
    expect(run(page).stderr).toContain('no SettingsPanel and not in NO_SETTINGS');
    expect(run(page, 'BassetPage.tsx').status).toBe(0);
  });

  it('fails when a page listed as having no settings gains a panel', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); return cliEnabled ? <><CliTerminal /><SettingsPanel /></> : <main />; }`,
      'BassetPage.tsx',
    );
    expect(r.stderr).toContain('remove it from NO_SETTINGS');
  });

  it('fails when only one of two panels renders in CLI mode', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); return cliEnabled ? <><CliTerminal /><SettingsPanel /></> : <main><SettingsPanel /></main>; }`,
    );
    expect(r.stderr).toContain('does not render in CLI mode');
  });

  it('treats a details block titled as settings as a panel', () => {
    const own = `<details><summary>{tc('settings.title')}</summary></details>`;
    expect(run(base(own)).stderr).toContain('does not render in CLI mode');
    const shared = `function X() { const cliEnabled = useCli(); const own = ${own}; return cliEnabled ? <><CliTerminal />{own}</> : <main>{own}</main>; }`;
    expect(run(shared).status).toBe(0);
  });

  it('accepts a banner after an early return in CLI mode only behind a negated condition', () => {
    const page = (banner) =>
      `function X() { const cliEnabled = useCli(); const p = <SettingsPanel />; if (cliEnabled) return <><CliTerminal />{p}</>; return <main>{p}${banner}</main>; }`;
    expect(run(page('{!cliEnabled && <LandscapeBanner />}')).status).toBe(0);
    expect(run(page('<LandscapeBanner />')).stderr).toContain('LandscapeBanner');
  });

  it('fails closed for a CLI conditional it cannot classify', () => {
    expect(run(`function X() { return <>{mode ? <CliTerminal /> : <main><SettingsPanel /></main>}</>; }`).status).toBe(
      1,
    );
  });

  it('checks a plausible number of real page files', () => {
    const r = spawnSync('bun', [GUARD], {
      encoding: 'utf8',
    });
    expect(r.status).toBe(0);
  });
  it('rejects an empty SettingsPanel', () => {
    const r = run(
      `function X() { const cliEnabled = useCli(); return <><SettingsPanel groups={[]} />{cliEnabled ? <CliTerminal /> : <main />}</>; }`,
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('empty');
  });
});
