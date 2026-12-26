import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import i18n from '../../i18n';

const hintSources = import.meta.glob<string>('../hints/*.ts', { eager: true, query: '?raw', import: 'default' });
const registrySources = import.meta.glob<string>('../../hooks/useGameHint.ts', {
  eager: true,
  query: '?raw',
  import: 'default',
});
const reasonPrefixes = ['hint.', 'frontendHint.', 'hintReason.'] as const;
const languageCodes = ['ja', 'en'] as const;
// These are intentionally not displayed: Basset has no useGameHint consumer,
// and the stud SpadeLock branch only runs for Chicago state (whose locale owns it).
const excludedMissingTranslations = [
  ...['hint.paroli', 'hint.bet'].flatMap((key) => ['ja', 'en'].map((language) => `${language}/basset/${key}`)),
  ...['sevencardstud', 'sevencardstudhilo'].flatMap((game) =>
    ['frontendHint.sevencardstudCheckSpadeLock', 'frontendHint.sevencardstudPlaySpadeLock'].flatMap((key) =>
      ['ja', 'en'].map((language) => `${language}/${game}/${key}`),
    ),
  ),
];
type SourceFile = { path: string; text: string; ast: ts.SourceFile };

function sourceFile(file: string, text: string): SourceFile {
  return { path: file, text, ast: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS) };
}

function resolveHintImport(importer: string, specifier: string, knownFiles: Set<string>): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const base = normalizePath([...importer.split('/').slice(0, -1), ...specifier.split('/')].join('/'));
  for (const candidate of [`${base}.ts`, `${base}/index.ts`]) if (knownFiles.has(candidate)) return candidate;
  return undefined;
}

