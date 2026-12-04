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
  return ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
}

export function scopeOf(node: ts.Node): string {
  const names: string[] = [];
  for (let current: ts.Node | undefined = node; current !== undefined; current = current.parent) {
    const name = nameOf(current);
    if (name !== undefined) names.unshift(name);
  }
  return names.length === 0 ? '<module>' : names.join('.');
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
