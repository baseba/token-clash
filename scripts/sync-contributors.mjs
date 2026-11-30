#!/usr/bin/env node

import { mkdirSync, writeFileSync } from 'node:fs';

const REPO = 'https://api.github.com/repos/baseba/token-clash';
const OUT = new URL('../src/trainers/data/contributors.json', import.meta.url);

const headers = {
  accept: 'application/vnd.github+json',
  'user-agent': 'token-clash-contributors',
  ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};

const nextPageOf = (link) => /<([^>]+)>;\s*rel="next"/.exec(link ?? '')?.[1] ?? null;

async function allPages(firstPage) {
  const rows = [];
  for (let url = firstPage; url; ) {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    rows.push(...(await res.json()));
    url = nextPageOf(res.headers.get('link'));
  }
  return rows;
}

async function contributors() {
  const [committers, pulls] = await Promise.all([allPages(`${REPO}/contributors?per_page=100`), allPages(`${REPO}/pulls?state=closed&per_page=100`)]);
  const authors = pulls.filter((pull) => pull.merged_at).map((pull) => pull.user);
  const people = new Map();
  for (const account of [...committers, ...authors]) {
    if (account?.type === 'User') people.set(account.id, { id: account.id, login: account.login });
  }
  return [...people.values()].sort((a, b) => a.id - b.id);
}

contributors()
  .then((rows) => {
    mkdirSync(new URL('.', OUT), { recursive: true });
    writeFileSync(OUT, `${JSON.stringify(rows, null, 2)}\n`);
    console.log(`${rows.length} contributors escritos en src/trainers/data/contributors.json.`);
  })
  .catch((err) => {
    console.error(`No se pudo descargar la lista de contributors: ${err.message}`);
    process.exitCode = 1;
  });
