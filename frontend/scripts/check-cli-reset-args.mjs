#!/usr/bin/env bun
/**
 * Guard: the web CLI `reset` must keep the settings the page's own reset button sends (#12049).
 *
 * A page whose reset sends settings has to hand `resetArgs` to its CLI config, plus
 * `onResetArgs` when a CLI command can change them. Three places have to agree on where the
 * settings sit in the API arguments: the API client, `useResetConfigArgs`, and the command
 * parser. A disagreement raises no error at runtime -- the value lands in another parameter
 * and is ignored -- so it is compared here instead.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { assertFloor } from './lib/floor.mjs';

/** Pages not wired yet. The list may only shrink: a wired page left here fails the check. */
export const PENDING = new Set([]);

/** These servers keep their current config when reset is called without arguments. */
export const SERVER_KEEPS_SETTINGS = new Map([
  ['EgyptianRatscrew', 'Reset preserves the domain config'],
  ['Slapjack', 'Reset preserves the domain config'],
  ...['Spider', 'MrsMop'].map((name) => [
    name,
    { reason: 'Reset preserves the domain config', cliSetsFromState: true },
  ]),
]);

/** Pages whose controls read the current configuration directly from server state. */
export const STATE_BACKED_SETTINGS = new Map([
  ['Klondike', 'Settings controls read server state'],
  ['Whitehead', 'Settings controls read server state'],
]);

