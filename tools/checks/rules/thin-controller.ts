import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, shown } from '../rule.js';

const CONTROLLER = /^src\/.+\.controller\.ts$/;
const INNER_LAYER = /(^|\/)(domain|infrastructure)\//;
const USE_CASES = /^src\/[^/]+\/application\//;

function bringsValues(clause: ts.ImportClause | undefined): boolean {
  if (clause === undefined) return true;
  if (clause.isTypeOnly) return false;
  if (clause.name !== undefined) return true;
  const bindings = clause.namedBindings;
  if (bindings === undefined || ts.isNamespaceImport(bindings)) return true;
  return bindings.elements.some((element) => !element.isTypeOnly);
}

function innerImport(statement: ts.ImportDeclaration): Finding | undefined {
  if (!ts.isStringLiteral(statement.moduleSpecifier)) return undefined;
  const specifier = statement.moduleSpecifier.text;
  if (!INNER_LAYER.test(specifier) || !bringsValues(statement.importClause)) return undefined;
  return {
    node: statement,
    subject: `import(${specifier})`,
    message: `the controller imports values from \`${specifier}\`: a controller calls one use case of \`application/\`, and the use case calls the domain. A type is fine with \`import type\`.`,
  };
}

const thrown = (statement: ts.ThrowStatement): Finding => ({
  node: statement,
  subject: 'throw',
  message: 'the controller throws: the rule behind the error belongs to the domain or its use case, which throws a `DomainError` that `platform/http/` turns into the response.',
});

const isController = (holder: ts.ClassDeclaration): boolean =>
  (ts.getDecorators(holder) ?? []).some((decorator) => {
    const call = decorator.expression;
    return ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === 'Controller';
  });

function declaredIn(type: ts.Type): string[] {
  const symbols = [type.aliasSymbol, type.getSymbol()].filter((symbol) => symbol !== undefined);
  return symbols.flatMap((symbol) => symbol.declarations ?? []).map((declaration) => declaration.getSourceFile().fileName);
}

function foreignDependency(parameter: ts.ParameterDeclaration, root: string, checker: ts.TypeChecker): Finding | undefined {
  const files = declaredIn(checker.getNonNullableType(checker.getTypeAtLocation(parameter)));
  if (files.some((file) => file.startsWith(root) && USE_CASES.test(file.slice(root.length)))) return undefined;
  const name = shown(parameter.type ?? parameter.name).replaceAll(' ', '');
  return {
    node: parameter,
    subject: `inject(${name})`,
    message: `the controller injects \`${name}\`, which is not a use case of an \`application/\` folder: the controller reads the request and calls a use case, and the use case talks to everything else.`,
  };
}

function dependencies(holder: ts.ClassDeclaration, root: string, checker: ts.TypeChecker): (Finding | undefined)[] {
  const constructor = holder.members.find((member): member is ts.ConstructorDeclaration => ts.isConstructorDeclaration(member) && member.body !== undefined);
  return (constructor?.parameters ?? []).map((parameter) => foreignDependency(parameter, root, checker));
}

function judge(node: ts.Node, root: string, checker: ts.TypeChecker): (Finding | undefined)[] {
  if (ts.isImportDeclaration(node)) return [innerImport(node)];
  if (ts.isThrowStatement(node)) return [thrown(node)];
  if (ts.isClassDeclaration(node) && isController(node)) return dependencies(node, root, checker);
  return [];
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  if (!CONTROLLER.test(source.path)) return [];
  const root = source.syntax.fileName.slice(0, -source.path.length);
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    findings.push(...judge(node, root, checker).filter((finding): finding is Finding => finding !== undefined));
  });
  return findings;
}

export const thinController = { name: 'thin-controller', check } as const satisfies Rule;
