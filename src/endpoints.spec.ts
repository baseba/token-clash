import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { PROJECT_ROOT } from './shared/paths.js';

const E2E_SPEC = 'test/app.e2e-spec.ts';
const DYNAMIC = '\u0000';
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

interface Route {
  method: string;
  path: string;
  handler: string;
}

interface Request {
  method: string;
  path: string;
}

const asList = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : [String(value ?? '')]);

const joinPath = (prefix: string, path: string): string => `/${[prefix, path].flatMap((part) => part.split('/')).filter(Boolean).join('/')}`;

async function controllerRoutes(): Promise<Route[]> {
  const files = readdirSync(join(PROJECT_ROOT, 'src'), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.controller.ts'));
  const modules = await Promise.all(files.map(async (file) => ({ file, exports: Object.values(await import(pathToFileURL(join(import.meta.dirname, file.replace(/\.ts$/, '.js'))).href)) })));
  return modules.flatMap(({ file, exports }) =>
    exports.flatMap((controller) => {
      if (typeof controller !== 'function' || !Reflect.hasMetadata(PATH_METADATA, controller)) return [];
      const prototype: Record<string, unknown> = controller.prototype;
      return Object.getOwnPropertyNames(prototype).flatMap((name) => {
        const handler = prototype[name];
        if (typeof handler !== 'function' || !Reflect.hasMetadata(METHOD_METADATA, handler)) return [];
        const method = RequestMethod[Number(Reflect.getMetadata(METHOD_METADATA, handler))];
        const prefixes = asList(Reflect.getMetadata(PATH_METADATA, controller));
        const paths = asList(Reflect.getMetadata(PATH_METADATA, handler));
        return prefixes.flatMap((prefix) => paths.map((path) => ({ method, path: joinPath(prefix, path), handler: `src/${file} ${controller.name}.${name}` })));
      });
    }),
  );
}

function pathOf(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span) => DYNAMIC + span.literal.text).join('');
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = pathOf(node.left);
    const right = pathOf(node.right);
    if (right === undefined) return left === undefined ? undefined : left + DYNAMIC;
    return (left ?? DYNAMIC) + right;
  }
  return undefined;
}

function methodOf(options: ts.Expression | undefined): string | undefined {
  if (options === undefined) return 'GET';
  if (ts.isStringLiteral(options)) return HTTP_METHODS.has(options.text) ? options.text : undefined;
  if (!ts.isObjectLiteralExpression(options) || options.properties.some(ts.isSpreadAssignment)) return undefined;
  const method = options.properties.find((property) => property.name?.getText() === 'method');
  if (method === undefined) return 'GET';
  return ts.isPropertyAssignment(method) && ts.isStringLiteral(method.initializer) && HTTP_METHODS.has(method.initializer.text) ? method.initializer.text : undefined;
}

function requestsIn(code: string): Request[] {
  const source = ts.createSourceFile(E2E_SPEC, code, ts.ScriptTarget.Latest, true);
  const requests: Request[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.arguments.length > 0) {
      const path = pathOf(node.arguments[0])?.replace(new RegExp(`^${DYNAMIC}(?=/)`), '').split('?')[0];
      const method = methodOf(node.arguments[1]);
      if (path?.startsWith('/') && method !== undefined) requests.push({ method, path });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return requests;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function routePattern(path: string): RegExp {
  const segments = path.split('/').map((segment) => {
    if (segment.startsWith(':')) return '[^/]+';
    if (segment.startsWith('*')) return '.+';
    return escaped(segment);
  });
  return new RegExp(`^${segments.join('/')}/?$`);
}

const precedence = (route: Route): number => (route.path.includes('/*') ? 2 : route.method === 'ALL' ? 1 : 0);

function servedBy(request: Request, routes: Route[]): Route[] {
  const candidates = routes.filter((route) => (route.method === request.method || route.method === 'ALL') && routePattern(route.path).test(request.path));
  const first = Math.min(...candidates.map(precedence));
  return candidates.filter((route) => precedence(route) === first);
}

test('every route of every controller gets a request in test/app.e2e-spec.ts', async () => {
  const routes = await controllerRoutes();
  assert.ok(routes.some((route) => route.method === 'POST' && route.path === '/api/challenges/:id/accept'));
  const exercised = new Set(requestsIn(readFileSync(join(PROJECT_ROOT, E2E_SPEC), 'utf8')).flatMap((request) => servedBy(request, routes)));
  const missing = routes.filter((route) => !exercised.has(route)).map((route) => `  ${route.method} ${route.path}  (${route.handler})`);
  const howTo = `Add a step to ${E2E_SPEC} that calls each of these routes and checks what it answers. Write the path in the call itself (\`/api/x/\${id}\`) and the method as a literal ({ method: 'PUT' }): this spec reads them from the source.`;
  assert.deepEqual(missing, [], `${howTo}\n${missing.join('\n')}`);
});

test('a request in the e2e spec is read from a literal path and a literal method sent through a named function, never from a string method or an assertion', () => {
  const code = [
    "call('/api/me');",
    'call(`/api/tournaments/${id}/join?x=1`, { method: \'POST\', token });',
    "fetch(`${base}/b/${id}`);",
    "call('/api/tower/party/' + uid, { method: 'DELETE' });",
    "rejected('/api/me/look', 'PUT', { avatar: 'iris' });",
    "call('/api/me', { method, token });",
    "call('/api/me', { ...init });",
    'call(path, { method: \'PUT\' });',
    "assert.equal(returnTo, '/torre');",
    "assert.equal('/api/me', path);",
    "link.startsWith('/api/me');",
  ].join('\n');
  assert.deepEqual(requestsIn(code), [
    { method: 'GET', path: '/api/me' },
    { method: 'POST', path: `/api/tournaments/${DYNAMIC}/join` },
    { method: 'GET', path: `/b/${DYNAMIC}` },
    { method: 'DELETE', path: `/api/tower/party/${DYNAMIC}` },
    { method: 'PUT', path: '/api/me/look' },
  ]);
});

test('a request counts for the route that serves it: a named method before a catch-all method, both before a catch-all path', () => {
  const routes: Route[] = [
    { method: 'GET', path: '/api/me', handler: 'me' },
    { method: 'PUT', path: '/api/me/mons/:id', handler: 'update' },
    { method: 'ALL', path: '/api/me/mons/:id', handler: 'other' },
    { method: 'GET', path: '/', handler: 'home' },
    { method: 'GET', path: '/*path', handler: 'page' },
  ];
  const handlers = (method: string, path: string) => servedBy({ method, path }, routes).map((route) => route.handler);
  assert.deepEqual(handlers('GET', '/api/me'), ['me']);
  assert.deepEqual(handlers('PUT', `/api/me/mons/${DYNAMIC}`), ['update']);
  assert.deepEqual(handlers('GET', '/api/me/mons/nadie'), ['other']);
  assert.deepEqual(handlers('GET', '/'), ['home']);
  assert.deepEqual(handlers('GET', `/b/${DYNAMIC}`), ['page']);
  assert.deepEqual(handlers('POST', '/api/nadie'), []);
});
