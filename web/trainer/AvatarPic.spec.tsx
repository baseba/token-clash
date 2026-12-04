import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { AvatarPic, TrainerImg } from './AvatarPic.tsx';

afterEach(cleanup);

test('a trainer image is the lazy, undraggable portrait at its versioned address, with any extra class', () => {
  const img = render(() => <TrainerImg trainer="red" class="big" />).container.querySelector('img')!;
  expect(img.className).toBe('trainer-img big');
  expect(img.getAttribute('src')).toBe('/trainers/red.png?v=test');
  expect([img.getAttribute('alt'), img.getAttribute('draggable'), img.getAttribute('loading')]).toEqual(['', 'false', 'lazy']);
  expect(render(() => <TrainerImg trainer="red" />).container.querySelector('img')!.className).toBe('trainer-img');
});

test('an avatar is small by default, takes the other sizes and the frame ring, and stays out of the accessibility tree', () => {
  const avatar = (view: { container: HTMLElement }) => view.container.querySelector('.avatar')!;
  const small = avatar(render(() => <AvatarPic avatar="red" />));
  expect(small.className).toBe('avatar avatar-sm');
  expect(small.getAttribute('aria-hidden')).toBe('true');
  expect(small.querySelector('.avatar-clip > img.trainer-img')?.getAttribute('src')).toBe('/trainers/red.png?v=test');
  expect(avatar(render(() => <AvatarPic avatar="red" size="lg" frame="gold" />)).className).toBe('avatar avatar-lg ring-gold');
  expect(avatar(render(() => <AvatarPic avatar="red" size="md" />)).className).toBe('avatar avatar-md');
});

test('without a trainer there is no avatar', () => {
  expect(render(() => <AvatarPic avatar={null} />).container.innerHTML).toBe('');
});
