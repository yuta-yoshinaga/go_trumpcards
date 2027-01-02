#!/usr/bin/env bun
// Picks the unit tests and E2E tests a pull request can affect (ADR-0050).
//
// PRs run what this prints; every push to develop runs everything, so a test
// this misses is caught right after the merge, not never. The rule that keeps
// it honest: a change it does not understand selects the full suite.
//
// Usage: bun scripts/select-tests.mjs <base-ref>
// Writes `key=value` lines for $GITHUB_OUTPUT to stdout and the reasons to stderr.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const REPO = join(import.meta.dirname, '../..');
const SRC = 'frontend/src/';
const UNIT_LIST = 'frontend/selected-tests.txt';

/** Above this share of the suite, selecting saves nothing worth the risk. */
const FULL_SHARE = 0.5;
/** A file naming this many games is a registry, not a user of any one of them. */
const HUB_GAMES = 20;

/** Files no frontend test can depend on through anything but the always-run tests. */
const IRRELEVANT = [
  /\.md$/,
  /^(docs|internal|cmd|api|workers|\.claude|\.agents|\.codex)\//,
  /^(go\.(mod|sum)|Makefile|Dockerfile|LICENSE|codecov\.yml|\.golangci\.yml|\.gitignore|\.dockerignore)$/,
  /^scripts\//,
  // Read by the checks under frontend/scripts, whose tests always run.
  /^frontend\/scripts\/[^/]+\.(txt|json)$/,
  /^renovate\.json$/,
  /^\.github\/(?!workflows\/ci\.yml$)/,
];

