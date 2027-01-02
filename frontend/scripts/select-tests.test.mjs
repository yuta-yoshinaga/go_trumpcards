import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { affectedBy, buildImporters, parseRoutes, playwrightGrep, selectTests } from './select-tests.mjs';

const S = 'frontend/src/';
const games = ['horse', 'bridge', 'euchre', 'spades'];
const pageOf = (game) => game[0].toUpperCase() + game.slice(1);

/** A four-game app with the same shape as the real one. */
function tree(extra = {}) {
  const files = {
    [`${S}constants/gameRoutes.ts`]: games
      .map((g) => `{ path: '/${g}', labelKey: 'nav.${g}', page: '${pageOf(g)}' },`)
      .join('\n'),
    [`${S}components/Card.tsx`]: 'export const Card = 1;',
    [`${S}hooks/useDeal.ts`]: 'export const useDeal = 1;',
    [`${S}types/deal.ts`]: 'export interface Deal {}',
    [`${S}api/games/horse.ts`]: "export const horseApi = '/horse/exec';",
    [`${S}test/setup.ts`]: "import '../i18n';",
    [`${S}guard.test.ts`]: "import.meta.glob('./**/*.ts');",
    'frontend/scripts/check-x.test.mjs': '',
    'frontend/e2e/helpers.ts': '',
    'frontend/e2e/routing.spec.ts': "import { go } from './helpers';",
    'frontend/e2e/castle.spec.ts': "import { go } from './helpers';\nconst PATH = '/horse';",
    'frontend/e2e/route-sweep.spec.ts': '',
    [`${S}constants/manualTexts.ts`]: 'export const manual = 1;',
    [`${S}constants/cuiManualTexts.ts`]: 'export const cuiManual = 1;',
    [`${S}i18n/locales/ja/common.json`]: '',
    [`${S}constants/manualTexts.test.ts`]: "import './manualTexts'; import './cuiManualTexts';",
    [`${S}utils/playerUtils.test.ts`]: '',
    [`${S}components/NavBar.tsx`]: '',
    [`${S}App.tsx`]: "import './components/NavBar';",
    [`${S}main.tsx`]: "import './App';",
    [`${S}components/ManualModal.test.tsx`]: "import '../constants/manualTexts'; import '../constants/cuiManualTexts';",
    'frontend/e2e/manual.spec.ts': "test('manual', async () => {});",
  };
  for (const g of games) {
    const P = pageOf(g);
    files[`${S}pages/${P}Page.tsx`] =
      `import { Card } from '../components/Card';\nimport type { Deal } from '../types/deal';\nuseGamePageSetup('${g}');`;
    files[`${S}pages/${P}Page.test.tsx`] = `import { ${P}Page } from './${P}Page';`;
    files[`frontend/e2e/${g}.spec.ts`] = `await navigateTo(page, '/${g}');`;
  }
  files[`${S}pages/HorsePage.tsx`] += "\nimport { useDeal } from '../hooks/useDeal';";
  return new Map(Object.entries({ ...files, ...extra }));
}

const select = (changed, { extra, base = {}, head = {} } = {}) =>
  selectTests({ changed, sources: tree(extra), readBase: () => base, readHead: () => head });
const always = ['frontend/scripts/check-x.test.mjs', `${S}guard.test.ts`, `${S}utils/playerUtils.test.ts`];
const horse = {
  specs: ['frontend/e2e/castle.spec.ts', 'frontend/e2e/horse.spec.ts'],
  routes: ['/horse'],
};

