import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import ts from 'typescript';
import { type Diagnostic, check } from '../check.js';
import type { Project } from '../project.js';
import type { RuleName } from '../registry.js';
import type { Rule } from '../rule.js';

const ROOT = '/virtual/';
const OPTIONS: ts.CompilerOptions = { strict: true, target: ts.ScriptTarget.ES2023, lib: ['lib.es2023.d.ts'], jsx: ts.JsxEmit.Preserve, types: [], noEmit: true };
const libraries = new Map<string, ts.SourceFile | undefined>();

function compile(files: Record<string, string>): Project {
  const host = ts.createCompilerHost(OPTIONS);
  const libraryOf = host.getSourceFile.bind(host);
  const textOf = (fileName: string): string | undefined => (fileName.startsWith(ROOT) ? files[fileName.slice(ROOT.length)] : undefined);
  host.fileExists = (fileName) => textOf(fileName) !== undefined || ts.sys.fileExists(fileName);
  host.readFile = (fileName) => textOf(fileName) ?? ts.sys.readFile(fileName);
  host.directoryExists = (directory) => (directory.startsWith(ROOT.slice(0, -1)) ? Object.keys(files).some((path) => `${ROOT}${path}`.startsWith(`${directory}/`)) : ts.sys.directoryExists(directory));
  host.getSourceFile = (fileName, version) => {
    const text = textOf(fileName);
    if (text !== undefined) return ts.createSourceFile(fileName, text, version, true);
    if (!libraries.has(fileName)) libraries.set(fileName, libraryOf(fileName, version));
    return libraries.get(fileName);
  };
  const program = ts.createProgram({ rootNames: Object.keys(files).map((path) => `${ROOT}${path}`), options: OPTIONS, host });
  const sources = program
    .getSourceFiles()
    .filter((syntax) => syntax.fileName.startsWith(ROOT))
    .map((syntax) => ({ path: syntax.fileName.slice(ROOT.length), syntax }));
  return { checker: program.getTypeChecker(), sources };
}

export const diagnoseFiles = (rule: Rule & { name: RuleName }, files: Record<string, string>): Diagnostic[] => check([compile(files)], [rule]);

export const diagnose = (rule: Rule & { name: RuleName }, code: string, path = 'src/sample.ts'): Diagnostic[] => diagnoseFiles(rule, { [path]: code });

export const keysOf = (rule: Rule & { name: RuleName }, code: string, path?: string): string[] => diagnose(rule, code, path).map((diagnostic) => diagnostic.key);

const made: string[] = [];

after(() => {
  for (const directory of made) rmSync(directory, { recursive: true, force: true });
});

const SERVER_CONFIG = { compilerOptions: { strict: true, target: 'ES2023', lib: ['ES2023'], module: 'nodenext', types: [], noEmit: true }, include: ['src/**/*.ts'] };
const WEB_CONFIG = { compilerOptions: { strict: true, target: 'ES2023', lib: ['ES2023'], module: 'ESNext', moduleResolution: 'bundler', jsx: 'preserve', types: [], noEmit: true }, include: ['web/**/*'] };

export function workspace(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), 'checks-'));
  made.push(directory);
  const everything = { 'tsconfig.json': JSON.stringify(SERVER_CONFIG), 'tsconfig.web.json': JSON.stringify(WEB_CONFIG), ...files };
  for (const [path, text] of Object.entries(everything)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), text);
  }
  return directory;
}
