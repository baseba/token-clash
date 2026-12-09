import ts from 'typescript';
import type { Export, FileId, Import, ItemId } from '../model.js';
import type { Catalog } from './items.js';
import type { Source } from './load.js';

const STARTS_A_PROGRAM = /^(main|[\w-]+\.main)\.[cm]?[jt]sx?$/;
const LOADED_BY_PATH = /\.schema\.ts$/;

export function isEntry(path: string): boolean {
  const parts = path.split('/');
  return (parts.length === 2 && STARTS_A_PROGRAM.test(parts[1])) || LOADED_BY_PATH.test(path);
}

export interface Modules {
  entries: FileId[];
  imports: Import[];
  exports: Export[];
}

function specifiers(node: ts.Node): ts.Expression[] {
  if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined) return [node.moduleSpecifier];
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) return [node.moduleReference.expression];
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return [node.argument.literal];
  const loads = ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
  return loads && node.arguments.length > 0 ? [node.arguments[0]] : [];
}

function importsOf(checker: ts.TypeChecker, sources: Source[]): Import[] {
  const fileOf = new Map(sources.map((source, index) => [source.syntax, index as FileId]));
  const imports: Import[] = [];
  sources.forEach((source, index) => {
    const file = index as FileId;
    const targets = new Set<FileId>();
    const visit = (node: ts.Node): void => {
      for (const specifier of specifiers(node)) {
        const declared = checker.getSymbolAtLocation(specifier)?.valueDeclaration;
        const target = declared !== undefined && ts.isSourceFile(declared) ? fileOf.get(declared) : undefined;
        if (target !== undefined && target !== file) targets.add(target);
      }
      ts.forEachChild(node, visit);
    };
    visit(source.syntax);
    for (const target of [...targets].sort((a, b) => a - b)) imports.push({ file, target });
  });
  return imports;
}

function aliasesPassed(checker: ts.TypeChecker, sources: Source[]): Set<ts.Symbol> {
  const passed = new Set<ts.Symbol>();
  const follow = (start: ts.Symbol | undefined): void => {
    let symbol = start;
    while (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) {
      const next: ts.Symbol | undefined = checker.getImmediateAliasedSymbol(symbol);
      symbol = next === undefined || passed.has(next) ? undefined : next;
      if (symbol !== undefined) passed.add(symbol);
    }
  };
  const moduleNamed = (symbol: ts.Symbol | undefined): ts.Symbol | undefined => {
    const target = symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(symbol) : undefined;
    return target !== undefined && (target.declarations ?? []).some(ts.isSourceFile) ? target : undefined;
  };
  const passOn = (exported: ts.Symbol): void => {
    if (passed.has(exported)) return;
    passed.add(exported);
    follow(exported);
    const namespace = moduleNamed(exported);
    if (namespace !== undefined) checker.getExportsOfModule(namespace).forEach(passOn);
  };
  const namespaceAt = (node: ts.Node): ts.Symbol | undefined => {
    const shorthand = ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node;
    return moduleNamed(shorthand ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node));
  };
  const heldBy = (node: ts.Identifier): ts.Node | undefined => {
    const parent = node.parent;
    if (ts.isPropertyAccessExpression(parent) && parent.name === node) return parent.expression;
    return ts.isQualifiedName(parent) && parent.right === node ? parent.left : undefined;
  };
  const holds = (node: ts.Identifier): boolean => {
    const parent = node.parent;
    return (ts.isPropertyAccessExpression(parent) && parent.expression === node) || (ts.isQualifiedName(parent) && parent.left === node);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && !ts.isExportSpecifier(node.parent)) {
      const parent = node.parent;
      const holder = heldBy(node);
      const namespace = holder === undefined ? undefined : namespaceAt(holder);
      const member = namespace === undefined ? undefined : checker.getExportsOfModule(namespace).find((exported) => exported.name === node.text);
      if (member !== undefined) passOn(member);
      const declares = ts.isNamespaceImport(parent) || ts.isImportEqualsDeclaration(parent) || ts.isNamespaceExport(parent) || ts.isImportSpecifier(parent);
      const whole = declares || holds(node) ? undefined : namespaceAt(node);
      if (whole !== undefined) checker.getExportsOfModule(whole).forEach(passOn);
      follow(checker.getSymbolAtLocation(node));
    }
    ts.forEachChild(node, visit);
  };
  for (const source of sources) {
    visit(source.syntax);
    const module = isEntry(source.path) ? checker.getSymbolAtLocation(source.syntax) : undefined;
    if (module !== undefined) checker.getExportsOfModule(module).forEach(passOn);
  }
  return passed;
}

function exportsOf(checker: ts.TypeChecker, sources: Source[], catalog: Catalog): Export[] {
  const passed = aliasesPassed(checker, sources);
  const exports: Export[] = [];
  sources.forEach((source, index) => {
    const module = checker.getSymbolAtLocation(source.syntax);
    const lineOf = (node: ts.Node) => source.syntax.getLineAndCharacterOfPosition(node.getStart(source.syntax)).line + 1;
    for (const exported of module === undefined ? [] : checker.getExportsOfModule(module)) {
      const written = (exported.declarations ?? []).filter((declaration) => declaration.getSourceFile() === source.syntax);
      if (written.length === 0) continue;
      const symbol = (exported.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(exported) : exported;
      const items = new Set<ItemId>();
      for (const declaration of symbol.declarations ?? []) {
        const item = catalog.itemOfDeclaration.get(declaration);
        if (item !== undefined && declaration.getSourceFile() === source.syntax) items.add(item);
      }
      const imported = passed.has(exported) || (items.size > 0 && passed.has(symbol));
      exports.push({ name: exported.name, file: index as FileId, line: lineOf(written[0]), items: [...items], imported });
    }
  });
  return exports;
}

export function collectModules(checker: ts.TypeChecker, sources: Source[], catalog: Catalog): Modules {
  const entries = sources.flatMap((source, index) => (isEntry(source.path) ? [index as FileId] : []));
  return { entries, imports: importsOf(checker, sources), exports: exportsOf(checker, sources, catalog) };
}
