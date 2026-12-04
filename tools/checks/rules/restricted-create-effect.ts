import ts from 'typescript';
import { CREATE_SIGNAL, type Finding, type Rule, type Source, eachNode, isCallTo, unwrapped, valueSymbol } from '../rule.js';

const CREATE_EFFECT: ReadonlySet<string> = new Set(['createEffect']);
const EFFECT_ARM = 'effect';
const SYNCHRONOUS_CALLERS: ReadonlySet<string> = new Set(['untrack', 'flush', 'runWithOwner']);
const SYNCHRONOUS_LIBRARY_METHODS: ReadonlySet<string> = new Set([
  'every',
  'filter',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'flatMap',
  'forEach',
  'map',
  'reduce',
  'reduceRight',
  'some',
  'sort',
  'toSorted',
]);
const LIBRARY_COLLECTIONS: ReadonlySet<string> = new Set(['Array', 'ReadonlyArray', 'Map', 'ReadonlyMap', 'Set', 'ReadonlySet']);
const SHORT_CIRCUITS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);
const CONSTANTS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword]);

type Body = ts.FunctionLikeDeclaration & { body: ts.ConciseBody };

interface Suspension {
  node: ts.Node;
  resumesAfter: number;
}

interface Walk {
  checker: ts.TypeChecker;
  source: ts.SourceFile;
  writes: Map<string, string[]>;
  entered: Set<ts.Node>;
}

const hasBody = (node: ts.Node): node is Body => ts.isFunctionLike(node) && 'body' in node && node.body !== undefined;

const isFunctionLiteral = (node: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression => ts.isArrowFunction(node) || ts.isFunctionExpression(node);

function declarationsOf(identifier: ts.Identifier, checker: ts.TypeChecker): ts.Declaration[] {
  const symbol = valueSymbol(identifier, checker);
  const target = symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(symbol) : symbol;
  return target?.declarations ?? [];
}

function signalSetter(callee: ts.Expression, checker: ts.TypeChecker): string | undefined {
  if (!ts.isIdentifier(callee)) return undefined;
  const [declaration] = declarationsOf(callee, checker);
  if (declaration === undefined || !ts.isBindingElement(declaration) || !ts.isArrayBindingPattern(declaration.parent)) return undefined;
  const holder = declaration.parent.parent;
  const fromSignal = ts.isVariableDeclaration(holder) && holder.initializer !== undefined && isCallTo(unwrapped(holder.initializer), CREATE_SIGNAL);
  return fromSignal && declaration.parent.elements.indexOf(declaration) === 1 ? callee.text : undefined;
}

function implementationOf(declaration: ts.Declaration): Body | undefined {
  const initializer = ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined ? unwrapped(declaration.initializer) : declaration;
  return hasBody(initializer) && !('asteriskToken' in initializer && initializer.asteriskToken !== undefined) ? initializer : undefined;
}

function localFunction(callee: ts.Expression, walk: Walk): Body | undefined {
  if (!ts.isIdentifier(callee)) return undefined;
  const local = declarationsOf(callee, walk.checker).filter((declaration) => declaration.getSourceFile() === walk.source);
  return local.map(implementationOf).find((body) => body !== undefined);
}

function isLibraryMethod(callee: ts.Expression, checker: ts.TypeChecker): boolean {
  if (!ts.isPropertyAccessExpression(callee) || !SYNCHRONOUS_LIBRARY_METHODS.has(callee.name.text)) return false;
  const declarations = checker.getSymbolAtLocation(callee.name)?.declarations ?? [];
  const isLibrary = (declaration: ts.Declaration) =>
    declaration.getSourceFile().isDeclarationFile && ts.isInterfaceDeclaration(declaration.parent) && LIBRARY_COLLECTIONS.has(declaration.parent.name.text);
  return declarations.length > 0 && declarations.every(isLibrary);
}

function isSynchronousCaller(callee: ts.Expression, checker: ts.TypeChecker): boolean {
  if (!ts.isIdentifier(callee) || !SYNCHRONOUS_CALLERS.has(callee.text)) return false;
  const declarations = declarationsOf(callee, checker);
  const isAmbient = (declaration: ts.Declaration) => declaration.getSourceFile().isDeclarationFile || (ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Ambient) !== 0;
  return declarations.length > 0 && declarations.every(isAmbient);
}

function invokesCallbacksNow(node: ts.CallExpression | ts.NewExpression, checker: ts.TypeChecker): boolean {
  const callee = node.expression;
  if (ts.isNewExpression(node)) return ts.isIdentifier(callee) && callee.text === 'Promise';
  return isSynchronousCaller(callee, checker) || isLibraryMethod(callee, checker);
}

function isConditional(node: ts.Node, parent: ts.Node): boolean {
  const guarded = ts.isIfStatement(parent) || ts.isSwitchStatement(parent) || ts.isWhileStatement(parent) || ts.isForInStatement(parent) || ts.isForOfStatement(parent);
  if (guarded) return parent.expression !== node;
  if (ts.isForStatement(parent)) return parent.initializer !== node;
  if (ts.isCatchClause(parent)) return true;
  if (ts.isConditionalExpression(parent)) return parent.condition !== node;
  return ts.isBinaryExpression(parent) && parent.right === node && SHORT_CIRCUITS.has(parent.operatorToken.kind);
}

function suspensionsOf(body: Body): Suspension[] {
  if ((ts.getCombinedModifierFlags(body) & ts.ModifierFlags.Async) === 0) return [];
  const suspensions: Suspension[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    const operand = ts.isAwaitExpression(node) ? node.expression : ts.isForOfStatement(node) && node.awaitModifier !== undefined ? node.expression : undefined;
    if (operand !== undefined) suspensions.push({ node, resumesAfter: operand.getEnd() });
    ts.forEachChild(node, visit);
  };
  visit(body.body);
  return suspensions;
}

const contains = (outer: ts.Node, inner: ts.Node): boolean => outer.getStart() <= inner.getStart() && inner.getEnd() <= outer.getEnd();

function suspendsBefore(suspension: Suspension, call: ts.Node, body: Body): boolean {
  if (suspension.resumesAfter >= call.getEnd()) return false;
  for (let current = suspension.node; current !== body.body; current = current.parent) if (isConditional(current, current.parent) && !contains(current, call)) return false;
  return true;
}

function record(setter: string, via: string[], walk: Walk): void {
  if (!walk.writes.has(setter)) walk.writes.set(setter, via);
}

function scanOnce(body: Body, via: string[], walk: Walk): void {
  if (walk.entered.has(body)) return;
  walk.entered.add(body);
  scan(body, via, walk);
}

function enter(target: ts.Expression, via: string[], walk: Walk): void {
  const callee = unwrapped(target);
  const setter = signalSetter(callee, walk.checker);
  if (setter !== undefined) return record(setter, via, walk);
  if (hasBody(callee) && isFunctionLiteral(callee)) return scanOnce(callee, via, walk);
  const helper = localFunction(callee, walk);
  if (helper !== undefined && ts.isIdentifier(callee)) scanOnce(helper, [...via, callee.text], walk);
}

function scan(body: Body, via: string[], walk: Walk): void {
  const suspensions = suspensionsOf(body);
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    const invocation = ts.isCallExpression(node) || ts.isNewExpression(node);
    if (invocation && !suspensions.some((suspension) => suspendsBefore(suspension, node, body))) {
      if (ts.isCallExpression(node)) enter(node.expression, via, walk);
      if (invokesCallbacksNow(node, walk.checker)) node.arguments?.forEach((argument) => enter(argument, via, walk));
    }
    ts.forEachChild(node, visit);
  };
  visit(body.body);
}

