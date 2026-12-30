import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { UPSTREAM } from '../../shared/upstream.js';
import { FEMALE_SUFFIX } from '../../shared/creature.js';
import { SPECIES_FORMS } from '../../scripts/import-species-forms.mjs';

const patch = readFileSync(new URL('../../public/poketokenbar/gen6-9.patch', import.meta.url), 'utf8');
const installer = readFileSync(new URL('../../public/poketokenbar/install.sh', import.meta.url), 'utf8');
const builder = readFileSync(new URL('../../scripts/build-poketokenbar.sh', import.meta.url), 'utf8');
const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const essentials = JSON.parse(readFileSync(new URL('../../public/upstream/essentials.json', import.meta.url), 'utf8'));
const sprites = JSON.parse(readFileSync(new URL('../../public/upstream/sprites.json', import.meta.url), 'utf8'));
const githubSignIn = readFileSync(new URL('../../web/auth/github.ts', import.meta.url), 'utf8');
const cosmeticForms = JSON.parse(readFileSync(new URL('../../src/catalog/data/cosmetic-forms.json', import.meta.url), 'utf8'));

const webConstant = (name) => new RegExp(`export const ${name} = '([^']+)'`).exec(githubSignIn)?.[1];
const GITHUB_CALLBACK_SCHEME = webConstant('POKETOKENBAR_SCHEME');
const GITHUB_STATE_PREFIX = webConstant('POKETOKENBAR_STATE_PREFIX');
const SESSION_AUTHORIZATION = 'Bearer';

const patchedTableBody = (name) => new RegExp(`static let ${name}: [^=\\n]+ = \\[\\n((?:\\+ {8}.+\\n)+)\\+ {4}\\]`).exec(patch)?.[1] ?? '';

const patchedTable = (name) => [...patchedTableBody(name).matchAll(/^\+ {8}(.+)$/gm)].map((match) => match[1]).join(' ');

const STRIP = /^\+ {8}(\d+): \.init\(files: (\[[^\]]+\]), delays: \(([\d.]+), ([\d.]+)\)(?:, shinyScale: \((\d+), (\d+)\))?\),$/gm;
const parseStrips = (text) => new Map([...text.matchAll(STRIP)].map((match) => [Number(match[1]), {
  files: JSON.parse(match[2]),
  delays: [Math.round(Number(match[3]) * 1000), Math.round(Number(match[4]) * 1000)],
}]));
const femaleStripsBody = patchedTableBody('femaleStrips');
const strips = parseStrips(patch.replace(femaleStripsBody, ''));
const femaleStrips = parseStrips(femaleStripsBody);

const femaleIDs = (manifest) => Object.keys(manifest).filter((slug) => slug.endsWith(FEMALE_SUFFIX)).map((slug) => Number(slug.slice(0, -FEMALE_SUFFIX.length))).filter(Number.isInteger);
const byNumber = (a, b) => a - b;

const catalog = () => import('../../dist/src/catalog/domain/creatures.js');

const REGIONAL_SPRITES = new Set(SPECIES_FORMS.filter((form) => form.region).map((form) => form.name));
const regionalIDs = ({ SPECIES_IDS, spriteOf }) => SPECIES_IDS.filter((id) => REGIONAL_SPRITES.has(spriteOf(id)));

test('PokeTokenBar animates every species from #650 to #1025 and every regional form without a PokéAPI GIF with the strips and delays Token Clash uses', async () => {
  const creatures = await catalog();
  const { spriteOf } = creatures;
  const lateSpecies = Object.keys(essentials).filter((slug) => /^\d+$/.test(slug) && Number(slug) >= 650).map(Number);
  const regionalStrips = regionalIDs(creatures).filter((id) => essentials[spriteOf(id)]);
  assert.deepEqual([...strips.keys()].sort((a, b) => a - b), [...lateSpecies, ...regionalStrips].sort((a, b) => a - b));
  for (const [id, strip] of strips) {
    const entry = essentials[id] ?? essentials[spriteOf(id)];
    assert.deepEqual(strip.files, entry.files, `#${id}`);
    assert.deepEqual(strip.delays, entry.delays, `#${id}`);
  }
});

