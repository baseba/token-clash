import ts from 'typescript';

const UNIT = ts.TypeFlags.StringLiteral | ts.TypeFlags.NumberLiteral | ts.TypeFlags.BigIntLiteral | ts.TypeFlags.BooleanLiteral | ts.TypeFlags.EnumLiteral | ts.TypeFlags.Undefined | ts.TypeFlags.Null;
const MISSING = ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void;

const membersOf = (type: ts.Type): ts.Type[] => (type.isUnion() ? type.types : [type]);

export const isMissing = (type: ts.Type): boolean => (type.flags & MISSING) !== 0;

export const isUnit = (type: ts.Type): boolean => (type.flags & UNIT) !== 0;

export function unitMembers(type: ts.Type): ts.Type[] | undefined {
  const members = membersOf(type);
  return members.every(isUnit) ? members : undefined;
}

export const unitName = (checker: ts.TypeChecker, type: ts.Type): string => checker.typeToString(type, undefined, ts.TypeFormatFlags.UseFullyQualifiedType);

export function isNullable(type: ts.Type): boolean {
  const members = membersOf(type);
  return members.some(isMissing) && !members.every(isMissing);
}

export function isBoolean(type: ts.Type): boolean {
  const present = membersOf(type).filter((member) => !isMissing(member));
  return present.length > 0 && present.every((member) => (member.flags & ts.TypeFlags.BooleanLike) !== 0);
}

export const isStateSignal = (type: ts.Type): boolean => isBoolean(type) || isNullable(type);

export function isLiteralUnion(type: ts.Type): boolean {
  const present = unitMembers(type)?.filter((member) => !isMissing(member)) ?? [];
  return present.length >= 2 && !present.every((member) => (member.flags & ts.TypeFlags.BooleanLiteral) !== 0);
}
