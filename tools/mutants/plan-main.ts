import { domainPlan } from './plan.js';

const LEGS = 16;

process.stdout.write(`${JSON.stringify(domainPlan(process.cwd(), LEGS))}\n`);
