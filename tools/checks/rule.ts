import ts from 'typescript';

export interface Source {
  path: string;
  syntax: ts.SourceFile;
}

export interface Finding {
  node: ts.Node;
  subject: string;
  message: string;
}

export interface Rule {
  name: string;
  check(source: Source, checker: ts.TypeChecker): Finding[];
}

export function eachNode(root: ts.Node, visit: (node: ts.Node) => void): void {
  const walk = (node: ts.Node): void => {
    visit(node);
    ts.forEachChild(node, walk);
  };
  walk(root);
}

function nameOf(node: ts.Node): string | undefined {
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  const named =
    ts.isFunctionDeclaration(node) ||
    ts.isClassLike(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isEnumDeclaration(node) ||
    ts.isModuleDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isAccessor(node) ||
    ts.isVariableDeclaration(node);
  if (!named || node.name === undefined) return undefined;
  const name = node.name;
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) return name.text;
  const spaceless = ts.isStringLiteral(name) ? name.text.replace(/\s+/g, '') : '';
  return spaceless === '' ? undefined : spaceless;
}

export type ClassField = ts.PropertyDeclaration | ts.ParameterPropertyDeclaration;

export function classFields(holder: ts.ClassLikeDeclaration): ClassField[] {
  const constructor = holder.members.find((member): member is ts.ConstructorDeclaration => ts.isConstructorDeclaration(member) && member.body !== undefined);
  const promoted = constructor?.parameters.filter((parameter) => ts.isParameterPropertyDeclaration(parameter, constructor)) ?? [];
  return [...holder.members.filter(ts.isPropertyDeclaration), ...promoted];
}

export const hasModifier = (node: ts.Declaration, flag: ts.ModifierFlags): boolean => (ts.getCombinedModifierFlags(node) & flag) !== 0;

export function scopeOf(node: ts.Node): string {
  const names: string[] = [];
  for (let current: ts.Node | undefined = node; current !== undefined; current = current.parent) {
    const name = nameOf(current);
    if (name !== undefined) names.unshift(name);
  }
  return names.length === 0 ? '<module>' : names.join('.');
}

export const CREATE_SIGNAL: ReadonlySet<string> = new Set(['createSignal']);

export function isCallTo(node: ts.Node, names: ReadonlySet<string>): node is ts.CallExpression {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  return (ts.isIdentifier(callee) && names.has(callee.text)) || (ts.isPropertyAccessExpression(callee) && names.has(callee.name.text));
}

export function valueSymbol(identifier: ts.Identifier | ts.PrivateIdentifier, checker: ts.TypeChecker): ts.Symbol | undefined {
  const parent = identifier.parent;
  return ts.isShorthandPropertyAssignment(parent) && parent.name === identifier ? checker.getShorthandAssignmentValueSymbol(parent) : checker.getSymbolAtLocation(identifier);
}

export function unwrapped(expression: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(expression) ? unwrapped(expression.expression) : expression;
}

const SHOWN_LENGTH = 40;

export function shown(node: ts.Node): string {
  const text = node.getText().replace(/\s+/g, ' ');
  return text.length > SHOWN_LENGTH ? `${text.slice(0, SHOWN_LENGTH - 1)}…` : text;
}

const LISTED = 6;

export function listed(names: string[]): string {
  const quoted = names.map((name) => `\`${name}\``);
  if (quoted.length <= LISTED) return quoted.join(', ');
  return `${quoted.slice(0, LISTED).join(', ')} and ${quoted.length - LISTED} more`;
}
