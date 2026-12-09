import { type CodeFile, type Model, SOURCE_EXTENSION } from '../model.js';
import { type NodeId, Tree } from '../tree.js';
import { collectItems } from './items.js';
import type { Project } from './load.js';
import { collectModules } from './modules.js';
import { collectReferences } from './references.js';
import { Wrappers } from './wrappers.js';

function countLines(text: string): number {
  if (text === '') return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

function moduleOf(tree: Tree, path: string): NodeId {
  const names = path
    .replace(SOURCE_EXTENSION, '')
    .split('/')
    .slice(1);
  return names.reduce((parent, name) => tree.child(parent, name), tree.root());
}

export function buildModel(project: Project): Model {
  const tree = new Tree(project.packageName);
  const files: CodeFile[] = project.sources.map(({ path, syntax }) => ({ path, module: moduleOf(tree, path), lines: countLines(syntax.text) }));
  const modules = files.map((file) => file.module);
  const catalog = collectItems(project.checker, project.sources, modules);
  const occurrences = collectReferences(project.checker, project.sources, modules, catalog);
  const wrappers = Wrappers.findAndMarkReads(project, catalog, occurrences);
  const references = occurrences.map((occurrence) => occurrence.reference);
  const { entries, imports, exports } = collectModules(project.checker, project.sources, catalog);
  const { items, implementations, subclasses } = catalog;
  return { tree, files, items, references, entries, imports, exports, wrappers, implementations, subclasses };
}
