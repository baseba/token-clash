import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, isCallTo, unwrapped, valueSymbol } from '../rule.js';

const TIMERS: ReadonlySet<string> = new Set(['setTimeout', 'setInterval']);
const CLEARS: ReadonlySet<string> = new Set(['clearTimeout', 'clearInterval']);
const GLOBALS: ReadonlySet<string> = new Set(['globalThis', 'window', 'self']);
const HANDLE_METHODS: ReadonlySet<string> = new Set(['unref', 'ref', 'refresh']);
const FALLBACKS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken]);
const PROMISE_TIMERS: ReadonlySet<string> = new Set(['timers/promises', 'node:timers/promises']);
const STORES: ReadonlySet<string> = new Set(['add', 'push', 'unshift', 'set', 'splice']);
const LOOKUPS: ReadonlySet<string> = new Set(['delete', 'has', 'includes', 'indexOf']);
const READS: ReadonlySet<string> = new Set(['get', 'at', 'pop', 'shift', 'find', 'findLast']);
const ASSIGNMENTS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.EqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken, ts.SyntaxKind.BarBarEqualsToken]);

type Use = { kind: 'discarded' } | { kind: 'released' } | { kind: 'stored'; into: ts.Symbol } | { kind: 'unknown' };

type Identity = ts.Node | ts.Symbol;

type References = Map<Identity, ts.Node[]>;

const identitiesOf = (symbol: ts.Symbol): Identity[] => (symbol.declarations !== undefined && symbol.declarations.length > 0 ? symbol.declarations : [symbol]);

function isPromiseTimer(callee: ts.Identifier, checker: ts.TypeChecker): boolean {
  const declaration = checker.getSymbolAtLocation(callee)?.declarations?.[0];
  if (declaration === undefined || !ts.isImportSpecifier(declaration)) return false;
  const module = declaration.parent.parent.parent.moduleSpecifier;
  return ts.isStringLiteral(module) && PROMISE_TIMERS.has(module.text);
}

function timerName(call: ts.CallExpression, checker: ts.TypeChecker): string | undefined {
  const callee = unwrapped(call.expression);
  if (ts.isIdentifier(callee) && TIMERS.has(callee.text)) return isPromiseTimer(callee, checker) ? undefined : callee.text;
  const global = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && GLOBALS.has(callee.expression.text);
  return global && TIMERS.has(callee.name.text) ? callee.name.text : undefined;
}

const isClear = (node: ts.Node): boolean => isCallTo(node, CLEARS);

const isClearReference = (node: ts.Node): boolean => ts.isIdentifier(node) && CLEARS.has(node.text);

function containsClear(root: ts.Node): boolean {
  let found = false;
  eachNode(root, (node) => {
    found ||= isClear(node);
  });
  return found;
}

type Wrapper = ts.ParenthesizedExpression | ts.AsExpression | ts.NonNullExpression | ts.SatisfiesExpression | ts.TypeAssertion;

const isTransparent = (node: ts.Node): node is Wrapper =>
  ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node);

function carrier(node: ts.Expression): ts.Expression {
  const parent = node.parent;
  if (isTransparent(parent)) return carrier(parent);
  if (ts.isConditionalExpression(parent) && parent.condition !== node) return carrier(parent);
  if (ts.isBinaryExpression(parent) && FALLBACKS.has(parent.operatorToken.kind)) return carrier(parent);
  if (ts.isBinaryExpression(parent) && parent.right === node && parent.operatorToken.kind === ts.SyntaxKind.CommaToken) return carrier(parent);
  if (ts.isBinaryExpression(parent) && parent.right === node && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return carrier(parent);
  const handleMethod = ts.isPropertyAccessExpression(parent) && parent.expression === node && HANDLE_METHODS.has(parent.name.text);
  if (handleMethod && ts.isCallExpression(parent.parent) && parent.parent.expression === parent) return carrier(parent.parent);
  return node;
}

function rootSymbol(node: ts.Node, checker: ts.TypeChecker): ts.Symbol | undefined {
  if (isTransparent(node)) return rootSymbol(node.expression, checker);
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return checker.getSymbolAtLocation(node);
  if (ts.isPropertyAccessExpression(node)) return checker.getSymbolAtLocation(node.name);
  if (ts.isElementAccessExpression(node)) return rootSymbol(node.expression, checker);
  return undefined;
}

function storedIn(target: ts.Node, checker: ts.TypeChecker): Use {
  const symbol = rootSymbol(target, checker);
  return symbol === undefined ? { kind: 'unknown' } : { kind: 'stored', into: symbol };
}

function containingFunction(node: ts.Node): ts.SignatureDeclaration | undefined {
  for (let current = node.parent; current !== undefined; current = current.parent) if (ts.isFunctionLike(current)) return current;
  return undefined;
}

function returnsIntoVoid(returned: ts.Node, checker: ts.TypeChecker): boolean {
  const owner = ts.isArrowFunction(returned) ? returned : containingFunction(returned);
  if (owner === undefined || !(ts.isArrowFunction(owner) || ts.isFunctionExpression(owner))) return false;
  const contextual = checker.getContextualType(owner);
  const members = contextual === undefined ? [] : contextual.isUnion() ? contextual.types : [contextual];
  const signatures = members.flatMap((member) => member.getCallSignatures());
  return signatures.length > 0 && signatures.every((signature) => (signature.getReturnType().flags & ts.TypeFlags.Void) !== 0);
}

function useOf(handle: ts.Expression, checker: ts.TypeChecker): Use {
  const outer = carrier(handle);
  const parent = outer.parent;
  if (ts.isExpressionStatement(parent) || ts.isVoidExpression(parent)) return { kind: 'discarded' };
  if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.CommaToken && parent.left === outer) return { kind: 'discarded' };
  if (ts.isReturnStatement(parent) || (ts.isArrowFunction(parent) && parent.body === outer)) return returnsIntoVoid(parent, checker) ? { kind: 'discarded' } : { kind: 'released' };
  if ((ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent)) && parent.initializer === outer) return storedIn(parent.name, checker);
  if (ts.isBinaryExpression(parent) && parent.right === outer && ASSIGNMENTS.has(parent.operatorToken.kind)) return storedIn(parent.left, checker);
  if ((ts.isPropertyAssignment(parent) && parent.initializer === outer) || ts.isShorthandPropertyAssignment(parent) || ts.isArrayLiteralExpression(parent) || ts.isSpreadElement(parent)) return { kind: 'released' };
  const argument = (ts.isCallExpression(parent) || ts.isNewExpression(parent)) && (parent.arguments?.includes(outer) ?? false);
  if (!argument) return { kind: 'unknown' };
  const method = ts.isPropertyAccessExpression(parent.expression) ? parent.expression : undefined;
  if (method === undefined || isClear(parent)) return { kind: 'released' };
  if (STORES.has(method.name.text)) return storedIn(method.expression, checker);
  return LOOKUPS.has(method.name.text) ? { kind: 'unknown' } : { kind: 'released' };
}

