import type { CodeFile, Export, FileId, Model, Reference } from '../model/model.js';
import type { NodeId } from '../model/tree.js';
import { type Diagnostic, inScope } from './report.js';

function reachable(model: Model): Set<FileId> {
  const targets = new Map<FileId, FileId[]>();
  for (const { file, target } of model.imports) targets.set(file, [...(targets.get(file) ?? []), target]);
  const queue = [...model.entries];
  const reached = new Set(queue);
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    for (const target of targets.get(file) ?? []) {
      if (reached.has(target)) continue;
      reached.add(target);
      queue.push(target);
    }
  }
  return reached;
}

function unreachableFile(file: CodeFile): Diagnostic {
  return {
    lint: 'unreachable-file',
    key: file.path,
    message: `\`${file.path}\` is dead: no entry point imports it, directly or through other files`,
    location: { file: file.path, line: 1 },
    notes: [],
    picture: { kind: 'blank' },
  };
}

function unusedExport(model: Model, { name, file, line }: Export): Diagnostic {
  const { path, module } = model.files[file];
  return {
    lint: 'unused-export',
    key: `${model.tree.display(module)}::${name}`,
    message: `\`${name}\` is dead: \`${path}\` exports it and no code uses it`,
    location: { file: path, line },
    notes: [],
    picture: { kind: 'blank' },
  };
}

export function checkDead(model: Model, scope: NodeId | undefined): Diagnostic[] {
  if (model.entries.length === 0) return [];
  const reached = reachable(model);
  const entries = new Set(model.entries);
  const ownUse = ({ holder, item }: Reference) => holder !== undefined && (holder === item || model.items[holder].parent === item);
  const referenced = new Set(model.references.filter((reference) => !ownUse(reference)).map((reference) => reference.item));
  const concerned = (file: FileId) => inScope(model.tree, scope, model.files[file].module);
  const unused = model.exports
    .filter(({ file, items, imported }) => reached.has(file) && !entries.has(file) && !imported && !items.some((item) => referenced.has(item)))
    .filter(({ file }) => concerned(file))
    .map((exported) => unusedExport(model, exported));
  const unreachable = model.files.filter((_file, index) => !reached.has(index as FileId) && concerned(index as FileId)).map(unreachableFile);
  return [...unused, ...unreachable];
}
