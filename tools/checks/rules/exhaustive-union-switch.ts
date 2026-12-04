import ts from 'typescript';
import { type Finding, type Rule, type Source, eachNode, listed, shown, unwrapped } from '../rule.js';
import { isUnit, unitMembers, unitName } from '../typing.js';

function namesOf(checker: ts.TypeChecker, type: ts.Type): string[] | undefined {
  return unitMembers(type)?.map((member) => unitName(checker, member));
}

function statesOf(checker: ts.TypeChecker, type: ts.Type): string[] | undefined {
  const members = (type.isUnion() ? type.types : [type]).flatMap((member) => {
    const constraint = (member.flags & ts.TypeFlags.TypeParameter) !== 0 ? (checker.getBaseConstraintOfType(member) ?? member) : member;
    return constraint.isUnion() ? constraint.types : [constraint];
  });
  return members.every(isUnit) ? [...new Set(members.map((member) => unitName(checker, member)))] : undefined;
}

function judge(switchStatement: ts.SwitchStatement, checker: ts.TypeChecker): Finding | undefined {
  const scrutinee = unwrapped(switchStatement.expression);
  if (scrutinee.kind === ts.SyntaxKind.TrueKeyword || ts.isTypeOfExpression(scrutinee)) return undefined;
  const states = statesOf(checker, checker.getTypeAtLocation(scrutinee));
  if (states === undefined || states.length < 2) return undefined;
  const covered = new Set<string>();
  for (const clause of switchStatement.caseBlock.clauses) {
    if (ts.isDefaultClause(clause)) continue;
    const names = namesOf(checker, checker.getTypeAtLocation(clause.expression));
    if (names === undefined || names.length !== 1 || !states.includes(names[0])) return undefined;
    covered.add(names[0]);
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