function normalizePath(value: string): string {
  const parts: string[] = [];
  for (const part of value.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function keyMatches(value: string): boolean {
  return reasonPrefixes.some((prefix) => new RegExp(`^${prefix.replace('.', '\\.')}[A-Za-z0-9_.]+$`).test(value));
}

function isNonemptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function getTranslation(language: string, namespace: string, key: string): unknown {
  return i18n.getResource(language, namespace, key);
}

function hasTranslation(language: string, game: string, key: string): boolean {
  return [game, 'common'].some((namespace) => {
    if (isNonemptyString(getTranslation(language, namespace, key))) return true;
    const bundle = i18n.getResourceBundle(language, namespace) as Record<string, unknown> | undefined;
    let value: unknown = bundle;
    for (const part of key.split('.'))
      value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
    return isNonemptyString(value) || isNonemptyString(bundle?.[key]);
  });
}

function hasChildTranslation(language: string, game: string, parentKey: string): boolean {
  return [game, 'common'].some((namespace) => {
    const nested = getTranslation(language, namespace, parentKey);
    if (nested && typeof nested === 'object' && Object.values(nested).some(isNonemptyString)) return true;
    const bundle = i18n.getResourceBundle(language, namespace) as Record<string, unknown> | undefined;
    return Object.entries(bundle ?? {}).some(
      ([flatKey, value]) => flatKey.startsWith(`${parentKey}.`) && isNonemptyString(value),
    );
  });
}

function containsReasonName(node: ts.Node): boolean {
  if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'reason') return true;
  if (
    (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) &&
    ts.isIdentifier(node.name) &&
    node.name.text === 'reason'
  )
    return true;
  return node.parent ? containsReasonName(node.parent) : false;
}

describe('hint reason translations', () => {
  it('checks AST reason keys and templates for every owning game without language fallback', () => {
    const missing: string[] = [];
    const registryText = Object.values(registrySources)[0];
    if (!registryText) throw new Error('useGameHint.ts source not found');
    const registry = sourceFile('../../hooks/useGameHint.ts', registryText).ast;
    const files = Object.entries(hintSources)
      .filter(([file]) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map(([file, text]) => sourceFile(`src/utils/hints/${file.split('/').at(-1)}`, text));
    const byName = new Map(files.map((file) => [file.path, file]));
    const knownFiles = new Set(byName.keys());
    const importsBySymbol = new Map<string, string>();
    const factory = registry.statements.find(
      (statement): statement is ts.VariableStatement =>
        ts.isVariableStatement(statement) &&
        statement.declarationList.declarations.some(
          (declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === 'hintFactories',
        ),
    );
    const factoryDeclaration = factory?.declarationList.declarations.find(
      (declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === 'hintFactories',
    );
    const factoryInitializer = factoryDeclaration?.initializer;
    const factoryObject =
      factoryInitializer &&
      ts.isSatisfiesExpression(factoryInitializer) &&
      ts.isObjectLiteralExpression(factoryInitializer.expression)
        ? factoryInitializer.expression
        : factoryInitializer && ts.isObjectLiteralExpression(factoryInitializer)
          ? factoryInitializer
          : undefined;
    if (!factoryObject) throw new Error('hintFactories registry not found');
    for (const statement of registry.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      )
        continue;
      const resolved = resolveHintImport('src/hooks/useGameHint.ts', statement.moduleSpecifier.text, knownFiles);
      if (!resolved) continue;
      for (const element of statement.importClause.namedBindings.elements)
        importsBySymbol.set(element.name.text, resolved);
    }
    const owners = new Map<string, Set<string>>();
    for (const property of factoryObject.properties) {
      if (
        !ts.isPropertyAssignment(property) ||
        !ts.isIdentifier(property.name) ||
        !ts.isArrowFunction(property.initializer)
      )
        continue;
      const call = property.initializer.body;
      if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) continue;
      const file = importsBySymbol.get(call.expression.text);
      if (!file) {
        missing.push(`factory ${property.name.text}: unresolved hint import ${call.expression.text}`);
        continue;
      }
      const queue = [file];
      const visited = new Set<string>();
      while (queue.length) {
        const current = queue.pop();
        if (!current) continue;
        if (visited.has(current)) continue;
        visited.add(current);
        const ownerSet = owners.get(current) ?? new Set<string>();
        ownerSet.add(property.name.text);
        owners.set(current, ownerSet);
        const currentSource = byName.get(current);
        if (!currentSource) continue;
        for (const statement of currentSource.ast.statements) {
          if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
          const imported = resolveHintImport(current, statement.moduleSpecifier.text, knownFiles);
          if (imported) queue.push(imported);
        }
      }
    }

    let keyCount = 0;
    let templateCount = 0;
    for (const file of files) {
      const keys = new Set<string>();
      const templates: { node: ts.TemplateExpression; reasonContext: boolean }[] = [];
      const visit = (node: ts.Node) => {
        if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && keyMatches(node.text))
          keys.add(node.text);
        if (ts.isTemplateExpression(node)) templates.push({ node, reasonContext: containsReasonName(node) });
        ts.forEachChild(node, visit);
      };
      visit(file.ast);
      const hasSupportedTemplate = templates.some(({ node }) =>
        reasonPrefixes.some((prefix) => node.head.text.startsWith(prefix)),
      );
      if (!owners.has(file.path) && (keys.size > 0 || templates.length > 0))
        missing.push(`${file.path}: no owning game reaches this hint file`);
      if (!owners.has(file.path) && keys.size === 0 && templates.length === 0) continue;
      const gameNames = owners.get(file.path) ?? new Set<string>();
      keyCount += keys.size;
      for (const { node, reasonContext } of templates) {
        templateCount++;
        const prefix = reasonPrefixes.find((candidate) => node.head.text.startsWith(candidate));
        if (!prefix) {
          if (reasonContext) missing.push(`${file.path}: reason template has no supported prefix (${node.head.text})`);
          continue;
        }
        const parentKey = node.head.text.slice(0, node.head.text.lastIndexOf('.') + 1).replace(/\.$/, '');
        if (!parentKey) {
          missing.push(`${file.path}: template has no parent key`);
          continue;
        }
        for (const game of gameNames)
          for (const language of languageCodes) {
            if (!hasChildTranslation(language, game, parentKey))
              missing.push(`${language}/${game}/${parentKey}: template has no nonempty child translation`);
          }
      }
      for (const key of keys)
        for (const game of gameNames)
          for (const language of languageCodes) {
            if (!hasTranslation(language, game, key))
              missing.push(`${language}/${game}/${key}: missing nonempty translation`);
          }
      if (gameNames.size === 0 && (keys.size > 0 || hasSupportedTemplate))
        missing.push(`${file.path}: reason-bearing file has no game owner`);
    }
    expect(owners.size, 'owned hint files').toBeGreaterThanOrEqual(270);
    expect(keyCount, 'reason keys scanned').toBeGreaterThanOrEqual(650);
    expect(templateCount, 'templates scanned').toBeGreaterThanOrEqual(20);
    const excludedMissing = missing.filter((item) =>
      excludedMissingTranslations.some((entry) => item.startsWith(`${entry}:`)),
    );
    expect(
      excludedMissing.map((item) => item.split(':')[0]).sort(),
      'documented exclusions still have no translation',
    ).toEqual([...excludedMissingTranslations].sort());
    expect(
      missing.filter((item) => !excludedMissingTranslations.some((entry) => item.startsWith(`${entry}:`))),
    ).toEqual([]);
  });
});
