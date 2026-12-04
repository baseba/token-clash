import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown, unwrapped } from '../rule.js';

const isCast = (node: ts.Node): node is ts.AsExpression | ts.TypeAssertion => ts.isAsExpression(node) || ts.isTypeAssertionExpression(node);

function isDoubleCast(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (!isCast(node)) return false;
  const inner = unwrapped(node.expression);
  return isCast(inner) && (checker.getTypeFromTypeNode(inner.type).flags & ts.TypeFlags.Unknown) !== 0;
}

function escapeOf(node: ts.Node, checker: ts.TypeChecker): Finding | undefined {
  if (node.kind === ts.SyntaxKind.AnyKeyword) {
    return { node, subject: 'any', message: 'explicit `any` turns the typecheck off: name the type, or take `unknown` and narrow it.' };
  }
  if (isDoubleCast(node, checker)) {
    return { node, subject: 'as-unknown-as', message: `\`${shown(node)}\` casts through \`unknown\` to force a type the compiler refuses: parse or narrow the value instead.` };
  }
  if (ts.isNonNullExpression(node)) {
    return { node, subject: 'non-null', message: `\`${shown(node)}\` asserts that a value the types allow to be missing is there: narrow it, or change the type so it cannot be missing.` };
  }
  return undefined;
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    const finding = escapeOf(node, checker);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const noTypeEscape = { name: 'no-type-escape', check } as const satisfies Rule;