function readOut(reference: ts.Expression): ts.Expression {
  const parent = reference.parent;
  if (ts.isElementAccessExpression(parent) && parent.expression === reference) return parent;
  if (!ts.isPropertyAccessExpression(parent) || parent.expression !== reference || !READS.has(parent.name.text)) return reference;
  return ts.isCallExpression(parent.parent) && parent.parent.expression === parent ? parent.parent : reference;
}

function clearedWhere(reference: ts.Node): boolean {
  for (let node = reference; !ts.isSourceFile(node.parent); node = node.parent) {
    const parent = node.parent;
    if (ts.isCallExpression(parent) && isClear(parent) && parent.arguments.some((argument) => argument === node)) return true;
    const clearsEach = (argument: ts.Expression) => isClearReference(argument) || (ts.isFunctionLike(argument) && containsClear(argument));
    if (ts.isCallExpression(parent) && parent.expression === node && parent.arguments.some(clearsEach)) return true;
    if (ts.isForOfStatement(parent) && parent.expression === node && containsClear(parent.statement)) return true;
    if (ts.isBlock(parent) || ts.isFunctionLike(parent)) return false;
  }
  return false;
}

function referencesIn(source: ts.SourceFile, checker: ts.TypeChecker): References {
  const references: References = new Map();
  eachNode(source, (node) => {
    if (!ts.isIdentifier(node) && !ts.isPrivateIdentifier(node)) return;
    const symbol = valueSymbol(node, checker);
    if (symbol === undefined) return;
    const holder = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node;
    for (const identity of identitiesOf(symbol)) {
      const known = references.get(identity);
      if (known === undefined) references.set(identity, [holder]);
      else known.push(holder);
    }
  });
  return references;
}

function isCleared(symbol: ts.Symbol, references: References, checker: ts.TypeChecker, seen = new Set<Identity>()): boolean {
  const fresh = identitiesOf(symbol).filter((identity) => !seen.has(identity));
  fresh.forEach((identity) => seen.add(identity));
  return fresh.flatMap((identity) => references.get(identity) ?? []).some((reference) => {
    if (clearedWhere(reference)) return true;
    if (!ts.isExpression(reference)) return false;
    const use = useOf(readOut(reference), checker);
    return use.kind === 'released' || (use.kind === 'stored' && isCleared(use.into, references, checker, seen));
  });
}

function isZeroDelay(call: ts.CallExpression, checker: ts.TypeChecker): boolean {
  if (call.arguments.slice(0, 2).some(ts.isSpreadElement)) return false;
  const delay = call.arguments[1];
  if (delay === undefined) return true;
  const type = checker.getTypeAtLocation(delay);
  return (type.flags & ts.TypeFlags.Undefined) !== 0 || (type.isNumberLiteral() && type.value === 0);
}

function judge(call: ts.CallExpression, name: string, checker: ts.TypeChecker, references: () => References): Finding | undefined {
  const clear = name === 'setTimeout' ? 'clearTimeout' : 'clearInterval';
  if (isZeroDelay(call, checker)) {
    return {
      node: call,
      subject: `zero-delay(${name})`,
      message: `\`${name}(…)\` with no delay only waits for a later tick to paper over an ordering problem: do the work now, or run it from the event or hook it waits for (\`onSettled\`, a \`ref\`, the handler).`,
    };
  }
  const use = useOf(call, checker);
  if (use.kind === 'discarded') {
    return {
      node: call,
      subject: `discarded(${name})`,
      message: `\`${name}(…)\` drops its handle, so nothing can cancel it when its owner goes away: keep the handle and \`${clear}\` it on cleanup (\`onCleanup\`, \`onModuleDestroy\`, or the cleanup an effect returns).`,
    };
  }
  if (use.kind !== 'stored' || isCleared(use.into, references(), checker)) return undefined;
  return {
    node: call,
    subject: `uncleared(${name})`,
    message: `\`${name}(…)\` keeps its handle in \`${use.into.name}\`, but nothing in this file clears it: \`${clear}\` it on cleanup (\`onCleanup\`, \`onModuleDestroy\`, or the cleanup an effect returns).`,
  };
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  let references: References | undefined;
  const lazyReferences = () => (references ??= referencesIn(source.syntax, checker));
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    if (!ts.isCallExpression(node)) return;
    const name = timerName(node, checker);
    if (name === undefined) return;
    const finding = judge(node, name, checker, lazyReferences);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const noRawTimers = { name: 'no-raw-timers', check } as const satisfies Rule;
