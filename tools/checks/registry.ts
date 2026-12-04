import type { Rule } from './rule.js';
import { exhaustiveUnionSwitch } from './rules/exhaustive-union-switch.js';
import { implicitStateBag } from './rules/implicit-state-bag.js';
import { noRawTimers } from './rules/no-raw-timers.js';
import { noTypeEscape } from './rules/no-type-escape.js';
import { parallelStateSignals } from './rules/parallel-state-signals.js';
import { restrictedCreateEffect } from './rules/restricted-create-effect.js';

export const RULES = [exhaustiveUnionSwitch, implicitStateBag, noRawTimers, noTypeEscape, parallelStateSignals, restrictedCreateEffect] as const satisfies readonly Rule[];

export type RuleName = (typeof RULES)[number]['name'];

export const RULE_NAMES: readonly string[] = RULES.map((rule) => rule.name);

export const isRuleName = (name: string): name is RuleName => RULE_NAMES.includes(name);
