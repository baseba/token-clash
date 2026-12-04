import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode } from '../rule.js';

const COUNTERS = new Set(['i', 'j']);
const UNUSED = '_';
const COMPARATOR = ['a', 'b'];
const COMPARISON = ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike;
const GENERIC = /^[A-Z]$/;
const GENERATOR = 'Random';

type Binding = ts.VariableDeclaration | ts.ParameterDeclaration | ts.BindingElement;

const isBinding = (node: ts.Node): node is Binding => ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node);

const isTypeNamed = (type: ts.TypeNode | undefined, name: string): boolean => type !== undefined && ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && type.typeName.text === name;

const nameOf = (node: ts.Identifier | ts.PrivateIdentifier): string => (ts.isPrivateIdentifier(node) ? node.text.slice(1) : node.text);

type Member = ts.MethodDeclaration | ts.AccessorDeclaration | ts.MethodSignature | ts.PropertyDeclaration | ts.PropertySignature | ts.NamedTupleMember;

function declaresMember(parent: ts.Node): parent is Member {
  const member = ts.isMethodDeclaration(parent) || ts.isAccessor(parent);
  return (member && !ts.isObjectLiteralExpression(parent.parent)) || ts.isMethodSignature(parent) || ts.isPropertyDeclaration(parent) || ts.isPropertySignature(parent) || ts.isNamedTupleMember(parent);
}

function declarationOf(identifier: ts.Identifier | ts.PrivateIdentifier): ts.Node | undefined {
  const parent = identifier.parent;
  if (ts.isImportSpecifier(parent)) return parent.propertyName !== undefined && parent.name === identifier ? parent : undefined;
  const declares =
    isBinding(parent) ||
    ts.isImportClause(parent) ||
    ts.isNamespaceImport(parent) ||
    ts.isFunctionDeclaration(parent) ||
    ts.isFunctionExpression(parent) ||
    ts.isClassLike(parent) ||
    ts.isInterfaceDeclaration(parent) ||
    ts.isTypeAliasDeclaration(parent) ||
    ts.isEnumDeclaration(parent) ||
    ts.isEnumMember(parent) ||
    ts.isModuleDeclaration(parent) ||
    ts.isTypeParameterDeclaration(parent) ||
    declaresMember(parent);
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

function isComparator(holder: ts.SignatureDeclaration, checker: ts.TypeChecker): boolean {
  const named = holder.parameters.length === COMPARATOR.length && holder.parameters.every((parameter, index) => ts.isIdentifier(parameter.name) && parameter.name.text === COMPARATOR[index]);
  if (!named) return false;
  const signature = checker.getSignatureFromDeclaration(holder);
  if (signature === undefined) return false;
  const returned = checker.getReturnTypeOfSignature(signature);
  return (returned.isUnion() ? returned.types : [returned]).every((member) => (member.flags & COMPARISON) !== 0);
}

function insideGenerator(node: ts.Node): boolean {
  for (let current: ts.Node = node; !ts.isSourceFile(current); current = current.parent) {
    if (ts.isFunctionLike(current) && isTypeNamed(current.type, GENERATOR)) return true;
  }
  return false;
}

function isExemptBinding(name: string, binding: Binding, checker: ts.TypeChecker): boolean {
  if (COUNTERS.has(name) || name === UNUSED) return true;
  if (checker.getNonNullableType(checker.getTypeAtLocation(binding.name)).aliasSymbol?.name === GENERATOR) return true;
  if (insideGenerator(binding)) return true;
  const parameter = parameterOf(binding);
  return parameter !== undefined && (isOneExpressionCallback(parameter.parent) || isComparator(parameter.parent, checker));
}

function isExempt(name: string, declaration: ts.Node, checker: ts.TypeChecker): boolean {
  if (ts.isTypeParameterDeclaration(declaration)) return GENERIC.test(name);
  return isBinding(declaration) && isExemptBinding(name, declaration, checker);
}

function unionOf(property: ts.PropertySignature): ts.UnionTypeNode | undefined {
  let member: ts.Node = property.parent;
  if (!ts.isTypeLiteralNode(member)) return undefined;
  while (ts.isParenthesizedTypeNode(member.parent) || ts.isIntersectionTypeNode(member.parent)) member = member.parent;
  return ts.isUnionTypeNode(member.parent) ? member.parent : undefined;
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  const repeated = new Map<ts.UnionTypeNode, Set<string>>();
  const isRepeated = (declaration: ts.Node, name: string): boolean => {
    const union = ts.isPropertySignature(declaration) ? unionOf(declaration) : undefined;
    if (union === undefined) return false;
    const names = repeated.get(union) ?? new Set<string>();
    repeated.set(union, names);
    if (names.has(name)) return true;
    names.add(name);
    return false;
  };
  eachNode(source.syntax, (node) => {
    if (!ts.isIdentifier(node) && !ts.isPrivateIdentifier(node)) return;
    const name = nameOf(node);
    if (name.length !== 1) return;
    const declaration = declarationOf(node);
    if (declaration === undefined || isExempt(name, declaration, checker) || isRepeated(declaration, name)) return;
    findings.push({
      node,
      subject: name,
      message: `\`${node.text}\` is a one-letter name: spell out what it holds. Only \`i\` and \`j\`, the parameters of a one-expression callback, a comparator's \`(a, b)\`, a generic \`<T>\` and the pseudo-random generator may be one letter.`,
    });
  });
  return findings;
}

export const noSingleLetterNames = { name: 'no-single-letter-names', check } as const satisfies Rule;