function enterEffectArgument(argument: ts.Expression, walk: Walk): void {
  const inner = unwrapped(argument);
  if (!ts.isObjectLiteralExpression(inner)) return enter(inner, [], walk);
  for (const property of inner.properties.filter((member) => member.name !== undefined && ts.isIdentifier(member.name) && member.name.text === EFFECT_ARM)) {
    if (hasBody(property)) scanOnce(property, [], walk);
    else if (ts.isShorthandPropertyAssignment(property)) enter(property.name, [], walk);
    else if (ts.isPropertyAssignment(property)) enter(property.initializer, [], walk);
  }
}

function isConstant(body: ts.ConciseBody): boolean {
  if (ts.isBlock(body)) {
    const [only, ...rest] = body.statements;
    if (only === undefined) return true;
    return rest.length === 0 && ts.isReturnStatement(only) && (only.expression === undefined || isConstant(only.expression));
  }
  const expression = unwrapped(body);
  if (ts.isVoidExpression(expression)) return ts.isLiteralExpression(unwrapped(expression.expression));
  return ts.isLiteralExpression(expression) || CONSTANTS.has(expression.kind) || (ts.isIdentifier(expression) && expression.text === 'undefined');
}

function isMountHack(call: ts.CallExpression): boolean {
  const [compute] = call.arguments;
  if (compute === undefined) return false;
  const inner = unwrapped(compute);
  return isFunctionLiteral(inner) && inner.parameters.length === 0 && isConstant(inner.body);
}

function judge(call: ts.CallExpression, source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  if (isMountHack(call)) {
    findings.push({
      node: call,
      subject: 'mount-hack',
      message: '`createEffect` with a constant compute tracks nothing and only runs once after mount: use `onSettled`, which says so and may return its cleanup.',
    });
  }
  const walk: Walk = { checker, source: source.syntax, writes: new Map(), entered: new Set() };
  call.arguments.forEach((argument) => enterEffectArgument(argument, walk));
  for (const [setter, via] of walk.writes) {
    const path = via.length === 0 ? '' : ` through ${via.map((name) => `\`${name}\``).join(' → ')}`;
    findings.push({
      node: call,
      subject: `writes(${setter})`,
      message: `\`createEffect\` calls the signal setter \`${setter}\` synchronously${path}, which hides derived state: derive the value with \`createMemo\`, or set it from the event that changes it.`,
    });
  }
  return findings;
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    if (isCallTo(node, CREATE_EFFECT)) findings.push(...judge(node, source, checker));
  });
  return findings;
}

export const restrictedCreateEffect = { name: 'restricted-create-effect', check } as const satisfies Rule;
