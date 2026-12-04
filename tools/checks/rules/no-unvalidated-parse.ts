import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown } from '../rule.js';

const isJsonParse = (node: ts.CallExpression): boolean =>
  ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'JSON' && node.expression.name.text === 'parse';

function outermost(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node.parent) ? outermost(node.parent) : node;
}

const isUnknown = (type: ts.Type | undefined): boolean => type !== undefined && (type.flags & ts.TypeFlags.Unknown) !== 0;

function judge(call: ts.CallExpression, checker: ts.TypeChecker): Finding | undefined {
  if (!isJsonParse(call) || (checker.getTypeAtLocation(call).flags & ts.TypeFlags.Any) === 0) return undefined;
  const result = outermost(call);
  if (ts.isExpressionStatement(result.parent) || ts.isVoidExpression(result.parent)) return undefined;
  if (isUnknown(checker.getContextualType(result))) return undefined;
  return {
    node: call,
    subject: 'JSON.parse',
    message: `\`${shown(call)}\` returns \`any\` and its result is used unchecked: hand it to something that takes \`unknown\`, such as a Zod schema's \`.parse\` or a type guard, or store it as \`unknown\` and narrow it.`,
  };
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    if (!ts.isCallExpression(node)) return;
    const finding = judge(node, checker);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const noUnvalidatedParse = { name: 'no-unvalidated-parse', check } as const satisfies Rule;
