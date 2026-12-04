import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown, unwrapped } from '../rule.js';
import { isMissing } from '../typing.js';

function membersOf(checker: ts.TypeChecker, type: ts.Type): ts.Type[] {
  return (type.isUnion() ? type.types : [type]).flatMap((member) => {
    const constraint = (member.flags & ts.TypeFlags.TypeParameter) !== 0 ? checker.getBaseConstraintOfType(member) : member;
    if (constraint === undefined || constraint === member) return [member];
    return membersOf(checker, constraint);
  });
}

function isThenable(checker: ts.TypeChecker, expression: ts.Expression): boolean {
  return membersOf(checker, checker.getTypeAtLocation(expression)).some((member) => {
    if (isMissing(member) || (member.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) return false;
    const then = member.getProperty('then');
    return then !== undefined && checker.getTypeOfSymbolAtLocation(then, expression).getCallSignatures().length > 0;
  });
}

function isHandler(argument: ts.Expression | undefined, checker: ts.TypeChecker): boolean {
  if (argument === undefined || ts.isSpreadElement(argument)) return false;
  return !membersOf(checker, checker.getTypeAtLocation(argument)).some(isMissing);
}

function isHandled(expression: ts.Expression, checker: ts.TypeChecker): boolean {
  if (!ts.isCallExpression(expression) || !ts.isPropertyAccessExpression(expression.expression)) return false;
  const method = expression.expression.name.text;
  if (method === 'catch') return isHandler(expression.arguments[0], checker);
  if (method === 'then') return isHandler(expression.arguments[1], checker);
  return method === 'finally' && isHandled(unwrapped(expression.expression.expression), checker);
}

const EITHER_SIDE = new Set([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.CommaToken]);

const isAssignment = (expression: ts.Expression): boolean =>
  ts.isBinaryExpression(expression) && expression.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && expression.operatorToken.kind <= ts.SyntaxKind.LastAssignment;

function floating(candidate: ts.Expression, checker: ts.TypeChecker): ts.Expression | undefined {
  const expression = unwrapped(candidate);
  if (ts.isVoidExpression(expression) || ts.isAwaitExpression(expression) || isAssignment(expression) || isHandled(expression, checker)) return undefined;
  if (ts.isConditionalExpression(expression)) return floating(expression.whenTrue, checker) ?? floating(expression.whenFalse, checker);
  if (ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return floating(expression.right, checker);
  if (ts.isBinaryExpression(expression) && EITHER_SIDE.has(expression.operatorToken.kind)) return floating(expression.left, checker) ?? floating(expression.right, checker);
  return isThenable(checker, expression) ? expression : undefined;
}

function calleeName(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text;
  if (expression.kind === ts.SyntaxKind.ThisKeyword) return 'this';
  if (ts.isParenthesizedExpression(expression) || ts.isNonNullExpression(expression)) return calleeName(expression.expression);
  const left = ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression) || ts.isCallExpression(expression) ? calleeName(expression.expression) : undefined;
  if (left === undefined) return undefined;
  if (ts.isPropertyAccessExpression(expression)) return `${left}.${expression.name.text}`;
  return ts.isElementAccessExpression(expression) ? `${left}[]` : `${left}()`;
}

function returnsVoid(arrow: ts.ArrowFunction, checker: ts.TypeChecker): boolean {
  const contextual = checker.getContextualType(arrow);
  const signatures = contextual === undefined ? [] : membersOf(checker, contextual).flatMap((member) => member.getCallSignatures());
  return signatures.length > 0 && signatures.every((signature) => (signature.getReturnType().flags & ts.TypeFlags.Void) !== 0);
}

const isAsync = (arrow: ts.ArrowFunction): boolean => (ts.getCombinedModifierFlags(arrow) & ts.ModifierFlags.Async) !== 0;

const isFinallyCallback = (arrow: ts.ArrowFunction): boolean =>
  ts.isCallExpression(arrow.parent) && ts.isPropertyAccessExpression(arrow.parent.expression) && arrow.parent.expression.name.text === 'finally';

function discarded(node: ts.Node, checker: ts.TypeChecker): ts.Expression | undefined {
  if (ts.isExpressionStatement(node)) return node.expression;
  if (!ts.isArrowFunction(node) || ts.isBlock(node.body) || isAsync(node) || isFinallyCallback(node)) return undefined;
  return returnsVoid(node, checker) ? node.body : undefined;
}

function judge(node: ts.Node, checker: ts.TypeChecker): Finding | undefined {
  const value = discarded(node, checker);
  const expression = value === undefined ? undefined : floating(value, checker);
  if (value === undefined || expression === undefined) return undefined;
  const name = calleeName(ts.isCallExpression(expression) ? expression.expression : expression);
  return {
    node: value,
    subject: name === undefined ? 'floating' : `floating(${name})`,
    message: `\`${shown(expression)}\` starts a promise that nobody awaits or catches, so its rejection goes unhandled: \`await\` it, end it in \`.catch(...)\`, or mark it fire-and-forget with \`void\`.`,
  };
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    const finding = judge(node, checker);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const noFloatingPromises = { name: 'no-floating-promises', check } as const satisfies Rule;