const parse = (text) => ts.createSourceFile('x.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function collect(root) {
  const nodes = [];
  const visit = (node) => {
    nodes.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return nodes;
}

function unwrap(node) {
  let n = node;
  while (n && (ts.isAsExpression(n) || ts.isParenthesizedExpression(n) || ts.isSatisfiesExpression(n)))
    n = n.expression;
  return n;
}

const isUndefined = (node) => ts.isIdentifier(node) && node.text === 'undefined';
const isEmptyArray = (node) => ts.isArrayLiteralExpression(node) && node.elements.length === 0;
const isResetLiteral = (node) => node !== undefined && ts.isStringLiteral(node) && node.text === 'reset';
const mayBeReset = (node) => {
  const value = unwrap(node);
  if (ts.isStringLiteral(value)) return value.text === 'reset';
  if (ts.isConditionalExpression(value)) return mayBeReset(value.whenTrue) || mayBeReset(value.whenFalse);
  return true;
};
const property = (object, name) => object.properties.find((p) => p.name?.getText() === name);

/** Where the settings sit in a reset argument list, or null when it carries none. */
function shapeOf(args) {
  const index = args.findIndex((arg, i) => i > 0 && !isUndefined(arg) && !isEmptyArray(arg));
  if (index < 0) return null;
  const value = unwrap(args[index]);
  return { index, wrap: ts.isObjectLiteralExpression(value) && property(value, 'config') !== undefined };
}

const describeShape = (s) => `position ${s.index}${s.wrap ? ' inside { config }' : ''}`;
const sameShape = (a, b) => a.index === b.index && a.wrap === b.wrap;

function hasSettingState(nodes) {
  return nodes.some(
    (n) =>
      ts.isVariableDeclaration(n) &&
      ts.isArrayBindingPattern(n.name) &&
      n.name.elements.some((element) => /Setting$/.test(element.name?.getText() ?? '')) &&
      ts.isCallExpression(n.initializer) &&
      n.initializer.expression.getText() === 'useState',
  );
}

function inEffect(node) {
  for (let p = node.parent; p; p = p.parent)
    if (ts.isCallExpression(p) && p.expression.getText() === 'useEffect') return true;
  return false;
}

/** Reads the argument shape the CLI merges into: from the shared hook, or from the function itself. */
function wiredShape(nodes, resetArgsProperty) {
  const hook = nodes.find((n) => ts.isCallExpression(n) && n.expression.getText() === 'useResetConfigArgs');
  if (hook) {
    const options = unwrap(hook.arguments[0]);
    const leading = property(options, 'leading')?.initializer?.getText();
    const declaration = nodes.find((n) => ts.isVariableDeclaration(n) && n.name.getText() === leading);
    const list = unwrap(declaration?.initializer);
    if (!list || !ts.isArrayLiteralExpression(list)) return null;
    return { index: list.elements.length, wrap: property(options, 'wrap')?.initializer?.getText() === 'true' };
  }
  let inline = unwrap(resetArgsProperty.initializer);
  if (!inline || !ts.isArrowFunction(inline)) {
    const declaration = nodes.find((n) => ts.isVariableDeclaration(n) && n.name.getText() === 'resetArgs');
    const memo = unwrap(declaration?.initializer);
    inline = memo && ts.isCallExpression(memo) ? unwrap(memo.arguments[0]) : undefined;
  }
  let list = inline && ts.isArrowFunction(inline) ? unwrap(inline.body) : undefined;
  if (list && ts.isBlock(list)) {
    const returns = list.statements.filter(ts.isReturnStatement);
    list = returns.length === 1 ? unwrap(returns[0].expression) : undefined;
  }
  return list && ts.isArrayLiteralExpression(list) ? shapeOf([...list.elements]) : null;
}

/** Where the API client's `exec` declares its settings parameter, or null when it cannot be read. */
export function declaredShape(apiText) {
  const nodes = collect(parse(apiText));
  const exec = nodes.find((n) => ts.isPropertyAssignment(n) && n.name.getText() === 'exec');
  const fn = exec && unwrap(exec.initializer);
  if (!fn || !ts.isArrowFunction(fn)) return null;
  const members = (type) => {
    if (!type) return [];
    if (ts.isTypeLiteralNode(type)) return type.members;
    const declaration = nodes.find(
      (n) => (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) && n.name.text === type.getText(),
    );
    if (!declaration) return [];
    return ts.isInterfaceDeclaration(declaration) ? declaration.members : members(declaration.type);
  };
  // `{ command, config: params }` in the body names the settings parameter whatever it is called.
  const sentAsConfig = new Set(
    collect(fn.body)
      .filter((n) => ts.isPropertyAssignment(n) && n.name.getText() === 'config')
      .map((n) => n.initializer.getText()),
  );
  for (const [index, parameter] of fn.parameters.entries()) {
    if (index === 0) continue;
    if (/config/i.test(parameter.name.getText()) || sentAsConfig.has(parameter.name.getText()))
      return { index, wrap: false };
    if (members(parameter.type).some((m) => m.name?.getText() === 'config')) return { index, wrap: true };
  }
  return null;
}

// These pages use object requests or multiple positional settings, so the single
// config-slot comparison below is insufficient. Check each supplied slot against
// the API declaration and the GUI reset call instead.
const SPECIAL_FORMS = new Set(['BlackJack', 'Bourre', 'Horse', 'OldMaid', 'PigsTail', 'SixCardGolf', 'Tichu']);

function checkSpecial(name, sources, api, pending) {
  const nodes = sources.flatMap((text) => collect(parse(text)));
  const errors = [];
  if (pending.has(name)) errors.push('listed as pending but already wired; remove it from PENDING');
  const configs = nodes.filter((n) => ts.isObjectLiteralExpression(n) && property(n, 'resetArgs'));
  const config = configs.find((n) => property(n, 'parseCommand') || n.properties.some(ts.isSpreadAssignment));
  if (!config) return fail('none', 'the CLI config has no resetArgs');
  const value = unwrap(property(config, 'resetArgs').initializer);
  const declaration = nodes.find((n) => ts.isVariableDeclaration(n) && n.name.getText() === 'resetArgs');
  const init = declaration && unwrap(declaration.initializer);
  const callback =
    value && ts.isArrowFunction(value) ? value : init && ts.isCallExpression(init) ? unwrap(init.arguments[0]) : null;
  if (!callback || !ts.isArrowFunction(callback)) return fail('wired', 'cannot read resetArgs callback');
  const arrays = collect(callback.body).filter(
    (n) =>
      ts.isArrayLiteralExpression(n) &&
      (isResetLiteral(n.elements[0]) ||
        (ts.isObjectLiteralExpression(n.elements[0]) &&
          isResetLiteral(property(n.elements[0], 'command')?.initializer))),
  );
  const list = arrays.find((n) => n.elements.length > 1 || ts.isObjectLiteralExpression(n.elements[0]));
  if (!list) return fail('wired', 'cannot read resetArgs settings');
  const clients = Array.isArray(api) ? api : [api];
  if (!clients.length || clients.some((text) => !text)) errors.push('cannot read API client');
  let compared = 0;
  for (const text of clients.filter(Boolean)) {
    const apiNodes = collect(parse(text));
    const exec = apiNodes.find((n) => ts.isPropertyAssignment(n) && n.name.getText() === 'exec');
    const fn = exec && unwrap(exec.initializer);
    if (!fn || !ts.isArrowFunction(fn)) {
      errors.push('cannot read API exec');
      continue;
    }
    const first = unwrap(list.elements[0]);
    if (ts.isObjectLiteralExpression(first)) {
      const param = fn.parameters[0];
      if (
        !property(first, 'config') ||
        !param?.type ||
        !ts.isTypeLiteralNode(param.type) ||
        !param.type.members.some((m) => m.name?.getText() === 'config')
      )
        errors.push('object reset must put settings in config accepted by API');
      compared++;
    } else {
      for (const [index, element] of [...list.elements].entries()) {
        if (index === 0 || isUndefined(element)) continue;
        const parameter = fn.parameters[index];
        if (!parameter) {
          errors.push(`API has no parameter at position ${index}`);
          continue;
        }
        const arg = unwrap(element);
        const name = parameter.name.getText();
        if (ts.isObjectLiteralExpression(arg) && property(arg, 'config')) {
          if (
            !parameter.type ||
            !ts.isTypeLiteralNode(parameter.type) ||
            !parameter.type.members.some((m) => m.name?.getText() === 'config')
          )
            errors.push(`API parameter ${index} has no config`);
        } else if (ts.isObjectLiteralExpression(arg) && /config/i.test(name)) {
          if (!arg.properties.length) errors.push(`empty config at position ${index}`);
        } else if (ts.isIdentifier(arg) || ts.isPropertyAccessExpression(arg)) {
          const argName = ts.isIdentifier(arg) ? arg.text : arg.name.text;
          if (argName !== name && !(name.toLowerCase().includes('config') && argName === 'config'))
            errors.push(`API parameter ${index} is ${name}, resetArgs supplies ${argName}`);
        } else errors.push(`cannot read resetArgs position ${index}`);
        compared++;
      }
    }
  }
  const spread = nodes.some(
    (n) =>
      ts.isCallExpression(n) && n.arguments.some((a) => ts.isSpreadElement(a) && /\bresetArgs\(\)$/.test(a.getText())),
  );
  const calls = nodes.filter((n) => ts.isCallExpression(n) && isResetLiteral(n.arguments[0]) && !inEffect(n));
  if (!spread) {
    const gui = calls.find(
      (n) =>
        n.arguments.length === list.elements.length &&
        [...list.elements].every((e, i) => i === 0 || isUndefined(e) === isUndefined(n.arguments[i])),
    );
    if (!gui) errors.push('cannot match GUI reset argument positions');
    else
      for (const [i, element] of [...list.elements].entries()) {
        if (!i || isUndefined(element)) continue;
        const a = unwrap(element);
        const b = unwrap(gui.arguments[i]);
        const aName = ts.isPropertyAccessExpression(a) ? a.name.text : a.getText();
        const bName = ts.isPropertyAccessExpression(b) ? b.name.text : b.getText();
        if (aName !== bName) errors.push(`GUI reset differs at position ${i}`);
      }
  }
  const parsedSettings = nodes.some(
    (n) =>
      ts.isObjectLiteralExpression(n) &&
      isResetLiteral(property(n, 'command')?.initializer) &&
      property(n, 'config') &&
      n.parent &&
      ts.isArrayLiteralExpression(n.parent) &&
      n.parent.parent &&
      ts.isPropertyAssignment(n.parent.parent) &&
      n.parent.parent.name.getText() === 'args',
  );
  if (parsedSettings && !property(config, 'onResetArgs')) errors.push('CLI settings require onResetArgs');
  return { status: 'wired', compared, errors };
}

/**
 * Check one page. `api` is the text of its API client. `sources` holds the page and its own game hook; `parsers` its command parsers.
 * @returns {{ status: 'none' | 'pending' | 'wired', compared: number, errors: string[] }}
 */
export function checkPage(
  name,
  sources,
  parsers,
  api,
  { pending = PENDING, serverKeepsSettings = SERVER_KEEPS_SETTINGS } = {},
) {
  if (SPECIAL_FORMS.has(name)) return checkSpecial(name, sources, api, pending);
  const nodes = sources.flatMap((text) => collect(parse(text)));
  const calls = nodes.filter((n) => ts.isCallExpression(n));
  const direct = calls
    .filter((c) => isResetLiteral(c.arguments[0]))
    .map((c) => ({ shape: shapeOf([...c.arguments]), onMount: inEffect(c) }))
    .filter((c) => c.shape);
  const objectForm = calls.some((c) => {
    const first = c.arguments[0] && unwrap(c.arguments[0]);
    return (
      first &&
      ts.isObjectLiteralExpression(first) &&
      isResetLiteral(property(first, 'command')?.initializer) &&
      first.properties.length > 1 &&
      !inEffect(c)
    );
  });
  const spreads = calls.some((c) =>
    c.arguments.some((a) => ts.isSpreadElement(a) && /\bresetArgs\(\)$/.test(a.getText())),
  );
  const sends = spreads || objectForm || direct.some((c) => !c.onMount);

  const cli = nodes.find(
    (n) => ts.isObjectLiteralExpression(n) && property(n, 'parseCommand') && property(n, 'resetArgs'),
  );
  if (serverKeepsSettings.has(name)) {
    const errors = [];
    if (cli) errors.push('server-kept page has resetArgs');
    if (pending.has(name)) errors.push('server-kept page is listed as pending');
    const buttons = nodes.filter((n) => ts.isJsxAttribute(n) && n.name.getText() === 'onReset');
    const names = buttons.map((n) => n.initializer?.expression?.getText());
    if (names.length === 0 || names.some((n) => !['handleReset', 'handleManualReset'].includes(n)))
      errors.push('reset button must use the checked reset handler');
    const handlers = nodes.filter(
      (n) => ts.isVariableDeclaration(n) && (names.includes(n.name.getText()) || n.name.getText() === 'handleReset'),
    );
    if (handlers.length === 0 || names.some((name) => !handlers.some((h) => h.name.getText() === name)))
      errors.push('cannot find reset handler');
    else if (
      handlers.some((handler) =>
        collect(handler).some(
          (n) => ts.isCallExpression(n) && isResetLiteral(n.arguments[0]) && shapeOf([...n.arguments]),
        ),
      )
    )
      errors.push('reset handler sends settings');
    const cliSetsFromState = serverKeepsSettings.get(name)?.cliSetsFromState;
    if (cliSetsFromState) {
      if (hasSettingState(nodes)) errors.push('server-kept page has setting useState');
    } else if (
      parsers
        .flatMap((text) => collect(parse(text)))
        .some((n) => ts.isArrayLiteralExpression(n) && isResetLiteral(n.elements[0]) && shapeOf([...n.elements]))
    )
      errors.push('CLI reset sends settings');
    return { status: 'none', compared: 0, errors };
  }
  const isPending = pending.has(name);
  if (!cli) {
    if (sends && !isPending) return fail('none', 'the reset button sends settings but the CLI config has no resetArgs');
    if (!sends && isPending) return fail('none', 'listed as pending but its reset sends no settings');
    return { status: isPending ? 'pending' : 'none', compared: 0, errors: [] };
  }

  const errors = [];
  if (isPending) errors.push('listed as pending but already wired; remove it from PENDING');
  if (!sends) errors.push('the CLI config has resetArgs but no reset in the page sends settings');
  const shape = wiredShape(nodes, property(cli, 'resetArgs'));
  if (!shape)
    return { status: 'wired', compared: 0, errors: [...errors, 'cannot tell where resetArgs puts the settings'] };
  const parsed = parsers
    .flatMap((text) => collect(parse(text)))
    .filter((n) => {
      if (!ts.isArrayLiteralExpression(n) || !isResetLiteral(n.elements[0])) return false;
      let parent = n.parent;
      while (parent && (ts.isAsExpression(parent) || ts.isParenthesizedExpression(parent))) parent = parent.parent;
      return !(parent && ts.isVariableDeclaration(parent) && parent.name.getText() === 'VALID_COMMANDS');
    })
    .map((n) => shapeOf([...n.elements]))
    .filter(Boolean);
  const dynamicArgs = parsers
    .flatMap((text) => collect(parse(text)))
    .filter((n) => ts.isPropertyAssignment(n) && n.name.getText() === 'args')
    .map((n) => unwrap(n.initializer))
    .filter(
      (n) =>
        ts.isArrayLiteralExpression(n) &&
        n.elements.length > 0 &&
        !isResetLiteral(unwrap(n.elements[0])) &&
        mayBeReset(n.elements[0]) &&
        ((n.elements.length > shape.index && !isUndefined(n.elements[shape.index])) ||
          n.elements.slice(1).some((element) => ts.isObjectLiteralExpression(unwrap(element)))),
    );
  if (dynamicArgs.length) errors.push('cannot tell whether dynamic CLI arguments send reset settings');
  // Only a parser that sends settings needs the way back to the page's own controls.
  if (STATE_BACKED_SETTINGS.has(name)) {
    if (property(cli, 'onResetArgs')) errors.push('state-backed page has unnecessary onResetArgs');
    if (hasSettingState(nodes)) errors.push('state-backed page has setting useState');
  } else if (parsed.length > 0 && !property(cli, 'onResetArgs'))
    errors.push('a CLI command sends settings with reset but there is no onResetArgs');
  const declared = (Array.isArray(api) ? api : [api]).map((text) => (text ? declaredShape(text) : null));
  if (declared.length === 0 || declared.some((shape) => !shape))
    errors.push('cannot tell where the API client takes the settings');
  for (const [who, shapes] of [
    ['the API client', declared.filter(Boolean)],
    ['the CLI parser', parsed],
    ['a reset call in the page', direct.map((c) => c.shape)],
  ])
    for (const other of shapes)
      if (!sameShape(shape, other))
        errors.push(`${who} puts the settings at ${describeShape(other)}, resetArgs at ${describeShape(shape)}`);
  return { status: 'wired', compared: parsed.length + direct.length + declared.filter(Boolean).length, errors };
}

const fail = (status, message) => ({ status, compared: 0, errors: [message] });

/** Load a page with the game hook and parsers it imports. */
export function loadPage(root, name) {
  const page = readFileSync(join(root, 'src/pages', `${name}Page.tsx`), 'utf8');
  const read = (directory, pattern) =>
    [...page.matchAll(pattern)]
      .map((m) => join(root, 'src', directory, `${m[1]}.ts`))
      .filter((path) => existsSync(path))
      .map((path) => readFileSync(path, 'utf8'));
  const hooks = read('hooks', /from '\.\.\/hooks\/(use\w+Game)'/g);
  const parsers = read('utils/cli/commands', /from '\.\.\/utils\/cli\/commands\/(\w+)'/g);
  const seenParsers = new Set(parsers);
  for (let i = 0; i < parsers.length; i++) {
    for (const match of parsers[i].matchAll(/from '\.\/(\w+)'/g)) {
      const path = join(root, 'src/utils/cli/commands', `${match[1]}.ts`);
      if (!existsSync(path)) continue;
      const text = readFileSync(path, 'utf8');
      if (!seenParsers.has(text)) {
        seenParsers.add(text);
        parsers.push(text);
      }
    }
  }
  const selected = collect(parse(page)).find(
    (n) => ts.isVariableDeclaration(n) && ['api', 'apiClient'].includes(n.name.getText()) && n.initializer,
  );
  const clients = selected
    ? [
        ...new Set(
          collect(selected.initializer)
            .filter(ts.isIdentifier)
            .map((n) => n.text)
            .filter((n) => n.endsWith('Api'))
            .map((n) => n.slice(0, -3)),
        ),
      ]
    : [];
  const client = [page, ...hooks]
    .map((text) => text.match(/\b(\w+)Api\.exec/)?.[1] ?? text.match(/const runner = (\w+)Api/)?.[1])
    .find(Boolean);
  return {
    sources: [page, ...hooks],
    parsers,
    api: clients.length ? clients.map((name) => apiSource(root, name)) : client && apiSource(root, client),
  };
}

const apiTexts = new Map();

/** The text that declares `<client>Api`: its module, or the `create...Api` factory it is made with. */
function apiSource(root, client) {
  if (apiTexts.size === 0) {
    const directory = join(root, 'src/api/games');
    const texts = [
      join(root, 'src/api/gameExec.ts'),
      ...readdirSync(directory)
        .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
        .map((f) => join(directory, f)),
    ].map((path) => readFileSync(path, 'utf8'));
    const factories = new Map();
    for (const text of texts.filter((t) => t.includes('export function create')))
      for (const node of parse(text).statements)
        if (ts.isFunctionDeclaration(node) && node.name) factories.set(node.name.text, node.getText());
    for (const text of texts)
      for (const [, name, factory] of text.matchAll(/export const (\w+)Api = (create\w+)?/g))
        apiTexts.set(name, factory ? factories.get(factory) : text);
  }
  return apiTexts.get(client);
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const names = readdirSync(join(root, 'src/pages'))
    .filter((f) => f.endsWith('Page.tsx'))
    .map((f) => f.slice(0, -'Page.tsx'.length));
  const counts = { none: [], pending: [], wired: [] };
  let compared = 0;
  const errors = [];
  for (const name of PENDING) if (!names.includes(name)) errors.push(`${name}: listed in this script but has no page`);
  for (const name of names) {
    const { sources, parsers, api } = loadPage(root, name);
    if (!sources[0].includes('parseCommand')) continue;
    const result = checkPage(name, sources, parsers, api);
    counts[result.status].push(name);
    compared += result.compared;
    errors.push(...result.errors.map((e) => `${name}: ${e}`));
  }
  if (process.argv.includes('--list')) console.log(JSON.stringify(counts));
  const inspected = counts.none.length + counts.pending.length + counts.wired.length;
  assertFloor('cli-reset-args', inspected, 240, 'pages with a CLI inspected');
  assertFloor('cli-reset-args', counts.wired.length, 20, 'wired pages');
  assertFloor('cli-reset-args', compared, 20, 'argument positions compared');
  if (errors.length) {
    console.error(`cli-reset-args: ${errors.length} violation(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    process.exit(1);
  }
  console.log(
    `cli-reset-args: OK (${inspected} pages, ${counts.wired.length} wired, ${counts.pending.length} pending, ${compared} positions compared).`,
  );
}
