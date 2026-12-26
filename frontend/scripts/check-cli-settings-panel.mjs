#!/usr/bin/env bun
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { assertFloor } from './lib/floor.mjs';

const FRONTEND = process.env.CLI_SETTINGS_GUARD_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const files = (await readdir(join(FRONTEND, 'src/pages'))).filter((f) => f.endsWith('Page.tsx'));
if (!process.env.CLI_SETTINGS_GUARD_ROOT) assertFloor('cli-settings-panel', files.length, 200, 'page files scanned');
let inspected = 0;
const errors = [];
for (const file of files) {
  const source = await readFile(join(FRONTEND, 'src/pages', file), 'utf8');
  if (/\bcreateGamePage\b/.test(source) || !source.includes('<CliTerminal')) continue;
  inspected++;
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const nodes = [];
  const visit = (node) => {
    nodes.push(node);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  const isTag = (node, name) =>
    (ts.isJsxSelfClosingElement(node) && node.tagName.getText() === name) ||
    (ts.isJsxElement(node) && node.openingElement.tagName.getText() === name);
  const within = (node, parent) => node.pos >= parent.pos && node.end <= parent.end;
  const terminals = nodes.filter((n) => isTag(n, 'CliTerminal'));
  const conditionals = nodes.filter(
    (n) => ts.isConditionalExpression(n) && terminals.some((t) => within(t, n.whenTrue) || within(t, n.whenFalse)),
  );
  const conditional = conditionals.find((n) => /^(\w+\.)?cliEnabled$/.test(n.condition.getText()));
  const cliIf = nodes.find(
    (n) =>
      ts.isIfStatement(n) &&
      /^(\w+\.)?cliEnabled$/.test(n.expression.getText()) &&
      terminals.some((t) => within(t, n.thenStatement)),
  );
  if (terminals.length !== 1 || (!conditional && !cliIf)) {
    errors.push(
      `${file}: cannot classify CLI conditional (terminals=${terminals.length}, conditionals=${conditionals.length})`,
    );
    continue;
  }
  if (conditional && !terminals.some((t) => within(t, conditional.whenTrue))) {
    errors.push(`${file}: CLI terminal is not in the enabled branch`);
    continue;
  }
  const panels = nodes.filter((n) => isTag(n, 'SettingsPanel'));
  const banners = nodes.filter((n) => isTag(n, 'LandscapeBanner'));
  if (
    conditional &&
    panels.some((p) => within(p, conditional.whenFalse)) &&
    !panels.some(
      (p) => within(p, conditional.whenTrue) || (!within(p, conditional.whenTrue) && !within(p, conditional.whenFalse)),
    )
  ) {
    errors.push(`${file}: SettingsPanel only renders in GUI mode`);
  }
  if (conditional) {
    for (const declaration of nodes.filter(
      (n) =>
        ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.initializer &&
        nodes.some((p) => isTag(p, 'SettingsPanel') && within(p, n.initializer)),
    )) {
      const uses = nodes.filter(
        (n) =>
          ts.isIdentifier(n) && n.text === declaration.name.text && n !== declaration.name && n.parent !== declaration,
      );
      if (uses.length && uses.every((use) => within(use, conditional.whenFalse))) {
        errors.push(`${file}: SettingsPanel variable only renders in GUI mode`);
      }
    }
  }
  for (const banner of banners) {
    if (conditional && (within(banner, conditional.whenTrue) || within(banner, conditional.whenFalse))) continue;
    let guarded = false;
    for (let p = banner.parent; p; p = p.parent) {
      if (
        ts.isBinaryExpression(p) &&
        p.left.getText().includes('cliEnabled') &&
        p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      ) {
        guarded = true;
        break;
      }
      if (ts.isJsxExpression(p) && p.parent && (ts.isJsxElement(p.parent) || ts.isJsxFragment(p.parent))) break;
    }
    if (!guarded) errors.push(`${file}: LandscapeBanner can render in CLI mode`);
  }
}
if (!process.env.CLI_SETTINGS_GUARD_ROOT)
  assertFloor('cli-settings-panel', inspected, 150, 'hand-wired CLI pages inspected');
if (errors.length) {
  console.error(`cli-settings-panel: ${errors.length} violation(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(`cli-settings-panel: OK (${inspected} hand-wired CLI pages inspected).`);
