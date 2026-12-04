import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, scopeOf } from '../rule.js';

const COUNTERS = new Set(['i', 'j']);
const UNUSED = '_';
const COMPARATOR = ['a', 'b'];
const GENERIC = /^[A-Z]$/;
const GENERATOR = 'Random';

type Binding = ts.VariableDeclaration | ts.ParameterDeclaration | ts.BindingElement;

const isBinding = (node: ts.Node): node is Binding => ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node);

const isTypeNamed = (type: ts.TypeNode | undefined, name: string): boolean => type !== undefined && ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && type.typeName.text === name;

function declarationOf(identifier: ts.Identifier): ts.Node | undefined {
  const parent = identifier.parent;
  const declares =
    isBinding(parent) ||
    ts.isFunctionDeclaration(parent) ||
    ts.isFunctionExpression(parent) ||
    ts.isClassLike(parent) ||
    ts.isInterfaceDeclaration(parent) ||
    ts.isTypeAliasDeclaration(parent) ||
    ts.isEnumDeclaration(parent) ||
    ts.isEnumMember(parent) ||
    ts.isTypeParameterDeclaration(parent) ||
    ts.isMethodDeclaration(parent) ||
    ts.isMethodSignature(parent) ||
    ts.isPropertyDeclaration(parent) ||
    ts.isPropertySignature(parent) ||
    ts.isAccessor(parent);
  return declares && parent.name === identifier ? parent : undefined;
}

function parameterOf(binding: Binding): ts.ParameterDeclaration | undefined {
  let current: ts.Node = binding;
  while (ts.isBindingElement(current) || ts.isObjectBindingPattern(current) || ts.isArrayBindingPattern(current)) current = current.parent;
  return ts.isParameter(current) ? current : undefined;
}

function isNamedFunction(holder: ts.Node): boolean {
  let outer = holder.parent;
  while (ts.isParenthesizedExpression(outer) || ts.isAsExpression(outer) || ts.isSatisfiesExpression(outer)) outer = outer.parent;
  return ts.isVariableDeclaration(outer) || ts.isPropertyDeclaration(outer);
}

const isOneExpressionCallback = (holder: ts.SignatureDeclaration): boolean => ts.isArrowFunction(holder) && !ts.isBlock(holder.body) && !isNamedFunction(holder);

const isComparator = (holder: ts.SignatureDeclaration): boolean =>
  holder.parameters.length === COMPARATOR.length && holder.parameters.every((parameter, index) => ts.isIdentifier(parameter.name) && parameter.name.text === COMPARATOR[index]);

function insideGenerator(node: ts.Node): boolean {
  for (let current: ts.Node = node; !ts.isSourceFile(current); current = current.parent) {
    if (ts.isFunctionLike(current) && isTypeNamed(current.type, GENERATOR)) return true;
  }
  return false;
}

function isExemptBinding(name: string, binding: Binding): boolean {
  if (COUNTERS.has(name) || name === UNUSED) return true;
  if (!ts.isBindingElement(binding) && isTypeNamed(binding.type, GENERATOR)) return true;
  if (insideGenerator(binding)) return true;
  const parameter = parameterOf(binding);
  return parameter !== undefined && (isOneExpressionCallback(parameter.parent) || isComparator(parameter.parent));
}

function isExempt(identifier: ts.Identifier, declaration: ts.Node): boolean {
  if (ts.isTypeParameterDeclaration(declaration)) return GENERIC.test(identifier.text);
  return isBinding(declaration) && isExemptBinding(identifier.text, declaration);
}

function check(source: Source): Finding[] {
  const findings: Finding[] = [];
  const members = new Set<string>();
  eachNode(source.syntax, (node) => {
    if (!ts.isIdentifier(node) || node.text.length !== 1) return;
    const declaration = declarationOf(node);
    if (declaration === undefined || isExempt(node, declaration)) return;
    if (ts.isPropertySignature(declaration)) {
      const member = `${scopeOf(node)}::${node.text}`;
      if (members.has(member)) return;
      members.add(member);
    }
    findings.push({
      node,
      subject: node.text,
      message: `\`${node.text}\` is a one-letter name: spell out what it holds. Only \`i\` and \`j\`, the parameters of a one-expression callback, a comparator's \`(a, b)\`, a generic \`<T>\` and the pseudo-random generator may be one letter.`,
    });
  });
  return findings;
}

export const noSingleLetterNames = { name: 'no-single-letter-names', check } as const satisfies Rule;
