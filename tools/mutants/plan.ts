import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { z } from 'zod';
import { isDomainSource } from './diff.js';
import type { LineRange } from './verdict.js';

const CHUNK_LINES = 300;

export const Chunk = z.object({ name: z.string(), range: z.string() });

type Chunk = z.infer<typeof Chunk>;

export const Plan = z.array(z.object({ leg: z.number().int().positive(), chunks: z.array(Chunk) }));

export type Plan = z.infer<typeof Plan>;

type Leg = Plan[number];

const declares = (statement: ts.Statement): boolean => ts.canHaveModifiers(statement) && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword);

const holdsNoMutant = (statement: ts.Statement): boolean =>
  ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || declares(statement);

export function statementChunks(file: string, source: string, maxLines: number): LineRange[] {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lineOf = (position: number): number => sourceFile.getLineAndCharacterOfPosition(position).line + 1;
  const chunks: LineRange[] = [];
  for (const statement of sourceFile.statements) {
    if (holdsNoMutant(statement)) continue;
    const from = lineOf(statement.getStart(sourceFile));
    const to = lineOf(statement.getEnd());
    const last = chunks.at(-1);
    if (last !== undefined && (to - last.from < maxLines || from <= last.to)) chunks[chunks.length - 1] = { ...last, to };
    else chunks.push({ file, from, to });
  }
  return chunks;
}

const chunkName = (file: string, index: number): string => `${file.replace(/^src\//, '').replace(/\.ts$/, '').replace(/[^A-Za-z0-9]+/g, '-')}-${index + 1}`;

const legOf = (file: string, legs: number): number => (createHash('sha256').update(file).digest().readUInt32BE(0) % legs) + 1;

export function domainPlan(root: string, legCount: number): Leg[] {
  const legs = new Map<number, Chunk[]>();
  const names = new Set<string>();
  for (const file of globSync('src/**/domain/**/*.ts', { cwd: root }).filter(isDomainSource).sort()) {
    for (const [index, range] of statementChunks(file, readFileSync(join(root, file), 'utf8'), CHUNK_LINES).entries()) {
      const name = chunkName(file, index);
      if (names.has(name)) throw new Error(`${file}: its chunk name ${name} is taken by another file, rename one of them`);
      names.add(name);
      const leg = legOf(file, legCount);
      legs.set(leg, [...(legs.get(leg) ?? []), { name, range: `${range.file}:${range.from}-${range.to}` }]);
    }
  }
  return [...legs].sort(([first], [second]) => first - second).map(([leg, chunks]) => ({ leg, chunks }));
}
