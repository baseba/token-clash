import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown } from '../rule.js';

const isCast = (node: ts.Node): node is ts.AsExpression | ts.TypeAssertion => ts.isAsExpression(node) || ts.isTypeAssertionExpression(node);

function unwrapped(expression: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(expression) ? unwrapped(expression.expression) : expression;
}

function isDoubleCast(node: ts.Node): boolean {
  if (!isCast(node)) return false;
  const inner = unwrapped(node.expression);
  return isCast(inner) && inner.type.kind === ts.SyntaxKind.UnknownKeyword;
}

function escapeOf(node: ts.Node): Finding | undefined {
  if (node.kind === ts.SyntaxKind.AnyKeyword) {
    return { node, subject: 'any', message: 'explicit `any` turns the typecheck off: name the type, or take `unknown` and narrow it.' };
  }
  if (isDoubleCast(node)) {
    return { node, subject: 'as-unknown-as', message: `\`${shown(node)}\` casts through \`unknown\` to force a type the compiler refuses: parse or narrow the value instead.` };
  }
  if (ts.isNonNullExpression(node)) {
    return { node, subject: 'non-null', message: `\`${shown(node)}\` asserts that a value the types allow to be missing is there: narrow it, or change the type so it cannot be missing.` };
  }
  return undefined;
}

function check(source: Source): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    const finding = escapeOf(node);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const noTypeEscape = { name: 'no-type-escape', check } as const satisfies Rule;
