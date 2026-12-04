import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, listed, shown } from '../rule.js';
import { unitMembers, unitName } from '../typing.js';

function namesOf(checker: ts.TypeChecker, expression: ts.Expression): string[] | undefined {
  return unitMembers(checker.getTypeAtLocation(expression))?.map((member) => unitName(checker, member));
}

function judge(switchStatement: ts.SwitchStatement, checker: ts.TypeChecker): Finding | undefined {
  const scrutinee = switchStatement.expression;
  if (scrutinee.kind === ts.SyntaxKind.TrueKeyword || ts.isTypeOfExpression(scrutinee)) return undefined;
  const states = namesOf(checker, scrutinee);
  if (states === undefined || states.length < 2) return undefined;
  const covered = new Set<string>();
  for (const clause of switchStatement.caseBlock.clauses) {
    if (ts.isDefaultClause(clause)) continue;
    const names = namesOf(checker, clause.expression);
    if (names === undefined) return undefined;
    for (const name of names) covered.add(name);
  }
  const missing = states.filter((state) => !covered.has(state));
  if (missing.length === 0) return undefined;
  const hidden = switchStatement.caseBlock.clauses.some(ts.isDefaultClause);
  const what = hidden ? `its \`default\` hides ${listed(missing)}` : `it misses ${listed(missing)}`;
  return {
    node: switchStatement,
    subject: `switch(${shown(scrutinee).replaceAll(' ', '')})`,
    message: `\`switch (${shown(scrutinee)})\` does not cover every state: ${what}. Give each state its own case, so a new state fails the typecheck instead of falling into a catch-all.`,
  };
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    if (!ts.isSwitchStatement(node)) return;
    const finding = judge(node, checker);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const exhaustiveUnionSwitch = { name: 'exhaustive-union-switch', check } as const satisfies Rule;
