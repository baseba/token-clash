import type { Project } from './project.js';
import { RULES, type RuleName } from './registry.js';
import { type Rule, scopeOf } from './rule.js';

export interface Diagnostic {
  rule: RuleName;
  key: string;
  file: string;
  line: number;
  column: number;
  message: string;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const compareDiagnostics = (a: Diagnostic, b: Diagnostic): number => compareText(a.file, b.file) || a.line - b.line || a.column - b.column || compareText(a.rule, b.rule);

function numbered(diagnostics: Diagnostic[]): Diagnostic[] {
  const seen = new Map<string, number>();
  return diagnostics.map((diagnostic) => {
    const identity = `${diagnostic.rule} ${diagnostic.key}`;
    const count = (seen.get(identity) ?? 0) + 1;
    seen.set(identity, count);
    return count === 1 ? diagnostic : { ...diagnostic, key: `${diagnostic.key}#${count}` };
  });
}

export function check(projects: Project[], rules: readonly (Rule & { name: RuleName })[] = RULES): Diagnostic[] {
  const diagnostics = projects.flatMap(({ checker, sources }) =>
    sources.flatMap((source) =>
      rules.flatMap((rule) =>
        rule.check(source, checker).map(({ node, subject, message }) => {
          const start = source.syntax.getLineAndCharacterOfPosition(node.getStart(source.syntax));
          const key = [source.path, scopeOf(node), subject].filter((part) => part !== '').join('::');
          return { rule: rule.name, key, file: source.path, line: start.line + 1, column: start.character + 1, message };
        }),
      ),
    ),
  );
  return numbered(diagnostics.sort(compareDiagnostics));
}
