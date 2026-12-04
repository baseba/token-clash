import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown, unwrapped } from '../rule.js';
import { isMissing } from '../typing.js';

function isThenable(checker: ts.TypeChecker, type: ts.Type, node: ts.Node): boolean {
  return (type.isUnion() ? type.types : [type]).some((member) => {
    if (isMissing(member) || (member.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) return false;
    const then = member.getProperty('then');
    return then !== undefined && checker.getTypeOfSymbolAtLocation(then, node).getCallSignatures().length > 0;
  });
}

const methodOf = (expression: ts.Expression): string | undefined =>
  ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression) ? expression.expression.name.text : undefined;

function isHandled(expression: ts.Expression): boolean {
  if (!ts.isCallExpression(expression)) return false;
  const method = methodOf(expression);
  if ((method === 'catch' && expression.arguments.length >= 1) || (method === 'then' && expression.arguments.length >= 2)) return true;
  return method === 'finally' && ts.isPropertyAccessExpression(expression.expression) && isHandled(unwrapped(expression.expression.expression));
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

const isAssignment = (expression: ts.Expression): boolean =>
  ts.isBinaryExpression(expression) && expression.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && expression.operatorToken.kind <= ts.SyntaxKind.LastAssignment;

function judge(statement: ts.ExpressionStatement, checker: ts.TypeChecker): Finding | undefined {
  const expression = unwrapped(statement.expression);
  if (ts.isVoidExpression(expression) || ts.isAwaitExpression(expression) || isAssignment(expression) || isHandled(expression)) return undefined;
  if (!isThenable(checker, checker.getTypeAtLocation(expression), expression)) return undefined;
  const name = calleeName(ts.isCallExpression(expression) ? expression.expression : expression);
  return {
    node: statement,
    subject: name === undefined ? 'floating' : `floating(${name})`,
    message: `\`${shown(expression)}\` starts a promise that nobody awaits or catches, so its rejection goes unhandled: \`await\` it, end it in \`.catch(...)\`, or mark it fire-and-forget with \`void\`.`,
  };
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    if (!ts.isExpressionStatement(node)) return;
    const finding = judge(node, checker);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const noFloatingPromises = { name: 'no-floating-promises', check } as const satisfies Rule;