test('PokeTokenBar animates a female #650+ with the same Essentials strip and delays Token Clash uses', () => {
  assert.ok(femaleStripsBody, 'the patch has a femaleStrips table');
  assert.deepEqual([...femaleStrips.keys()].sort(byNumber), femaleIDs(essentials).sort(byNumber));
  for (const [id, strip] of femaleStrips) {
    const entry = essentials[`${id}${FEMALE_SUFFIX}`];
    assert.deepEqual(strip.files, entry.files, `#${id} female`);
    assert.deepEqual(strip.delays, entry.delays, `#${id} female`);
  }
});

const FORMS_ALREADY_IN_THE_FORK = ['201', '412', '422', '423', '493', '585', '586', '647', '649'];
const ownFormsOf = ({ SPECIES_IDS, speciesData, spriteOf }) => SPECIES_IDS.filter((id) => speciesData(id).form && speciesData(id).form !== 'female' && !REGIONAL_SPRITES.has(spriteOf(id)))
  .map((id) => ({ id, dex: speciesData(id).dex, form: speciesData(id).form, sprite: spriteOf(id) }));

const staysInThePatch = (line) => !patch.includes(`\n-${line.slice(1)}\n`);

const patchedCosmeticForms = () => {
  const looks = {};
  let species = null;
  for (const line of patchedTableBody('cosmeticForms').split('\n').filter(staysInThePatch)) {
    species = /^\+ {8}(\d+): \[/.exec(line)?.[1] ?? species;
    for (const [, form] of line.matchAll(/\.(?:init|variety)\("([^"]+)"/g)) (looks[species] ??= []).push(form);
  }
  return looks;
};

test('PokeTokenBar hatches the cosmetic looks Token Clash raises, with the default look it draws first', () => {
  const patched = patchedCosmeticForms();
  assert.deepEqual(Object.keys(patched).sort(), Object.keys(cosmeticForms).filter((id) => !FORMS_ALREADY_IN_THE_FORK.includes(id)).sort());
  for (const [id, [usualLook, ...others]] of Object.entries(patched)) {
    const looks = Object.values(cosmeticForms[id].forms).map(({ form }) => form);
    assert.deepEqual(others.sort(), looks.sort(), `#${id}`);
    assert.ok(!looks.includes(usualLook), `#${id} draws ${usualLook} as its usual look, as Token Clash does`);
  }
});

test('PokeTokenBar no longer hatches the looks of the official app that Token Clash does not raise', async () => {
  const { speciesInForm } = await catalog();
  for (const [dex, form] of [[351, 'sunny'], [421, 'sunshine'], [555, 'zen']]) {
    assert.equal(speciesInForm(dex, form), dex);
    assert.match(patch, new RegExp(`^- {12}${dex}: \\[.*\\.init\\("${form}"`, 'm'), `#${dex} ${form}`);
  }
});

test('PokeTokenBar never hatches a shiny in a costume Token Clash has no shiny of', async () => {
  const { SPECIES_IDS, speciesInForm, hasShiny } = await catalog();
  const table = /withoutShiny = Set\(\[([^\]]+)\]/.exec(patch)[1].split(', ').map((name) => JSON.parse(name));
  assert.ok(table.every((form) => !hasShiny(speciesInForm(25, form))));
  const costumes = Object.values(cosmeticForms['25'].forms).map(({ form }) => form).filter((form) => !hasShiny(speciesInForm(25, form)));
  assert.deepEqual(table.sort(), costumes.sort());
  assert.ok(SPECIES_IDS.every(hasShiny));
});

test('PokeTokenBar animates the forms with the same Essentials strips Token Clash uses', async () => {
  const FORM_STRIP = /^\+ {8}"(\d+)-([a-z0-9-]+)": \.init\(files: (\[[^\]]+\]), delays: \(([\d.]+), ([\d.]+)\)\),$/gm;
  const patched = new Map([...patchedTableBody('formStrips').matchAll(FORM_STRIP)].map(([, id, form, files, front, back]) => [`${id}-${form}`, { files: JSON.parse(files), delays: [Math.round(front * 1000), Math.round(back * 1000)] }]));
  const cosmetic = Object.entries(cosmeticForms).flatMap(([id, { forms }]) => Object.entries(forms).map(([slug, { form }]) => [`${id}-${form}`, slug, id]));
  const ownForms = ownFormsOf(await catalog()).map(({ dex, form, sprite }) => [`${dex}-${form}`, sprite, dex]);
  const looksLikeTheUsualOne = (slug, id) => essentials[slug].files[0] === essentials[id]?.files[0] || slug === 'eevee-starter';
  const expected = [...cosmetic, ...ownForms].filter(([, slug, id]) => essentials[slug] && !looksLikeTheUsualOne(slug, id)).map(([key, slug]) => [key, essentials[slug]]);
  assert.deepEqual([...patched.keys()].sort(), expected.map(([key]) => key).sort());
  for (const [key, entry] of expected) {
    assert.deepEqual(patched.get(key).files, entry.files, key);
    assert.deepEqual(patched.get(key).delays, entry.delays, key);
  }
});

test('PokeTokenBar plays the female PokéAPI GIF of the same species Token Clash does, from the female folder', () => {
  const gifs = sprites['sprites/pokemon/versions/generation-v/black-white/animated/'];
  const patched = patchedTableBody('pokeAPIGIFSpeciesIDs').match(/\d+/g)?.map(Number) ?? [];
  assert.deepEqual(patched.sort(byNumber), femaleIDs(gifs).sort(byNumber));
  for (const id of patched) {
    assert.deepEqual(gifs[`${id}${FEMALE_SUFFIX}`], [`female/${id}.gif`, `shiny/female/${id}.gif`, `back/female/${id}.gif`, `back/shiny/female/${id}.gif`], `#${id}`);
  }
});

test('PokeTokenBar downloads the Essentials strips from the commit Token Clash pins', () => {
  assert.match(patch, new RegExp(`static let repo = "${UPSTREAM.essentials.repo}"`));
  assert.match(patch, new RegExp(`static let commit = "${UPSTREAM.essentials.commit}"`));
});

test('the CI builds the app from the official tag the patch was made on, checked by commit', () => {
  const commit = /^COMMIT="([0-9a-f]{40})"$/m.exec(builder)?.[1];
  const tag = /^TAG="(v[\d.]+)"$/m.exec(builder)?.[1];
  assert.ok(commit && tag);
  assert.match(patch, /^Subject: \[PATCH 0*1\/\d+\]/m);
  assert.match(builder, /rev-parse HEAD\)" == "\$COMMIT"/);
  assert.match(builder, /am --quiet "\$ROOT\/public\/poketokenbar\/gen6-9\.patch"/);
  assert.match(builder, /lipo "\$BINARY" -verify_arch arm64 x86_64/, 'one app for Apple Silicon and Intel');
});

test('the installer needs no Apple developer tools: it downloads the app the CI built instead of compiling it', () => {
  for (const tool of [/\bxcrun\b/, /\bswift\b/, /xcode-select/, /\bgit\b/, /\bstrip\b/, /\blipo\b/]) assert.doesNotMatch(installer, tool);
  assert.match(installer, /^RELEASES="https:\/\/github\.com\/baseba\/token-clash\/releases\/download"$/m);
  assert.match(installer, /"\$RELEASES\/poketokenbar-v\$VERSION\/\$ZIP"/);
  assert.match(installer, /^ZIP="\$APP_NAME-\$VERSION\.zip"$/m);
  assert.match(builder, /^ZIP="\$OUT\/\$APP_NAME-\$VERSION\.zip"$/m, 'the asset the installer asks for');
  assert.match(ci, /gh release create "poketokenbar-v\$VERSION" "\$RUNNER_TEMP"\/poketokenbar\/PokeTokenBar-"\$VERSION"\.zip\*/, 'the release the installer asks for');
});

test('the deploy waits for the release: the test job the deploy checks needs the job that publishes it', () => {
  assert.match(ci, /^ {4}needs: \[[^\]]*\bpoketokenbar\b[^\]]*\]$/m);
  assert.match(ci, /test "\$\{\{ needs\.poketokenbar\.result \}\}" = "success"/);
});

