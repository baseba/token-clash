import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown } from '../rule.js';

function isJsonParse(call: ts.CallExpression, checker: ts.TypeChecker): boolean {
  const declaration = checker.getResolvedSignature(call)?.declaration;
  if (declaration === undefined || !ts.isMethodSignature(declaration) || !ts.isInterfaceDeclaration(declaration.parent)) return false;
  return declaration.getSourceFile().isDeclarationFile && declaration.parent.name.text === 'JSON' && ts.isIdentifier(declaration.name) && declaration.name.text === 'parse';
}

const PASSES_THROUGH = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);

function outermost(node: ts.Expression): ts.Expression {
  const parent = node.parent;
  const through =
    ts.isParenthesizedExpression(parent) ||
    ts.isSatisfiesExpression(parent) ||
    (ts.isConditionalExpression(parent) && parent.condition !== node) ||
    (ts.isBinaryExpression(parent) && PASSES_THROUGH.has(parent.operatorToken.kind));
  return through ? outermost(parent) : node;
}

const isUnknown = (type: ts.Type | undefined): boolean => type !== undefined && (type.flags & ts.TypeFlags.Unknown) !== 0;

function judge(call: ts.CallExpression, checker: ts.TypeChecker): Finding | undefined {
  if ((checker.getTypeAtLocation(call).flags & ts.TypeFlags.Any) === 0 || !isJsonParse(call, checker)) return undefined;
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
