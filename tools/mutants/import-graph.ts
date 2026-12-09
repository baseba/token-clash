import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';

const SPEC = /\.spec\.ts$/;

export const hasRuntimeCode = (source: string): boolean =>
  ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, moduleDetection: ts.ModuleDetectionKind.Force } }).outputText.replace(/^export \{\};$/m, '').trim() !== '';

function loadsAtRuntime(clause: ts.ImportClause | undefined): boolean {
  if (clause === undefined) return true;
  if (clause.isTypeOnly) return false;
  const bindings = clause.namedBindings;
  if (clause.name !== undefined || bindings === undefined || ts.isNamespaceImport(bindings)) return true;
  return bindings.elements.length === 0 || bindings.elements.some((element) => !element.isTypeOnly);
}

function runtimeImports(path: string, text: string): string[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && loadsAtRuntime(node.importClause) && ts.isStringLiteral(node.moduleSpecifier)) specifiers.push(node.moduleSpecifier.text);
    else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) specifiers.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument !== undefined && ts.isStringLiteral(argument)) specifiers.push(argument.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers;
}

function resolveSource(from: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const target = join(dirname(from), specifier).replace(/\.js$/, '.ts');
  return target.endsWith('.ts') ? target : undefined;
}

export class ImportGraph {
  private constructor(private readonly importers: ReadonlyMap<string, readonly string[]>) {}

  static read(root: string, directory: string): ImportGraph {
    const importers = new Map<string, string[]>();
    for (const file of globSync(`${directory}/**/*.ts`, { cwd: root })) {
      for (const specifier of runtimeImports(file, readFileSync(join(root, file), 'utf8'))) {
        const target = resolveSource(file, specifier);
        if (target === undefined || !existsSync(join(root, target))) continue;
        importers.set(target, [...(importers.get(target) ?? []), file]);
      }
    }
    return new ImportGraph(importers);
  }

  specsReaching(targets: readonly string[]): string[] {
    const distance = new Map(targets.map((target) => [target, 0]));
    const queue = [...targets];
    for (let index = 0; index < queue.length; index += 1) {
      const file = queue[index] ?? '';
      for (const importer of this.importers.get(file) ?? []) {
        if (distance.has(importer)) continue;
        distance.set(importer, (distance.get(file) ?? 0) + 1);
        queue.push(importer);
      }
    }
    return [...distance.keys()].filter((file) => SPEC.test(file)).sort((a, b) => (distance.get(a) ?? 0) - (distance.get(b) ?? 0) || a.localeCompare(b));
  }
}
