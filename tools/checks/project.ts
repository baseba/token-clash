import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import type { Source } from './rule.js';
import { TOOL, ToolError } from './tool.js';

export interface Project {
  checker: ts.TypeChecker;
  sources: Source[];
}

const PROJECTS = [
  { config: 'tsconfig.json', root: 'src' },
  { config: 'tsconfig.web.json', root: 'web' },
] as const;

const PRODUCTION_CODE = /\.tsx?$/;
const TEST_CODE = /\.(spec|test|e2e-spec|setup)\.tsx?$|\.d\.ts$/;

const isProductionCode = (path: string, root: string): boolean => path.startsWith(`${root}/`) && PRODUCTION_CODE.test(path) && !TEST_CODE.test(path);

function loadProject(directory: string, config: string, root: string): Project {
  const path = join(directory, config);
  const refused = (problem: ts.Diagnostic) => new ToolError(`${config}: ${ts.flattenDiagnosticMessageText(problem.messageText, ' ')}`);
  if (!ts.sys.fileExists(path)) throw new ToolError(`${config}: not found in ${directory}`);
  const read = ts.readConfigFile(path, ts.sys.readFile);
  if (read.error !== undefined) throw refused(read.error);
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, directory);
  if (parsed.errors.length > 0) throw refused(parsed.errors[0]);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: { ...parsed.options, noEmit: true, incremental: false } });
  const sources = program
    .getSourceFiles()
    .map((syntax) => ({ path: relative(directory, syntax.fileName).split(sep).join('/'), syntax }))
    .filter((source) => isProductionCode(source.path, root));
  if (sources.length === 0) throw new ToolError(`${config}: no production code under ${root}/ for ${TOOL} to check`);
  return { checker: program.getTypeChecker(), sources };
}

export const loadProjects = (directory: string): Project[] => PROJECTS.map(({ config, root }) => loadProject(directory, config, root));
