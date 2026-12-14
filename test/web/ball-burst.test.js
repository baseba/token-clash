import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockRise, motionFrame, revealBlocks } from '../../public/ball-burst.js';

const maskOf = (rows) => (x, y) => rows[y]?.[x] === '#';

test('a revealed sprite splits into the blocks that hold a visible pixel, inside its bounding box', () => {
  const sprite = maskOf(['......', '..#...', '..##..', '....#.']);
  const { blocks, box } = revealBlocks(sprite, 6, 4, 2);
  assert.deepEqual(blocks, [{ x: 2, y: 0 }, { x: 2, y: 2 }, { x: 4, y: 2 }]);
  assert.deepEqual(box, { x: 2, y: 0, width: 4, height: 4 });
});

test('an empty sprite has no blocks to reveal', () => {
  const { blocks, box } = revealBlocks(() => false, 4, 4, 2);
  assert.deepEqual(blocks, []);
  assert.equal(box.width, 0);
});

test('blocks rise from the feet: the lowest block comes first and the top one last', () => {
  const box = { x: 0, y: 10, width: 8, height: 20 };
  const feet = blockRise({ x: 0, y: 28 }, box);
  const head = blockRise({ x: 0, y: 10 }, box);
  assert.ok(feet < head);
  assert.equal(head, 1);
  assert.equal(blockRise({ x: 0, y: 0 }, { x: 0, y: 0, width: 0, height: 0 }), 0);
});

test('an animated sprite shows the frame its clock is on, and loops', () => {
  const motion = { frames: [{ image: 'first', start: 0 }, { image: 'second', start: 100 }, { image: 'third', start: 250 }], length: 300 };
  assert.equal(motionFrame(motion, 0).image, 'first');
  assert.equal(motionFrame(motion, 120).image, 'second');
  assert.equal(motionFrame(motion, 299).image, 'third');
  assert.equal(motionFrame(motion, 310).image, 'first');
  assert.equal(motionFrame(null, 50), null);
});