describe('selectTests', () => {
  it('follows imports from a changed file to the tests and the games that use it', () => {
    const result = select([`${S}hooks/useDeal.ts`]);
    expect(result.unit).toEqual([...always, `${S}pages/HorsePage.test.tsx`].sort());
    expect(result.e2e).toEqual(horse);
    expect(result.go).toBe(false);
  });

  it('runs everything when most of the app uses the changed file', () => {
    const result = select([`${S}components/Card.tsx`]);
    expect(result.unit).toBe('full');
    expect(result.e2e).toBe('full');
  });

  it('uses full E2E for the app frame and route registry, but none for an isolated source file', () => {
    expect(select([`${S}App.tsx`]).e2e).toBe('full');
    expect(select([`${S}constants/gameRoutes.ts`]).e2e).toBe('full');
    expect(select([`${S}types/deal.ts`]).e2e).toBe('none');
  });

  it('uses full E2E when a frame component and a page change together', () => {
    expect(select([`${S}components/NavBar.tsx`, `${S}pages/HorsePage.tsx`]).e2e).toBe('full');
  });

  it('uses full selection for manual documentation without a game name', () => {
    const result = select(['docs/manual/casino/overview.md']);
    expect(result.e2e).toBe('full');
    expect(result.unit).toBe('full');
  });

  it('selects only the game page route and manual spec for a named game manual', () => {
    const result = select(['docs/manual/casino/horse.md']);
    expect(result.e2e.routes).toEqual(['/horse']);
    expect(result.e2e.specs).toContain('frontend/e2e/manual.spec.ts');
  });

  it('runs full when a manual file name is not a game name', () => {
    expect(select(['docs/manual/casino/overview.md']).e2e).toBe('full');
  });

  it('counts every selected test, including the always-run player utility test', () => {
    const result = select([`${S}types/deal.ts`]);
    expect(result.unit).toEqual(always);
    expect(result.reasons[0]).toBe(`unit: ${result.unit.length} of 9 test files`);
  });

  it('treats embedded OpenAPI files as server changes', () => {
    expect(select(['api/openapi.yaml'])).toMatchObject({ e2e: 'full', go: true });
    expect(select(['api/handler.go'])).toMatchObject({ e2e: 'full', go: true });
  });

  it('uses importers of locale JSON as seeds and sets E2E shard counts', () => {
    const locale = `${S}i18n/locales/ja/horse.json`;
    const result = select([locale], {
      extra: { [`${S}i18n/direct.ts`]: "import horse from './locales/ja/horse.json';" },
    });
    expect(result.unit).toContain(`${S}pages/HorsePage.test.tsx`);
    expect(result.e2eShards).toBe(1);
    expect(select(['internal/domain/Horse.go']).e2eShards).toBe(3);
    expect(select(['README.md']).e2eShards).toBe(0);
  });

  it('follows a game locale to the page that shows it, and not through the API layer', () => {
    const result = select([`${S}i18n/locales/ja/horse.json`]);
    expect(result.unit).toEqual([...always, `${S}pages/HorsePage.test.tsx`].sort());
    expect(result.e2e).toEqual(horse);
  });

  it('reads a common.json change by its changed keys', () => {
    const file = `${S}i18n/locales/ja/common.json`;
    const change = (key) => ({ base: { kept: 'a', [key]: 'old' }, head: { kept: 'a', [key]: 'new' } });
    expect(select([file], change('horse.log.bet')).e2e).toEqual(horse);
    expect(
      select([file], { ...change('win.banner'), extra: { [`${S}hooks/useDeal.ts`]: "t('win.banner')" } }).e2e,
    ).toEqual(horse);
    expect(select([file], change('nobody.knows')).unit).toBe('full');
    const direct = select([file], {
      ...change('nobody.knows'),
      extra: { [`${S}constants/commonConsumer.ts`]: "import common from '../i18n/locales/ja/common.json';" },
    });
    expect(direct.unit).not.toBe('full');
  });

  // The safe direction: whatever cannot be traced must not be skipped.
  it.each([
    'frontend/package.json',
    'frontend/bun.lock',
    'frontend/vite.config.ts',
    'frontend/src/index.css',
    `${S}test/setup.ts`,
    `${S}i18n/locales/ja/unused.json`,
    'frontend/scripts/select-tests.mjs',
    '.github/workflows/ci.yml',
    'some-new-thing.toml',
  ])('runs everything for %s', (file) => {
    const result = select([file]);
    expect(result.unit).toBe('full');
    expect(result.e2e).toBe('full');
  });

  it('one untraceable file is enough, wherever it is in the list', () => {
    expect(select([`${S}hooks/useDeal.ts`, 'frontend/package.json', 'README.md']).unit).toBe('full');
  });

  it('runs every E2E test for a server change, but only the always-run unit tests', () => {
    for (const file of ['internal/domain/Horse.go', 'cmd/server/main.go', 'go.mod']) {
      const result = select([file]);
      expect(result.e2e).toBe('full');
      expect(result.unit).toEqual(always);
      expect(result.go).toBe(true);
    }
  });

  it('skips E2E for a Go test and for documents', () => {
    expect(select(['internal/domain/Horse_test.go'])).toMatchObject({ e2e: 'none', go: true, unit: always });
    expect(select(['docs/adr/0050.md', 'README.md'])).toMatchObject({ e2e: 'none', go: false, unit: always });
  });

  it('marks Go as changed for the linter settings and the workflow', () => {
    for (const file of ['.golangci.yml', '.github/workflows/ci.yml', 'internal/i18n/locales/ja.json']) {
      expect(select([file]).go).toBe(true);
    }
  });

  it('runs a changed spec, and every spec that uses a changed helper', () => {
    expect(select(['frontend/e2e/bridge.spec.ts']).e2e).toEqual({ specs: ['frontend/e2e/bridge.spec.ts'], routes: [] });
    expect(select(['frontend/e2e/helpers.ts']).e2e).toEqual({
      specs: ['frontend/e2e/castle.spec.ts', 'frontend/e2e/routing.spec.ts'],
      routes: [],
    });
  });

  it('ignores type-only imports, which are gone at run time', () => {
    expect(select([`${S}types/deal.ts`]).unit).toEqual(always);
  });

  it('selects the blackjack route and spec when its page dependency changes', () => {
    const routes = tree().get(`${S}constants/gameRoutes.ts`);
    const sources = tree({
      [`${S}constants/gameRoutes.ts`]: `${routes}\n{ path: '/', labelKey: 'nav.blackjack', page: 'BlackJack' },`,
      [`${S}pages/BlackJackPage.tsx`]: "import './blackjackDependency';",
      [`${S}pages/blackjackDependency.ts`]: 'export const value = 1;',
      'frontend/e2e/blackjack.spec.ts': "await navigateTo(page, '/');",
    });
    const result = selectTests({
      changed: [`${S}pages/blackjackDependency.ts`],
      sources,
      readBase: () => ({}),
      readHead: () => ({}),
    });
    expect(result.e2e).toEqual({ specs: ['frontend/e2e/blackjack.spec.ts'], routes: ['/'] });
  });
});