test('the installer checks the download and installs the app exactly as the CI signed it', () => {
  const verify = installer.indexOf('shasum -a 256 "$WORK/$ZIP"');
  const unzip = installer.indexOf('ditto -x -k');
  const signature = installer.indexOf('codesign --verify --deep --strict "$APP"');
  const install = installer.indexOf('cp -R "$APP"');
  const origin = installer.indexOf('defaults write "$APP_ID" TokenClashOrigin -string "$ORIGIN"');
  const reopen = installer.indexOf('open "/Applications/$APP_NAME.app"');
  assert.ok(verify > 0 && verify < unzip && unzip < signature && signature < install && install < origin && origin < reopen);
  assert.match(installer, /CFBundleShortVersionString raw -o - "\$APP\/Contents\/Info\.plist" 2>\/dev\/null\)" == "\$VERSION"/, 'the app it downloaded is the version Token Clash offers');
  assert.match(builder, /^codesign --force --sign - "\$APP"$/m);
  for (const alarm of [/xattr/, /codesign --force/, /plutil -(replace|insert)/, /\bsecurity\b/, /openssl/]) {
    assert.doesNotMatch(installer, alarm, 'what a security agent reads as tampering: no quarantine stripping, no own certificate, no re-signing');
  }
  assert.doesNotMatch(installer, /\$[A-Z_]+[«»]/, 'a variable right before «» breaks under set -u');
});

