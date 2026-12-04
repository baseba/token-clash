import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown } from '../rule.js';

function isJsonParse(call: ts.CallExpression, checker: ts.TypeChecker): boolean {
  const declaration = checker.getResolvedSignature(call)?.declaration;
  if (declaration === undefined || !ts.isMethodSignature(declaration) || !ts.isInterfaceDeclaration(declaration.parent)) return false;
  return declaration.getSourceFile().isDeclarationFile && declaration.parent.name.text === 'JSON' && ts.isIdentifier(declaration.name) && declaration.name.text === 'parse';
}

function outermost(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node.parent) || ts.isSatisfiesExpression(node.parent) ? outermost(node.parent) : node;
}

function parameterType(call: ts.CallExpression | ts.NewExpression, argument: ts.Expression, checker: ts.TypeChecker): ts.Type | undefined {
  const signature = checker.getResolvedSignature(call);
  const index = call.arguments?.indexOf(argument) ?? -1;
  if (signature === undefined || index === -1) return undefined;
  const last = signature.parameters.at(-1);
  const declaration = last?.valueDeclaration;
  const rest = declaration !== undefined && ts.isParameter(declaration) && declaration.dotDotDotToken !== undefined && index >= signature.parameters.length - 1;
  const parameter = rest ? last : signature.parameters.at(index);
  if (parameter === undefined) return undefined;
  const type = checker.getTypeOfSymbol(parameter);
  return rest ? checker.getIndexInfoOfType(type, ts.IndexKind.Number)?.type : type;
}

function landingType(result: ts.Expression, checker: ts.TypeChecker): ts.Type | undefined {
  const parent = result.parent;
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    if (parent.arguments?.includes(result) === true) return parameterType(parent, result, checker);
  }
  return checker.getContextualType(result);
}

const isUnknown = (type: ts.Type | undefined): boolean => type !== undefined && (type.flags & ts.TypeFlags.Unknown) !== 0;

function judge(call: ts.CallExpression, checker: ts.TypeChecker): Finding | undefined {
  if ((checker.getTypeAtLocation(call).flags & ts.TypeFlags.Any) === 0 || !isJsonParse(call, checker)) return undefined;
  const result = outermost(call);
  if (ts.isExpressionStatement(result.parent) || ts.isVoidExpression(result.parent)) return undefined;
  if (isUnknown(landingType(result, checker))) return undefined;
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
