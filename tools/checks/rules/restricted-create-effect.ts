import ts from 'typescript';
import { CREATE_SIGNAL, type Finding, type Rule, type Source, eachNode, isCallTo, unwrapped } from '../rule.js';

const CREATE_EFFECT: ReadonlySet<string> = new Set(['createEffect']);
const SYNCHRONOUS_CALLERS: ReadonlySet<string> = new Set(['untrack', 'flush']);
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
const CONSTANTS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword]);

type Body = ts.FunctionLikeDeclaration & { body: ts.ConciseBody };

interface Walk {
  checker: ts.TypeChecker;
  source: ts.SourceFile;
  writes: Map<string, string[]>;
  entered: Set<ts.Node>;
}

const hasBody = (node: ts.Node): node is Body => ts.isFunctionLike(node) && 'body' in node && node.body !== undefined;

const isFunctionLiteral = (node: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression => ts.isArrowFunction(node) || ts.isFunctionExpression(node);

function declarationOf(identifier: ts.Identifier, checker: ts.TypeChecker): ts.Declaration | undefined {
  const symbol = checker.getSymbolAtLocation(identifier);
  const target = symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(symbol) : symbol;
  return target?.declarations?.[0];
}

function signalSetter(callee: ts.Expression, checker: ts.TypeChecker): string | undefined {
  if (!ts.isIdentifier(callee)) return undefined;
  const declaration = declarationOf(callee, checker);
  if (declaration === undefined || !ts.isBindingElement(declaration) || !ts.isArrayBindingPattern(declaration.parent)) return undefined;
  const holder = declaration.parent.parent;
  const fromSignal = ts.isVariableDeclaration(holder) && holder.initializer !== undefined && isCallTo(unwrapped(holder.initializer), CREATE_SIGNAL);
  return fromSignal && declaration.parent.elements.indexOf(declaration) === 1 ? callee.text : undefined;
}

function localFunction(callee: ts.Expression, walk: Walk): Body | undefined {
  if (!ts.isIdentifier(callee)) return undefined;
  const declaration = declarationOf(callee, walk.checker);
  if (declaration === undefined || declaration.getSourceFile() !== walk.source) return undefined;
  if (hasBody(declaration)) return declaration;
  const initializer = ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined ? unwrapped(declaration.initializer) : undefined;
  return initializer !== undefined && hasBody(initializer) ? initializer : undefined;
}

function isLibraryMethod(callee: ts.Expression, checker: ts.TypeChecker): boolean {
  if (!ts.isPropertyAccessExpression(callee) || !SYNCHRONOUS_LIBRARY_METHODS.has(callee.name.text)) return false;
  const declarations = checker.getSymbolAtLocation(callee.name)?.declarations ?? [];
  const isLibrary = (declaration: ts.Declaration) =>
    declaration.getSourceFile().isDeclarationFile && ts.isInterfaceDeclaration(declaration.parent) && LIBRARY_COLLECTIONS.has(declaration.parent.name.text);
  return declarations.length > 0 && declarations.every(isLibrary);
}

function invokesCallbacksNow(callee: ts.Expression, checker: ts.TypeChecker): boolean {
  return (ts.isIdentifier(callee) && SYNCHRONOUS_CALLERS.has(callee.text)) || isLibraryMethod(callee, checker);
}

function suspensionPoint(body: Body): number {
  if ((ts.getCombinedModifierFlags(body) & ts.ModifierFlags.Async) === 0) return Infinity;
  let point = Infinity;
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isAwaitExpression(node)) point = Math.min(point, node.expression.getEnd());
    if (ts.isForOfStatement(node) && node.awaitModifier !== undefined) point = Math.min(point, node.expression.getEnd());
    ts.forEachChild(node, visit);
  };
  visit(body.body);
  return point;
}

function record(setter: string, via: string[], walk: Walk): void {
  if (!walk.writes.has(setter)) walk.writes.set(setter, via);
}

function enter(target: ts.Expression, via: string[], walk: Walk): void {
  const callee = unwrapped(target);
  const setter = signalSetter(callee, walk.checker);
  if (setter !== undefined) return record(setter, via, walk);
  const literal = hasBody(callee) && isFunctionLiteral(callee) ? callee : undefined;
  const helper = literal ?? localFunction(callee, walk);
  if (helper === undefined || walk.entered.has(helper)) return;
  walk.entered.add(helper);
  scan(helper, literal === undefined && ts.isIdentifier(callee) ? [...via, callee.text] : via, walk);
}

function scan(body: Body, via: string[], walk: Walk): void {
  const suspended = suspensionPoint(body);
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isCallExpression(node) && node.getEnd() <= suspended) {
      enter(node.expression, via, walk);
      if (invokesCallbacksNow(node.expression, walk.checker)) node.arguments.forEach((argument) => enter(argument, via, walk));
    }
    ts.forEachChild(node, visit);
  };
  visit(body.body);
}

function effectBodies(call: ts.CallExpression, walk: Walk): Body[] {
  return call.arguments.flatMap((argument): Body[] => {
    const inner = unwrapped(argument);
    if (hasBody(inner) && isFunctionLiteral(inner)) return [inner];
    if (!ts.isObjectLiteralExpression(inner)) {
      const helper = localFunction(inner, walk);
      return helper === undefined ? [] : [helper];
    }
    return inner.properties.flatMap((property): Body[] => {
      if (hasBody(property)) return [property];
      const value = ts.isPropertyAssignment(property) ? unwrapped(property.initializer) : undefined;
      return value !== undefined && hasBody(value) && isFunctionLiteral(value) ? [value] : [];
    });
  });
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
  for (const body of effectBodies(call, walk)) {
    walk.entered.add(body);
    scan(body, [], walk);
  }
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