test('PokeTokenBar evolves the same graduates into the same species Token Clash does', async () => {
  const { dexNumber, finalForms, ofRegularLine } = await import('../../dist/src/catalog/domain/creatures.js');
  const { fnv1a } = await import('../../dist/src/shared/domain/random.js');
  const table = /static let laterFinals: \[Int: \[Int\]\] = \[\n((?:\+ .*\n)+?)\+ {4}\]/.exec(patch)?.[1] ?? '';
  const patched = Object.fromEntries([...table.matchAll(/(\d+): \[([\d, ]+)\]/g)].map((match) => [match[1], match[2].split(', ').map(Number)]));
  const expected = {};
  for (let id = 1; id <= 649; id++) {
    const finals = finalForms(id);
    const later = finals.filter((final) => final !== id && ofRegularLine(final));
    if (later.length && finals.every((final) => final === id || dexNumber(final) > 649)) expected[id] = later;
  }
  assert.deepEqual(patched, expected);
  assert.equal(`0x${fnv1a('3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90').toString(16).padStart(8, '0')}`, /tokenClashHash\("3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90"\), (0x[0-9a-f]+)\)/.exec(patch)[1]);
});

test('PokeTokenBar hatches the regional forms Token Clash reads from the save, as forms of the same species', async () => {
  const creatures = await catalog();
  const { speciesData } = creatures;
  const regional = regionalIDs(creatures).map((id) => `${speciesData(id).dex}:${speciesData(id).form}:${id}`);
  const patched = [...patch.matchAll(/^\+ {8}(\d+): \[(\.regional\(.+)\],$/gm)].flatMap(([, dex, entries]) =>
    [...entries.matchAll(/\.regional\("([^"]+)", formID: \d+, pokemonID: (\d+)\)/g)].map(([, form, id]) => `${dex}:${form}:${id}`));
  assert.deepEqual(patched.sort(), regional.sort());
});

test('PokeTokenBar hatches every form with types, stats or abilities of its own that Token Clash reads from the save', async () => {
  const raised = ownFormsOf(await catalog()).filter(({ id }) => id >= 10025).map(({ id, dex, form }) => `${dex}:${form}:${id}`);
  const patched = [];
  let species = null;
  for (const line of patchedTableBody('varietyForms').split('\n')) {
    species = /^\+ {8}(\d+): \[/.exec(line)?.[1] ?? species;
    for (const [, form, id] of line.matchAll(/\.ownVariety\("([^"]+)", formID: \d+, pokemonID: (\d+)/g)) patched.push(`${species}:${form}:${id}`);
  }
  assert.deepEqual(patched.sort(), raised.sort());
});

test('PokeTokenBar reads the data of the same females Token Clash keeps as a form of their own', async () => {
  const { SPECIES_IDS, speciesData } = await catalog();
  const females = SPECIES_IDS.filter((id) => speciesData(id).form === 'female').map((id) => `${speciesData(id).dex}: ${id}`);
  assert.deepEqual(/static let femaleVarietyIDs: \[Int: Int\] = \[([^\]]+)\]/.exec(patch)[1].split(', ').sort(), females.sort());
});

test('PokeTokenBar carries the regional form from the base of the line, as Token Clash does', async () => {
  const creatures = await catalog();
  const { speciesData, lineage, dexNumber } = creatures;
  const lineBases = Object.fromEntries([...patchedTable('lineBaseIDs').matchAll(/(\d+): (\d+)/g)].map(([, id, base]) => [id, Number(base)]));
  for (const id of regionalIDs(creatures)) {
    const dex = speciesData(id).dex;
    assert.equal(lineBases[dex] ?? dex, dexNumber(lineage(id).at(-1)), `#${id}`);
  }
});

test('PokeTokenBar opens the evolutions Token Clash reaches from a regional form only to that form', async () => {
  const { SPECIES_IDS, speciesData } = await catalog();
  const fromRegional = SPECIES_IDS.filter((id) => id <= 1025 && speciesData(speciesData(id)?.evolvesFrom ?? 0)?.dex)
    .map((id) => `${id}:${speciesData(speciesData(id).evolvesFrom).form}`);
  const patched = [...patchedTable('regionalFormEvolutions').matchAll(/(\d+): PokemonForm\("([^"]+)"\)/g)].map(([, id, form]) => `${id}:${form}`);
  assert.deepEqual(patched.sort(), fromRegional.sort());
});

test('PokeTokenBar takes each learnset from the same game Token Clash does', () => {
  const pokeapi = readFileSync(new URL('../../scripts/pokeapi-common.mjs', import.meta.url), 'utf8');
  const tokenClash = /const LEARNSET_GROUPS = (\[[^\]]+\]);/.exec(pokeapi)?.[1];
  const patched = /static let versionGroups = (\[[^\]]+\])/.exec(patch)?.[1];
  assert.ok(tokenClash && patched);
  assert.deepEqual(JSON.parse(patched.replace(/\n\+/g, '')), JSON.parse(tokenClash.replaceAll("'", '"')));
});

test('the patched PokeTokenBar keeps writing the file the automatic save sync watches', () => {
  const changed = patch.split('\n').filter((line) => /^[+-](?![+-])/.test(line));
  for (const line of changed) assert.doesNotMatch(line, /companion-state\.json|AppStatePaths|PTB_STATE_DIR|Application Support|CFBundleIdentifier/, line);
  for (const script of [installer, builder]) assert.doesNotMatch(script, /companion-state\.json|com\.token-clash|Application Support|TokenClash\//);
});

test('every patch ships with its own version, which the installer bakes into the app for its update check', async () => {
  const { createHash } = await import('node:crypto');
  const release = JSON.parse(readFileSync(new URL('../../public/poketokenbar/version.json', import.meta.url), 'utf8'));
  const tag = /^TAG="v([\d.]+)"$/m.exec(builder)[1];
  assert.match(release.version, new RegExp(`^${tag.replaceAll('.', '\\.')}\\.\\d+$`), 'the official version plus a build number');
  assert.equal(release.patch, createHash('sha256').update(patch).digest('hex'), 'a changed patch needs a new version in version.json');
  assert.match(builder, /<key>CFBundleShortVersionString<\/key><string>\$VERSION<\/string>/);
  assert.match(builder, /plutil -extract version raw -o - "\$ROOT\/public\/poketokenbar\/version\.json"/);
  assert.match(patch, /tokenClashOriginKey = "TokenClashOrigin"/);
  assert.match(patch, /UserDefaults\.standard\.string\(forKey: tokenClashOriginKey\)/);
  assert.match(patch, /poketokenbar\/version\.json/);
});

test('the patched app signs in to Token Clash and uploads the save to the same endpoint as the Terminal sync', () => {
  assert.match(patch, /appendingPathComponent\("api\/sync"\)/);
  assert.match(patch, /"Basic " \+ Data\("\\\(name\):\\\(password\)"\.utf8\)\.base64EncodedString\(\)/);
  assert.match(patch, /minimumUploadInterval: TimeInterval = 300/);
});

test('the patched app signs in with GitHub through the web callback and uploads with the session it gets', () => {
  const callbackPath = webConstant('GITHUB_CALLBACK_PATH')?.slice(1);
  assert.ok(GITHUB_CALLBACK_SCHEME && GITHUB_STATE_PREFIX && callbackPath, 'web/auth/github.ts names the scheme, the state prefix and the path GitHub returns to');
  for (const shipped of [
    `static let githubCallbackScheme = "${GITHUB_CALLBACK_SCHEME}"`,
    `static let githubStatePrefix = "${GITHUB_STATE_PREFIX}"`,
    `case .session(_, let token): "${SESSION_AUTHORIZATION} " + token`,
    `appendingPathComponent("${callbackPath}")`,
    'appendingPathComponent("api/auth/github")',
    'appendingPathComponent("api/login/github")',
    'URLQueryItem(name: "code_challenge_method", value: "S256")',
  ]) assert.ok(patch.includes(shipped), shipped);
});

test('the patched app picks up the session the Terminal sync keeps in its files, and neither of them reads the Keychain', () => {
  const guide = readFileSync(new URL('../../web/pages/help/HackerGuide.tsx', import.meta.url), 'utf8');
  assert.match(guide, /\| plutil -extract token raw -o - - > \$\{SYNC_DIR\}\/sesion\)/);
  assert.match(guide, /const SYNC_DIR = '~\/Library\/Application\\\\ Support\/TokenClash';/);
  assert.doesNotMatch(guide, /security (find|add)-generic-password/, 'the Terminal sync never reads or stores the password in the Keychain');
  assert.match(guide, /security delete-generic-password -s token-clash -a "\$USUARIO"/, 'it removes the password an older setup left there');
  assert.match(patch, /appendingPathComponent\("usuario"\)/);
  assert.match(patch, /terminalSessionFile = "sesion"/);
  assert.match(patch, /appendingPathComponent\("TokenClash"\)/);
  assert.match(patch, /terminalSyncAgentName = "com\.token-clash\.sync\.plist"/);
  const tokenClashSync = /^diff --git a\/Sources\/PokeTokenBar\/Core\/TokenClashSync\.swift[\s\S]*?(?=^diff --git )/gm;
  const lastVersion = [...patch.matchAll(tokenClashSync)].at(-1)?.[0] ?? '';
  assert.ok(lastVersion);
  assert.match(lastVersion, /^-import Security$/m, 'the last change to the sync drops the Keychain');
  assert.doesNotMatch(lastVersion, /^\+.*SecItem/m);
});

test('the update button of the patched app runs this same installer from the saved address', () => {
  assert.match(patch, /"\$1\/poketokenbar\/install\.sh" \| \/bin\/bash -s "\$1"/);
  assert.match(patch, /TokenClashInstaller\.run\(origin: origin\)/);
  assert.match(installer, /^\[\[ "\$FROM_THE_APP" == 1 \]\] \|\| quit_the_app$/m, 'the installer leaves the app that launched it running');
  assert.match(installer, /^\[\[ "\$FROM_THE_APP" == 1 \]\] \|\| open "\/Applications\/\$APP_NAME\.app"$/m, 'and reopens only an app it closed itself');
});

test('the patched app quits by itself after updating, since the installer leaves the app that launched it running', () => {
  assert.match(patch, /while \/bin\/kill -0 "\$1" 2>\/dev\/null; do \/bin\/sleep 0\.2; done\n\+    \/usr\/bin\/open "\$2"/);
  assert.match(patch, /guard TokenClashInstaller\.reopenAfterThisAppQuits\(\) else/);
  assert.match(patch, /NSApp\.terminate\(nil\)\n\+    }/);
});

test('the installer shows only its own messages, never the official build script', () => {
  for (const script of [installer, builder]) assert.doesNotMatch(script, /build-app\.sh/);
  assert.doesNotMatch(patch, /^diff --git a\/scripts\/build-app\.sh/m, 'the official build script stays untouched, since nothing runs it');
  assert.doesNotMatch(installer, /[ᄀ-ᇿ㄰-㆏가-힯]/, 'no Korean');
  assert.match(installer, /^download\(\) \{ \/usr\/bin\/curl -fsSL [^}]+ 2>>"\$WORK\/download\.log"; \}$/m, 'curl errors go to a log');
});

test('the patched app keeps its Token Clash sign-in in a file only the player can read, not in the Keychain that asks again after every build', () => {
  assert.match(patch, /appendingPathComponent\("poketokenbar-sign-in\.json"\)/);
  assert.match(patch, /attributes: \[\.posixPermissions: 0o600\]/);
  assert.match(patch, /static let live = file\(TokenClashSync\.defaultSecretsFile\(\)\)/);
});

test('the patched app trades the password for a session at the same login endpoint the web uses, and keeps only the session', () => {
  assert.match(patch, /appendingPathComponent\("api\/login"\)/);
  assert.match(patch, /withJSONObject: \["name": name, "password": password\]/);
  assert.match(patch, /guard let session = await openSession\(name: trainerName, password: password\),\n\+ +await upload\(with: session\) else \{ return false \}\n\+ +remember\(session\)/);
});

test('the installer downloads only over HTTPS, redirects included, except the version from a local server', () => {
  assert.match(installer, /--proto "\$1" --proto-redir "\$1"/);
  assert.match(installer, /download "\$PROTOCOL" "\$ORIGIN\/poketokenbar\/version\.json"/);
  assert.match(installer, /download "=https" "\$RELEASES\//);
  assert.doesNotMatch(installer, /download "\$PROTOCOL" "\$RELEASES/);
  assert.match(installer, /^PROTOCOL="=https"\n\[\[ "\$ORIGIN" == https:\/\/\* \]\] \|\| PROTOCOL="=http"$/m);
});

test('PokeTokenBar replaces an Eternamax with the same legendaries Token Clash does', async () => {
  const { SUCCESSOR_LEGENDARIES } = await import('../../dist/src/trainers/domain/eternamax.js');
  const table = /static let successorLegendaries = \[\n((?:\+ .*\n)+?)\+ {4}\]/.exec(patch)?.[1] ?? '';
  assert.deepEqual(table.match(/\d+/g)?.map(Number), SUCCESSOR_LEGENDARIES);
  assert.doesNotMatch(patch, /ownVariety\("eternamax"/);
});
