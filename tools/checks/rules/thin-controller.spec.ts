import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseFiles } from '../testing/program.js';
import { thinController } from './thin-controller.js';

const CONTROLLER = 'src/shop/interface/shop.controller.ts';
const DECORATORS = 'declare function Controller(path?: string): ClassDecorator;\ndeclare function Get(path?: string): MethodDecorator;\n';
const USE_CASE = { 'src/shop/application/shop.service.ts': 'export class ShopService { list(owner: string) { return [owner]; } }' };
const DOMAIN = { 'src/shop/domain/item.ts': 'export interface Item { name: string }\nexport const priceOf = (item: Item) => item.name.length;' };

const keys = (code: string, files: Record<string, string> = {}, path = CONTROLLER) =>
  diagnoseFiles(thinController, { ...USE_CASE, ...DOMAIN, ...files, [path]: `${DECORATORS}${code}` }).map((diagnostic) => diagnostic.key);

test('a controller that reads the request and returns what its use case answers is thin', () => {
  const code = [
    "import { ShopService } from '../application/shop.service.js';",
    "import type { Item } from '../domain/item.js';",
    "import { type Item as Same } from '../domain/item.js';",
    "@Controller('api/shop')",
    'export class ShopController {',
    '  constructor(private readonly shop: ShopService) {}',
    "  @Get(':owner')",
    '  list(owner: string, response: { set(headers: Record<string, string>): void }) {',
    "    response.set({ 'Cache-Control': 'no-store' });",
    '    const items: (Item | Same)[] = [];',
    '    return { items, owned: this.shop.list(owner.trim()) };',
    '  }',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a value imported from a domain or infrastructure folder is reported on its import', () => {
  const code = [
    "import { priceOf } from '../domain/item.js';",
    "import { type Item, priceOf as cost } from '../domain/item.js';",
    "import * as items from '../domain/item.js';",
    "import '../infrastructure/shop.repository.js';",
    'export const quote = (item: Item) => [priceOf(item), cost(item), items.priceOf(item)];',
  ].join('\n');
  const repository = { 'src/shop/infrastructure/shop.repository.ts': 'export const table = 1;' };
  assert.deepEqual(keys(code, repository), [
    `${CONTROLLER}::<module>::import(../domain/item.js)`,
    `${CONTROLLER}::<module>::import(../domain/item.js)#2`,
    `${CONTROLLER}::<module>::import(../domain/item.js)#3`,
    `${CONTROLLER}::<module>::import(../infrastructure/shop.repository.js)`,
  ]);
});

test('a folder whose name only ends in domain is not the domain layer', () => {
  assert.deepEqual(keys("import { region } from '../subdomain/region.js';\nexport const here = region;", { 'src/shop/subdomain/region.ts': "export const region = 'kanto';" }), []);
});

test('every throw in a controller file is reported, in a method or in a helper beside the class', () => {
  const code = [
    'function checked(id: string) { if (id === "") throw new Error("empty"); return id; }',
    '@Controller()',
    'export class ShopController {',
    '  @Get()',
    '  find(id: string) {',
    '    if (id.length > 20) throw new Error("too long");',
    '    if (id.length > 10) throw new Error("long");',
    '    return checked(id);',
    '  }',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), [`${CONTROLLER}::checked::throw`, `${CONTROLLER}::ShopController.find::throw`, `${CONTROLLER}::ShopController.find::throw#2`]);
});

test('a controller that injects something other than a use case of an application folder is reported per dependency', () => {
  const code = [
    "import { ShopService } from '../application/shop.service.js';",
    'class Clock { now() { return 0; } }',
    "@Controller('api/shop')",
    'export class ShopController {',
    '  constructor(private readonly shop: ShopService, private readonly clock: Clock, readonly label: string) {}',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), [`${CONTROLLER}::ShopController.constructor::inject(Clock)`, `${CONTROLLER}::ShopController.constructor::inject(string)`]);
});

test('an optional use case, or a type an application folder builds from one, is a use case too', () => {
  const code = [
    "import { ShopService } from '../application/shop.service.js';",
    "import type { ShopReader } from '../application/shop-reader.js';",
    '@Controller()',
    'export class ShopController {',
    '  constructor(private readonly shop?: ShopService, private readonly reader: ShopReader | null = null) {}',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code, { 'src/shop/application/shop-reader.ts': "import { ShopService } from './shop.service.js';\nexport type ShopReader = Pick<ShopService, 'list'>;" }), []);
});

test('an application folder outside src/ is not a use case of this project', () => {
  const code = "import { Vendored } from '../../../vendor/src/shop/application/vendored.js';\n@Controller()\nexport class ShopController { constructor(readonly vendored: Vendored) {} }";
  assert.deepEqual(keys(code, { 'vendor/src/shop/application/vendored.ts': 'export class Vendored {}' }), [`${CONTROLLER}::ShopController.constructor::inject(Vendored)`]);
});

test('the dependency in a key is written on one line, so the allow file reads it back', () => {
  const code = '@Controller()\nexport class ShopController {\n  constructor(readonly prices: Map<\n    string,\n    number\n  >) {}\n}';
  assert.deepEqual(keys(code), [`${CONTROLLER}::ShopController.constructor::inject(Map<string,number>)`]);
});

test('an overloaded constructor is judged by its implementation', () => {
  const code = [
    "import { ShopService } from '../application/shop.service.js';",
    '@Controller()',
    'export class ShopController {',
    '  constructor(label: string);',
    '  constructor(private readonly shop: ShopService = new ShopService()) {}',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('only a class marked @Controller has its constructor judged', () => {
  assert.deepEqual(keys('class Clock { now() { return 0; } }\nexport class Helper { constructor(readonly clock: Clock) {} }'), []);
});

test('files that are not controllers of src/ are left to the other rules', () => {
  const code = "import { priceOf } from '../domain/item.js';\nexport function cost() { if (priceOf({ name: '' }) === 0) throw new Error('free'); return 1; }";
  assert.deepEqual(keys(code, {}, 'src/shop/application/shop-prices.ts'), []);
  assert.deepEqual(keys(code, {}, 'web/shop/shop.controller.ts'), []);
});
