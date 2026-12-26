import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const GUARD = join(process.cwd(), 'scripts/check-cli-settings-panel.mjs');
if (!existsSync(GUARD)) throw new Error(`guard not found at ${GUARD}`);
const dirs = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function run(page) {
  const root = mkdtempSync(join(tmpdir(), 'cli-settings-guard-'));
  dirs.push(root);
  mkdirSync(join(root, 'src/pages'), { recursive: true });
  writeFileSync(join(root, 'src/pages/XPage.tsx'), page);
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

  it('passes when settings are always rendered and banner is GUI only', () => {
    expect(
      run(
        `function X() { const cliEnabled = useCli(); return <><SettingsPanel />{!cliEnabled && <LandscapeBanner />}{cliEnabled ? <CliTerminal /> : <main />}</>; }`,
      ).status,
    ).toBe(0);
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
});
