import ts from 'typescript';
import { type Finding, type Rule, type Source, classFields, eachNode, hasModifier, listed } from '../rule.js';
import { isLiteralUnion, isMissing } from '../typing.js';

const DISCRIMINANT = /^#?(state|phase|stage|status|kind)$|[a-z](State|Phase|Stage|Status|Kind)$/;
const LOOSE_FIELDS = 4;

type Holder = ts.InterfaceDeclaration | ts.ClassLikeDeclaration | ts.TypeAliasDeclaration;

interface Field {
  name: string;
  type: ts.Type;
  optional: boolean;
}

function membersOf(holder: Holder): readonly ts.Node[] {
  if (ts.isTypeAliasDeclaration(holder)) return ts.isTypeLiteralNode(holder.type) ? holder.type.members : [];
  return ts.isInterfaceDeclaration(holder) ? holder.members : classFields(holder);
}

function fieldOf(member: ts.Node, checker: ts.TypeChecker): Field | undefined {
  if (!ts.isPropertySignature(member) && !ts.isPropertyDeclaration(member) && !ts.isParameter(member)) return undefined;
  if (hasModifier(member, ts.ModifierFlags.Static)) return undefined;
  const symbol = checker.getSymbolAtLocation(member.name);
  if (symbol === undefined) return undefined;
  return { name: symbol.name, type: checker.getTypeOfSymbolAtLocation(symbol, member), optional: member.questionToken !== undefined };
}

const isLoose = (field: Field): boolean => field.optional || (field.type.isUnion() ? field.type.types.some(isMissing) : isMissing(field.type));

function judge(holder: Holder, checker: ts.TypeChecker): Finding | undefined {
  if (holder.name === undefined) return undefined;
  const fields = membersOf(holder).flatMap((member) => fieldOf(member, checker) ?? []);
  const discriminant = fields.find((field) => DISCRIMINANT.test(field.name) && isLiteralUnion(field.type));
  if (discriminant === undefined) return undefined;
  const loose = fields.filter((field) => field !== discriminant && isLoose(field)).map((field) => field.name);
  if (loose.length < LOOSE_FIELDS) return undefined;
  return {
    node: holder,
    subject: '',
    message: `\`${holder.name.text}\` keeps the state \`${discriminant.name}\` beside ${loose.length} optional or nullable fields (${listed(loose)}): write it as a discriminated union, so each state carries only the fields it has.`,
  };
}

function check(source: Source, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  eachNode(source.syntax, (node) => {
    if (!ts.isInterfaceDeclaration(node) && !ts.isClassLike(node) && !ts.isTypeAliasDeclaration(node)) return;
    const finding = judge(node, checker);
    if (finding !== undefined) findings.push(finding);
  });
  return findings;
}

export const implicitStateBag = { name: 'implicit-state-bag', check } as const satisfies Rule;
