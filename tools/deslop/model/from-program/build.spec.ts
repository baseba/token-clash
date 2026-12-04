import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelOf } from '../../testing/models.js';
import { project } from '../../testing/workspace.js';
import { buildModel } from './build.js';
import { loadProject } from './load.js';

test('a file is a module, a directory its parent, and a file named as a directory is that directory', () => {
  const model = modelOf({
    'src/kernel.ts': 'export const TICK = 1;\n',
    'src/kernel/tasks/task-list.ts': 'export const MOST = 2;\n',
    'src/app.module.ts': 'export const NAME = 3;\n',
  });
  const homes = model.items.map((item) => `${model.tree.display(item.owner)}::${item.name}`);
  assert.deepEqual(homes, ['src::app.module::NAME', 'src::kernel::TICK', 'src::kernel::tasks::task-list::MOST']);
  assert.deepEqual(
    model.files.map((file) => [file.path, file.lines]),
    [
      ['src/app.module.ts', 1],
      ['src/kernel.ts', 1],
      ['src/kernel/tasks/task-list.ts', 1],
    ],
  );
});

test('in a TSX package a component is an item of its file, and its tag and props are uses of it', () => {
  const jsx = '{ "compilerOptions": { "jsx": "preserve", "moduleResolution": "bundler", "module": "ESNext", "allowImportingTsExtensions": true, "strict": true, "noEmit": true, "types": [] }, "include": ["web/**/*"] }';
  const directory = project({
    'tsconfig.web.json': jsx,
    'web/components/Badge.tsx': 'export function Badge(props: { label: string }) {\n  return <b>{props.label}</b>;\n}\n',
    'web/pages/Home.tsx': "import { Badge } from '../components/Badge.tsx';\n\nexport const Home = () => <Badge label=\"hi\" />;\n",
  });
  const model = buildModel(loadProject(directory, { project: 'tsconfig.web.json', package: 'web' }));
  const homes = model.items.map((item) => `${model.tree.display(item.owner)}::${item.name}`);
  assert.deepEqual(homes, ['web::components::Badge::Badge', 'web::pages::Home::Home']);
  const fromHome = model.references.filter((reference) => model.tree.display(reference.from) === 'web::pages::Home');
  assert.deepEqual([...new Set(fromHome.map((reference) => model.items[reference.item].name))], ['Badge']);
  assert.deepEqual(
    model.files.map((file) => [file.path, file.lines]),
    [
      ['web/components/Badge.tsx', 3],
      ['web/pages/Home.tsx', 3],
    ],
  );
});