const isUnitTest = (file) => /^frontend\/(src|scripts)\/.*\.test\.(ts|tsx|mjs)$/.test(file);
const isSpec = (file) => /^frontend\/e2e\/[^/]+\.spec\.ts$/.test(file);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const gameOf = (path) => (path === '/' ? 'blackjack' : path.slice(1));

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bvi\.\w+\(\s*(?:import\(\s*)?|\bnew URL\(\s*)['"]([^'"\n]+)['"]/g;
/** Erased at build time, so it cannot change what a test does; `tsc` checks it. */
const TYPE_IMPORT = /\b(?:import|export)\s+type\b[^'"]*?\bfrom\s*['"][^'"\n]+['"]/g;
const SUFFIXES = ['', '.ts', '.tsx', '.mjs', '.js', '.json', '/index.ts', '/index.tsx'];

/**
 * Maps every file to the files that import it.
 *
 * @param {Map<string, string>} sources - Repo-relative path to contents.
 * @returns {Map<string, Set<string>>} Importers by imported file.
 */
export function buildImporters(sources) {
  const importers = new Map();
  for (const [file, text] of sources) {
    for (const [, specifier] of text.replace(TYPE_IMPORT, '').matchAll(IMPORT)) {
      if (!specifier.startsWith('.')) continue;
      const base = posix.join(posix.dirname(file), specifier.replace(/\?.*$/, ''));
      const target = SUFFIXES.map((suffix) => base + suffix).find((path) => sources.has(path));
      if (!target) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }
  return importers;
}

/**
 * Everything that reaches `seeds` through imports, the seeds included.
 *
 * @param {Iterable<string>} seeds - Starting files.
 * @param {Map<string, Set<string>>} importers - See {@link buildImporters}.
 * @returns {Set<string>} Affected files.
 */
export function affectedBy(seeds, importers) {
  const seen = new Set(seeds);
  for (const file of seen) for (const importer of importers.get(file) ?? []) seen.add(importer);
  return seen;
}

/**
 * Reads `{ path: '/x', ..., page: 'X' }` entries out of gameRoutes.ts.
 *
 * @param {string} source - Contents of gameRoutes.ts.
 * @returns {{path: string, page: string}[]} Every game route.
 */
export function parseRoutes(source) {
  return [...source.matchAll(/\bpath:\s*'(\/[^']*)'[\s\S]*?\bpage:\s*'([^']+)'/g)].map(([, path, page]) => ({
    path,
    page,
  }));
}

/** Top-level names whose value differs between two locale files. */
function changedKeys(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
}

/**
 * Decides what a set of changed files needs.
 *
 * @param {object} input - The change and the tree it applies to.
 * @param {string[]} input.changed - Repo-relative paths, deletions included.
 * @param {Map<string, string>} input.sources - Tracked code under frontend/.
 * @param {(path: string) => Record<string, unknown>} input.readBase - A JSON file before the change.
 * @param {(path: string) => Record<string, unknown>} input.readHead - The same file after it.
 * @returns {{unit: 'full' | string[], e2e: 'full' | 'none' | {specs: string[], routes: string[]}, go: boolean, reasons: string[]}}
 */
export function selectTests({ changed, sources, readBase, readHead }) {
  const reasons = [];
  const go = changed.some(
    (file) =>
      /\.go$/.test(file) ||
      /^api\/.*\.(go|yaml)$/.test(file) ||
      /^(go\.(mod|sum)|\.golangci\.yml|\.github\/workflows\/ci\.yml)$/.test(file) ||
      /^internal\//.test(file),
  );
  // The server binary is one package graph with every game in it, so a change
  // to it can reach any page.
  const serverChanged = changed.some(
    (file) =>
      (/^(internal|cmd)\//.test(file) && !/_test\.go$/.test(file) && !/\.md$/.test(file)) ||
      /^api\/.*\.(go|yaml)$/.test(file) ||
      /^go\.(mod|sum)$/.test(file),
  );

  const importers = buildImporters(sources);
  const allUnit = [...sources.keys()].filter(isUnitTest);
  const routes = parseRoutes(sources.get(`${SRC}constants/gameRoutes.ts`) ?? '');
  const games = new Set(routes.map(({ path }) => gameOf(path)));
  const namespaces = new Map();
  for (const [file, text] of sources) {
    // The API layer names every game it serves but never shows a translation.
    if (/^frontend\/src\/(api|types)\//.test(file)) continue;
    const names = new Set(
      [...text.matchAll(/['"`/]([a-z0-9]+)['"`:/.]/g)].map((match) => match[1]).filter((name) => games.has(name)),
    );
    if (names.size > 0 && names.size < HUB_GAMES) namespaces.set(file, names);
  }
  const usersOf = (namespace) => [...namespaces].filter(([, names]) => names.has(namespace)).map(([file]) => file);

  const seeds = new Set();
  let full = null;
  for (const file of changed.filter((path) => path.startsWith('docs/manual/'))) {
    const game = posix.basename(file, '.md');
    const route = routes.find(({ path }) => gameOf(path) === game);
    if (route) {
      seeds.add(`${SRC}pages/${route.page}Page.tsx`);
      seeds.add('frontend/e2e/manual.spec.ts');
    } else {
      for (const seed of [
        `${SRC}constants/manualTexts.ts`,
        `${SRC}constants/cuiManualTexts.ts`,
        'frontend/e2e/manual.spec.ts',
      ])
        seeds.add(seed);
      full ??= `${file} is not a game manual`;
    }
  }
  for (const file of changed) {
    const locale = /^frontend\/src\/i18n\/locales\/\w+\/(\w+)\.json$/.exec(file);
    if (locale) {
      seeds.add(file);
      for (const user of importers.get(file) ?? []) seeds.add(user);
      if (locale[1] !== 'common') {
        const users = usersOf(locale[1]);
        if (users.length === 0 && (importers.get(file)?.size ?? 0) === 0)
          full ??= `no file uses the locale namespace ${locale[1]}`;
        for (const user of users) seeds.add(user);
      } else {
        for (const key of changedKeys(readBase(file), readHead(file))) {
          const segments = key.split('.');
          const game = segments.find((segment) => games.has(segment));
          const users = game
            ? usersOf(game)
            : [...sources].filter(([path, text]) => path.startsWith(SRC) && text.includes(key)).map(([path]) => path);
          if (users.length === 0 && (importers.get(file)?.size ?? 0) === 0)
            full ??= `cannot tell who uses the common.json key ${key}`;
          for (const user of users) seeds.add(user);
        }
      }
    } else if (/^frontend\/(src|e2e|scripts)\//.test(file) && /\.(ts|tsx|mjs)$/.test(file)) {
      // The setup file runs before every test without being imported by any.
      if (file.startsWith(`${SRC}test/`) || file === 'frontend/scripts/select-tests.mjs')
        full ??= `${file} affects every test`;
      seeds.add(file);
    } else if (!IRRELEVANT.some((pattern) => pattern.test(file))) {
      full ??= `${file} is not something this script can trace`;
    }
  }
  if (changed.includes(`${SRC}constants/gameRoutes.ts`))
    full ??= `${SRC}constants/gameRoutes.ts is read by E2E sweep helpers`;

  const affected = affectedBy(seeds, importers);
  // These read files by path or glob, which no import graph shows.
  const untraceable = allUnit.filter(
    (file) =>
      file.startsWith('frontend/scripts/') || /import\.meta\.glob|readFileSync|readdirSync/.test(sources.get(file)),
  );
  let unit = [
    ...new Set([
      ...allUnit.filter((file) => affected.has(file)),
      ...untraceable,
      ...(sources.has(`${SRC}utils/playerUtils.test.ts`) ? [`${SRC}utils/playerUtils.test.ts`] : []),
    ]),
  ].sort();
  if (full) {
    reasons.push(`full run: ${full}`);
    unit = 'full';
  } else if (unit.length > allUnit.length * FULL_SHARE) {
    reasons.push(`unit: full, ${unit.length} of ${allUnit.length} test files are affected`);
    unit = 'full';
  } else reasons.push(`unit: ${unit.length} of ${allUnit.length} test files`);

  let e2e;
  if (full || serverChanged) {
    e2e = 'full';
    if (!full) reasons.push('e2e: full, the server changed');
  } else {
    const hit = routes.filter(({ page }) => affected.has(`${SRC}pages/${page}Page.tsx`)).map(({ path }) => path);
    const specs = new Set([...affected].filter(isSpec));
    const app = [...affected].some((file) => file.startsWith(SRC) && !isUnitTest(file));
    const reachesEntry = affected.has(`${SRC}App.tsx`) || affected.has(`${SRC}main.tsx`);
    for (const [file, text] of sources) {
      if (!isSpec(file)) continue;
      const own = posix.basename(file, '.spec.ts');
      const named = hit.filter((path) =>
        path === '/' ? /(['"`])\/\1/.test(text) : new RegExp(`['"\`]${escapeRegExp(path)}(?![\\w-])`).test(text),
      );
      // A sweep lists many games; its tests are picked by route instead.
      const listed = routes.filter(({ path }) => text.includes(`'${path}'`)).length;
      if (named.length > 0 && (listed < HUB_GAMES || hit.some((path) => gameOf(path) === own))) specs.add(file);
    }
    if (app && reachesEntry) {
      e2e = 'full';
      reasons.push('e2e: full, changed app frame reaches the entry point');
    } else if (hit.length > routes.length * FULL_SHARE) {
      e2e = 'full';
      reasons.push(`e2e: full, ${hit.length} of ${routes.length} games are affected`);
    } else if (hit.length === 0 && specs.size === 0) {
      e2e = 'none';
      reasons.push('e2e: none');
    } else {
      e2e = { specs: [...specs].sort(), routes: hit };
      reasons.push(`e2e: ${specs.size} spec files and the sweeps of ${hit.length} games`);
    }
  }
  return {
    unit,
    e2e,
    go,
    reasons,
    e2eShards: e2e === 'full' ? 3 : e2e === 'none' ? 0 : e2e.routes.length <= 20 ? 1 : 3,
  };
}

/**
 * The Playwright --grep for a selection. Playwright matches it against
 * "project file describe title", so a spec is matched by its file name and a
 * sweep test by the route its title starts with.
 *
 * @param {{specs: string[], routes: string[]}} selection - From {@link selectTests}.
 * @returns {string} A regular expression source.
 */
export function playwrightGrep({ specs, routes }) {
  const parts = [];
  if (specs.length > 0)
    parts.push(`(?:^|[ /])(?:${specs.map((file) => escapeRegExp(posix.basename(file))).join('|')}) `);
  if (routes.length > 0) parts.push(` (?:${routes.map(escapeRegExp).join('|')})(?= )`);
  return parts.join('|');
}

export function main() {
  const base = process.argv[2];
  if (!base) throw new Error('usage: bun scripts/select-tests.mjs <base-ref>');
  const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 });
  const changed = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD').split('\0').filter(Boolean);
  const tracked = git('ls-files', '-z', 'frontend/src', 'frontend/e2e', 'frontend/scripts').split('\0');
  const sources = new Map(
    tracked
      .filter((file) => /\.(ts|tsx|mjs|json)$/.test(file) && existsSync(`${REPO}/${file}`))
      .map((file) => [file, /\.json$/.test(file) ? '' : readFileSync(`${REPO}/${file}`, 'utf8')]),
  );
  const readBase = (file) => {
    try {
      return JSON.parse(git('show', `${base}:${file}`));
    } catch {
      return {};
    }
  };
  const readHead = (file) => (existsSync(`${REPO}/${file}`) ? JSON.parse(readFileSync(`${REPO}/${file}`, 'utf8')) : {});

  const { unit, e2e, go, reasons, e2eShards } = selectTests({ changed, sources, readBase, readHead });
  const covered = changed.filter(
    (file) => file.startsWith(SRC) && /\.tsx?$/.test(file) && !isUnitTest(file) && sources.has(file),
  );
  if (unit !== 'full') {
    // Coverage of a partial run is only meaningful for the changed files. The
    // fallback keeps the report non-empty: codecov waits for every shard.
    const include = [...new Set([...covered, `${SRC}utils/playerUtils.ts`])];
    writeFileSync(
      `${REPO}/${UNIT_LIST}`,
      [...unit, ...include.map((file) => `--coverage.include=${file}`)]
        .map((line) => line.replace('frontend/', ''))
        .join('\n'),
    );
  }
  process.stderr.write(`${changed.length} changed files\n${reasons.join('\n')}\n`);
  process.stdout.write(
    `${[
      `unit=${unit === 'full' ? 'full' : 'some'}`,
      `e2e=${typeof e2e === 'string' ? e2e : 'some'}`,
      `e2e-grep=${typeof e2e === 'string' ? '' : playwrightGrep(e2e)}`,
      `e2e-shards=${e2eShards}`,
      `go=${go}`,
    ].join('\n')}\n`,
  );
  const summary = `## Selected tests\n\n- Unit test files: ${unit === 'full' ? 'full suite' : unit.length}\n- E2E routes: ${e2e === 'full' ? 'all (full)' : e2e === 'none' ? 'none' : e2e.routes.join(', ') || 'none'}\n- E2E shards: ${e2eShards}\n- Reasons: ${reasons.join('; ') || 'none'}\n`;
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, summary, { flag: 'a' });
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`select-tests: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
