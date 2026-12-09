import { active, cover, loaded } from './probe.js';

loaded('calc.js');
cover('sign');
const SIGN = active('sign') ? -1 : 1;

export function add(left, right) {
  cover('add');
  return active('add') ? left - right : SIGN * (left + right);
}

export function double(value) {
  cover('double');
  return active('double') ? value + value : value * 2;
}

export function unused() {
  cover('unused');
  return 0;
}

let table;

function buildTable() {
  cover('table');
  return active('table') ? { one: 0 } : { one: 1 };
}

export function lookup(key) {
  table ??= buildTable();
  return table[key];
}
