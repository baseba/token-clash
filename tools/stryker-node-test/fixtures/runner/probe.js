const stryker = () => (globalThis.__stryker__ ??= {});

export const active = (mutant) => stryker().activeMutant === mutant;

export function cover(mutant) {
  const namespace = stryker();
  const coverage = namespace.mutantCoverage;
  if (coverage === undefined) return;
  const hits = namespace.currentTestId ? (coverage.perTest[namespace.currentTestId] ??= {}) : coverage.static;
  hits[mutant] = (hits[mutant] ?? 0) + 1;
}

export function loaded(module) {
  const loads = (globalThis.fixtureLoads ??= {});
  loads[module] = (loads[module] ?? 0) + 1;
}

export const hookLog = () => (globalThis.fixtureHooks ??= []);
