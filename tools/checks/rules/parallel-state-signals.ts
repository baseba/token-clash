import ts from 'typescript';
import { type Finding, type Rule, type Source, listed, scopeOf } from '../rule.js';
import { isStateSignal } from '../typing.js';

const PARALLEL_SIGNALS = 3;

type Scope = ts.SourceFile | ts.FunctionLikeDeclaration | ts.ClassLikeDeclaration;

const isScope = (node: ts.Node): node is Scope => ts.isSourceFile(node) || ts.isFunctionLike(node) || ts.isClassLike(node);

function isCreateSignal(expression: ts.Expression | undefined): boolean {
  if (expression === undefined || !ts.isCallExpression(expression)) return false;
  const callee = expression.expression;
  return (ts.isIdentifier(callee) && callee.text === 'createSignal') || (ts.isPropertyAccessExpression(callee) && callee.name.text === 'createSignal');
}

function signalValue(declaration: ts.VariableDeclaration, checker: ts.TypeChecker): { name: string; type: ts.Type } | undefined {
  if (!ts.isArrayBindingPattern(declaration.name) || !isCreateSignal(declaration.initializer)) return undefined;
  const getter = declaration.name.elements[0];
  if (getter === undefined || ts.isOmittedExpression(getter) || !ts.isIdentifier(getter.name)) return undefined;
  const signature = checker.getTypeAtLocation(getter.name).getCallSignatures()[0];
  return signature === undefined ? undefined : { name: getter.name.text, type: signature.getReturnType() };
}

function ownSignals(scope: Scope, checker: ts.TypeChecker): string[] {
  const names: string[] = [];
  const walk = (node: ts.Node): void => {
    if (node !== scope && isScope(node)) return;
    if (ts.isVariableDeclaration(node)) {
      const signal = signalValue(node, checker);
      if (signal !== undefined && isStateSignal(signal.type)) names.push(signal.name);
    }
    ts.forEachChild(node, walk);
  };
  walk(scope);
  return names;
}

function isStateField(member: ts.ClassElement, checker: ts.TypeChecker): member is ts.PropertyDeclaration {
  if (!ts.isPropertyDeclaration(member)) return false;
  const has = (kind: ts.SyntaxKind) => member.modifiers?.some((modifier) => modifier.kind === kind) ?? false;
  const hidden = ts.isPrivateIdentifier(member.name) || has(ts.SyntaxKind.PrivateKeyword);
  const fixed = has(ts.SyntaxKind.StaticKeyword) || has(ts.SyntaxKind.ReadonlyKeyword);
  return hidden && !fixed && isStateSignal(checker.getTypeAtLocation(member.name));
}

function ownFields(scope: ts.ClassLikeDeclaration, checker: ts.TypeChecker): string[] {
  return scope.members.filter((member) => isStateField(member, checker)).map((member) => member.name.getText());
}

function judge(scope: Scope, checker: ts.TypeChecker): Finding | undefined {
  const fields = ts.isClassLike(scope);
  const names = fields ? ownFields(scope, checker) : ownSignals(scope, checker);
  if (names.length < PARALLEL_SIGNALS) return undefined;
  const kind = fields ? 'private mutable boolean or nullable fields' : 'boolean or nullable signals';
  return {
    node: scope,
    subject: '',
    message: `\`${scopeOf(scope)}\` keeps its state in ${names.length} parallel ${kind} (${listed(names)}) that can disagree: hold one state value typed as a union, and derive the rest from it.`,
  };
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  const walk = (node: ts.Node): void => {
    if (isScope(node)) {
      const finding = judge(node, checker);
      if (finding !== undefined) findings.push(finding);
    }
    ts.forEachChild(node, walk);
  };
  walk(source.syntax);
  return findings;
}

export const parallelStateSignals = { name: 'parallel-state-signals', check } as const satisfies Rule;
