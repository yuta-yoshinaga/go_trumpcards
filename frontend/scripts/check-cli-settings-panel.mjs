#!/usr/bin/env bun
/**
 * Guard: hand-wired pages show their settings in CLI mode, and never the landscape banner (#12132).
 *
 * A settings panel is `SettingsPanel`, `BjTableSettings`, or a `<details>` titled with
 * `settings.title`. Placement is judged from the JSX structure, so this is a heuristic: a shape
 * it cannot place is reported rather than accepted.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { assertFloor } from './lib/floor.mjs';

const FRONTEND = process.env.CLI_SETTINGS_GUARD_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const files = (await readdir(join(FRONTEND, 'src/pages'))).filter((f) => f.endsWith('Page.tsx'));
if (!process.env.CLI_SETTINGS_GUARD_ROOT) assertFloor('cli-settings-panel', files.length, 200, 'page files scanned');
/** Pages with nothing to set, and why. Any other page without a panel is an error. */
const NO_SETTINGS = new Map([
  ['Basset', 'every control is a bet'],
  ['Tehonbiki', 'every control is a bet'],
]);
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
  const isOwnPanel = (n) =>
    isTag(n, 'details') && /<summary\b(?:(?!<\/summary>)[\s\S])*'settings\.title'/.test(n.getText());
  const panels = nodes.filter((n) => isTag(n, 'SettingsPanel') || isTag(n, 'BjTableSettings') || isOwnPanel(n));
  for (const panel of panels.filter((n) => isTag(n, 'SettingsPanel'))) {
    const tag = ts.isJsxElement(panel) ? panel.openingElement : panel;
    const groups = tag.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === 'groups');
    if (
      groups?.initializer &&
      ts.isJsxExpression(groups.initializer) &&
      groups.initializer.expression &&
      ts.isArrayLiteralExpression(groups.initializer.expression) &&
      groups.initializer.expression.elements.length === 0
    ) {
      errors.push(`${file}: empty SettingsPanel groups`);
    }
  }
  const banners = nodes.filter((n) => isTag(n, 'LandscapeBanner'));
  const cliBranch = conditional?.whenTrue ?? cliIf?.thenStatement;
  const guiBranch = conditional?.whenFalse;
  const panelUsesCLI = (panel) => {
    if (within(panel, cliBranch)) return true;
    if (guiBranch && within(panel, guiBranch)) return false;
    const declaration = nodes.find(
      (n) => ts.isVariableDeclaration(n) && n.initializer && within(panel, n.initializer) && ts.isIdentifier(n.name),
    );
    if (!declaration) return false;
    const uses = nodes.filter((n) => ts.isIdentifier(n) && n.text === declaration.name.text && n !== declaration.name);
    return uses.some((use) => within(use, cliBranch));
  };
  const panelIsUnconditional = (panel) => {
    if (cliIf) return false;
    const declaration = nodes.find(
      (n) => ts.isVariableDeclaration(n) && n.initializer && within(panel, n.initializer) && ts.isIdentifier(n.name),
    );
    if (declaration) {
      const uses = nodes.filter(
        (n) => ts.isIdentifier(n) && n.text === declaration.name.text && n !== declaration.name,
      );
      return uses.some((use) => {
        if (conditional && (within(use, conditional.whenTrue) || within(use, conditional.whenFalse))) return false;
        for (let parent = use.parent; parent && parent !== declaration; parent = parent.parent) {
          if (ts.isConditionalExpression(parent) || ts.isIfStatement(parent)) return false;
          if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
            return false;
        }
        return true;
      });
    }
    if (conditional && (within(panel, conditional.whenTrue) || within(panel, conditional.whenFalse))) return false;
    if (cliIf && within(panel, cliIf.thenStatement)) return false;
    for (let parent = panel.parent; parent; parent = parent.parent) {
      if (ts.isConditionalExpression(parent) || ts.isIfStatement(parent)) return false;
      if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
        return false;
    }
    return true;
  };
  const name = file.replace(/Page\.tsx$/, '');
  if (panels.length === 0 && !NO_SETTINGS.has(name)) errors.push(`${file}: no SettingsPanel and not in NO_SETTINGS`);
  if (panels.length > 0 && NO_SETTINGS.has(name))
    errors.push(`${file}: has a SettingsPanel, remove it from NO_SETTINGS`);
  if (!panels.every((p) => panelUsesCLI(p) || panelIsUnconditional(p))) {
    errors.push(`${file}: SettingsPanel does not render in CLI mode or unconditionally`);
  }
  for (const banner of banners) {
    if (conditional && within(banner, conditional.whenTrue)) {
      errors.push(`${file}: LandscapeBanner is in the CLI branch`);
      continue;
    }
    if (conditional && within(banner, conditional.whenFalse)) continue;
    let negatedCliCondition = false;
    for (let p = banner.parent; p; p = p.parent) {
      if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
        const operands = [];
        const collect = (n) => {
          if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
            collect(n.left);
            collect(n.right);
          } else operands.push(n);
        };
        collect(p);
        negatedCliCondition = operands.some(
          (n) =>
            ts.isPrefixUnaryExpression(n) &&
            n.operator === ts.SyntaxKind.ExclamationToken &&
            /^(\w+\.)?cliEnabled$/.test(n.operand.getText()),
        );
        if (negatedCliCondition) break;
      }
      if (ts.isJsxExpression(p) && p.parent && (ts.isJsxElement(p.parent) || ts.isJsxFragment(p.parent))) break;
    }
    if (!negatedCliCondition) errors.push(`${file}: LandscapeBanner can render in CLI mode`);
  }
}
if (!process.env.CLI_SETTINGS_GUARD_ROOT)
  assertFloor('cli-settings-panel', inspected, 150, 'hand-wired CLI pages inspected');
if (errors.length) {
  console.error(`cli-settings-panel: ${errors.length} violation(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(`cli-settings-panel: OK (${inspected} hand-wired CLI pages inspected).`);