describe('buildImporters', () => {
  it.each([
    ["import { a } from './a';", true],
    ["import './a';", true],
    ["export * from './a';", true],
    ["const m = await import('./a');", true],
    ["vi.mock('./a', () => ({}));", true],
    ["import text from './a.ts?raw';", true],
    ["import { type T, a } from './a';", true],
    ["import type { T } from './a';", false],
    ["import type { T } from './a';\nimport { a } from './a';", true],
    ["import { a } from 'a';", false],
  ])('%s', (text, linked) => {
    const importers = buildImporters(
      new Map([
        ['x/b.ts', text],
        ['x/a.ts', ''],
      ]),
    );
    expect(importers.get('x/a.ts')?.has('x/b.ts') ?? false).toBe(linked);
  });

  it('terminates on import cycles', () => {
    const importers = buildImporters(
      new Map([
        ['x/a.ts', "import './b'"],
        ['x/b.ts', "import './a'"],
      ]),
    );
    expect([...affectedBy(['x/a.ts'], importers)].sort()).toEqual(['x/a.ts', 'x/b.ts']);
  });
});

describe('playwrightGrep', () => {
  const grep = new RegExp(playwrightGrep({ specs: ['frontend/e2e/horse.spec.ts'], routes: ['/horse'] }));

  it.each([
    ['chromium horse.spec.ts Horse plays a hand', true],
    ['chromium route-sweep.spec.ts phone 375x667 /horse passes the route sweep checks', true],
    ['chromium route-sweep.spec.ts phone 375x667 /horseshoe passes the route sweep checks', false],
    ['chromium route-sweep.spec.ts phone 375x667 /bridge passes the route sweep checks', false],
    ['chromium seahorse.spec.ts plays a hand', false],
  ])('%s', (title, matches) => {
    expect(grep.test(title)).toBe(matches);
  });

  it('matches the root route without matching a non-root route', () => {
    const grep = new RegExp(playwrightGrep({ specs: [], routes: ['/'] }));
    expect(grep.test('chromium route-sweep.spec.ts phone 375x667 / passes the route sweep checks')).toBe(true);
    expect(grep.test('chromium route-sweep.spec.ts phone 375x667 /horse passes the route sweep checks')).toBe(false);
  });
});

it('exits nonzero when the CLI cannot inspect its base ref', () => {
  expect(() => execFileSync('bun', ['scripts/select-tests.mjs', 'base-ref-that-does-not-exist'])).toThrow();
});

it('reads every game route of the real app', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync('src/constants/gameRoutes.ts', 'utf8');
  const routes = parseRoutes(source);
  expect(routes.length).toBe(source.match(/\bpath:\s*'\//g).length);
  expect(routes.length).toBeGreaterThan(360);
  expect(new Set(routes.map((route) => route.path)).size).toBe(routes.length);
});

it('keeps path scaled E2E test titles route selectable', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const specs = readdirSync('e2e').filter((file) => file.endsWith('.spec.ts'));
  const fixedTitles = {
    // These assertions validate the route registry itself and iterate allGameRoutes.
    'route-sweep.spec.ts': ['route list is complete', 'every strict footer-hand page is a game route'],
  };
  const routeTitle = /^\s*test\(\s*(?:`\$\{path\} |['"`]\/[^'"` ]+ )/;
  for (const file of specs) {
    const source = readFileSync(`e2e/${file}`, 'utf8');
    const routes = new Set([...source.matchAll(/path:\s*['"](\/[^'"]*)['"]/g)].map((match) => match[1]));
    if (routes.size >= 20) {
      const titles = source.split('\n').filter((line) => /\btest\(/.test(line));
      expect(titles.length, file).toBeGreaterThan(0);
      for (const title of titles) expect(title, `${file}: ${title}`).toMatch(routeTitle);
    }
  }
  const sweep = readFileSync('e2e/route-sweep.spec.ts', 'utf8');
  for (const title of fixedTitles['route-sweep.spec.ts']) expect(sweep).toContain(`test('${title}'`);
  expect(sweep.split('passes the route sweep checks`').length - 1).toBe(3);
});
