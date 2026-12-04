import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../../../state/audio.ts';
import { forgetSession } from '../../../../auth/session.ts';
import { challengeOf, FakeSocket, mountBattle, ownParty, prepSide, previewOf, seenParty, settleTimers, signIn, stopFollowingLinks } from '../battle.setup.tsx';
import type { PrepSide } from '../battle.ts';
import { REROLL_BANNER_MS, REROLL_MS, ROLL_START_MS, ROLL_STEP_MS, ROLL_TAIL_MS, rolledRooms } from './prep.ts';

const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.textContent);
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((element) => element.textContent?.trim() === label)!;

beforeEach(() => {
  forgetSession();
  rolledRooms.clear();
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(music, 'play').mockImplementation(() => undefined);
  vi.spyOn(music, 'sfx').mockImplementation(() => undefined);
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openPrep(frame = previewOf()) {
  signIn();
  const page = await mountBattle(challengeOf());
  page.room().open();
  await page.receive(frame);
  return page;
}

const ownCards = (main: HTMLElement) => [...main.querySelectorAll<HTMLElement>('.prep-side.mine .prep-card')];
const dialogOf = (main: HTMLElement) => main.parentElement!.querySelector<HTMLDialogElement>('dialog.info-dlg')!;

test('the prep shows my six with moves, the rival six with matchups, the timer and its bar', async () => {
  const page = await openPrep();
  expect(page.main.querySelector('.status-line b')?.textContent).toBe(' Preparación de batalla');
  await settleTimers(200);
  expect(page.main.querySelector('.status-line .timer')?.textContent).toBe(' 60s');
  expect(page.main.querySelector<HTMLElement>('.prep-timer i')?.style.width).toBe('99.6667%');
  const mine = page.main.querySelector('.prep-side.mine')!;
  expect(mine.querySelector('h2')?.textContent).toBe('Elige 3 de tus 6');
  expect(mine.querySelector('p.muted.small')?.textContent).toBe('Toca uno para ver qué hace y elegirlo. El primero que elijas sale a pelear.');
  expect(ownCards(page.main)).toHaveLength(6);
  expect(ownCards(page.main)[0].className).toBe('prep-card own enter');
  expect(ownCards(page.main)[0].getAttribute('aria-label')).toBe('Pikachu: ver info y elegir');
  expect(ownCards(page.main)[0].querySelector('.prep-moves')?.textContent).toBe('Placaje · Ascuas · Danza Espada');
  const rival = page.main.querySelector('.prep-side.rival')!;
  expect(rival.querySelector('h2 .who-pill')?.textContent).toBe('MistyMisty');
  expect(rival.querySelector('.prep-chips')?.textContent).toBe(' 1 re-rollEligiendo…');
  expect(rival.querySelector<HTMLElement>('.reroll-chip')?.hidden).toBe(true);
  expect(rival.querySelector('.prep-card')?.className).toBe('prep-card seen enter');
  expect(rival.querySelector('.prep-card .matchup')?.textContent).toBe(' 0 0');
  expect(button(mine, 'Elige 3 · 0/3').disabled).toBe(true);
  await settleTimers(51_000);
  expect(page.main.querySelector('.status-line .timer')?.className).toBe('timer urgent');
});

test('picking through the info card numbers the order, broadcasts the draft, caps at three and sends the team', async () => {
  const page = await openPrep();
  const pick = async (index: number, label: string) => {
    fireEvent.click(ownCards(page.main)[index]);
    await settleTimers();
    const dialog = dialogOf(page.main);
    expect(dialog.open).toBe(true);
    fireEvent.click(button(dialog, label));
    await settleTimers();
    expect(dialog.open).toBe(false);
  };
  await pick(2, 'Elegir · sale 1º');
  expect(page.room().sent.at(-1)).toEqual({ type: 'choosing', picks: [2] });
  expect(music.sfx).toHaveBeenLastCalledWith('cry', { sprite: 'blastoise' });
  await pick(0, 'Elegir · sale 2º');
  await pick(4, 'Elegir · sale 3º');
  expect(page.room().sent.at(-1)).toEqual({ type: 'choosing', picks: [2, 0, 4] });
  expect(texts(page.main, '.prep-side.mine .prep-card .badge:not([hidden])')).toEqual(['2', '1', '3']);
  expect(ownCards(page.main)[2].classList.contains('chosen')).toBe(true);
  fireEvent.click(ownCards(page.main)[1]);
  await settleTimers();
  expect(button(dialogOf(page.main), 'Ya elegiste 3: quita uno primero').disabled).toBe(true);
  fireEvent.click(dialogOf(page.main).querySelector('.info-close')!);
  await settleTimers();
  await pick(0, 'Quitar del equipo (sale 2º)');
  expect(page.room().sent.at(-1)).toEqual({ type: 'choosing', picks: [2, 4] });
  await pick(1, 'Elegir · sale 3º');
  fireEvent.click(button(page.main, 'Continuar'));
  await settleTimers();
  expect(page.room().sent.at(-1)).toEqual({ type: 'pick', picks: [2, 4, 1] });
  const mine = page.main.querySelector('.prep-side.mine')!;
  expect(mine.querySelector('h2')?.textContent).toBe('Tu equipo para esta pelea');
  expect(mine.querySelector('.prep-foot')?.textContent).toBe('Esperando a Misty…');
  expect(ownCards(page.main)[0].className).toContain('benched');
  expect(ownCards(page.main)[0].getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(ownCards(page.main)[0]);
  await settleTimers();
  expect(button(dialogOf(page.main), 'Ya confirmaste tu equipo').disabled).toBe(true);
});

test('the pick button of an open info card stays the same node while rival frames arrive', async () => {
  const page = await openPrep();
  fireEvent.click(ownCards(page.main)[2]);
  await settleTimers();
  const dialog = dialogOf(page.main);
  expect(dialog.open).toBe(true);
  const before = dialog.querySelector('.prep-info-action button');
  expect(before?.textContent?.trim()).toBe('Elegir · sale 1º');
  await page.receive(previewOf({}, [{}, { draft: [1] }]));
  await settleTimers();
  expect(dialog.querySelector('.prep-info-action button')).toBe(before);
});

test('the rival draft and final picks show on their cards, and the info card of a rival shows the type matchup only', async () => {
  const page = await openPrep();
  await page.receive(previewOf({}, [{}, { draft: [1, 3] }]));
  const rival = page.main.querySelector('.prep-side.rival')!;
  expect(rival.querySelector('.prep-chips span:last-child')?.textContent).toBe('Eligiendo… 2/3');
  expect(rival.querySelectorAll('.prep-card.drafting')).toHaveLength(2);
  const revealed = previewOf({}, [{ ready: true, picks: [0, 1, 2] }, { ready: true, picks: [3, 1, 0] }]);
  revealed.preview.revealed = true;
  await page.receive(revealed);
  expect(page.main.querySelector('.status-line b')?.textContent).toBe(' ¡Todo listo!');
  expect(page.main.querySelector('.prep')?.className).toBe('prep is-revealed');
  expect(rival.querySelector('.prep-chips span:last-child')?.textContent).toBe(' Eligió estos 3');
  expect(texts(rival, '.prep-card .badge:not([hidden])')).toEqual(['3', '2', '1']);
  expect(rival.querySelectorAll('.prep-card.benched')).toHaveLength(3);
  expect(page.main.querySelector('.prep-side.mine .prep-foot')?.textContent).toBe('¡Los dos eligieron! La batalla parte en segundos.');
  fireEvent.click(rival.querySelector('.prep-card')!);
  await settleTimers();
  const card = dialogOf(page.main).querySelector('.prep-info-card')!;
  expect(card.querySelector('h2')?.textContent).toBe('Starmie ');
  expect(card.querySelector('.prep-matchup')?.textContent).toBe('Sin ventajas ni amenazas de tipo contra el otro equipo.');
  expect(card.querySelector('section:last-of-type p')?.textContent).toBe('Sus movimientos y su habilidad se descubren durante la pelea.');
  expect(card.querySelector('.prep-info-action')).toBeNull();
});

test('a random prep rolls the dice before showing the team, offers one re-roll and plays it for both players', async () => {
  const random = (sides = [{}, {}]) => {
    const frame = previewOf({}, sides);
    frame.preview.mode = 'random';
    return frame;
  };
  const page = await openPrep(random([{ canReroll: true }, { canReroll: true }]));
  expect(page.main.querySelector('.prep')?.className).toBe('prep rolling');
  expect(page.main.querySelector('.prep-side.mine h2')?.textContent).toBe(' Lanzando los dados…');
  expect(page.main.querySelectorAll('.prep-side.mine .prep-card.dice-slot')).toHaveLength(6);
  expect(page.main.querySelector('.prep-side.mine .prep-foot')?.textContent).toBe('Los dados están rodando…');
  await settleTimers(ROLL_START_MS);
  expect(page.main.querySelectorAll('.prep-side.mine .prep-card.dice-slot')).toHaveLength(5);
  expect(ownCards(page.main)[0].className).toBe('prep-card own reveal');
  expect(music.sfx).toHaveBeenCalledWith('reveal', { rate: 1 });
  await settleTimers(6 * ROLL_STEP_MS + ROLL_TAIL_MS);
  expect(page.main.querySelector('.prep')?.className).toBe('prep');
  expect(rolledRooms.has(challengeOf().id)).toBe(true);
  expect(page.main.querySelector('.prep-side.mine .reroll-note')?.textContent).toBe(' Tienes 1 re-roll, el único de esta preparación. Toca un Pokémon y cámbialo por otro de los dados. Tu rival verá que lo usaste.');
  fireEvent.click(ownCards(page.main)[3]);
  await settleTimers();
  fireEvent.click(button(dialogOf(page.main), 'Usar mi único re-roll en este Pokémon'));
  await settleTimers();
  expect(page.room().sent.at(-1)).toEqual({ type: 'reroll', index: 3 });
  const swapped = random([{ rerolled: 3, canReroll: false }, { canReroll: true }]);
  swapped.preview.sides[0].party[3] = { ...swapped.preview.sides[0].party[3], name: 'Gengar', sprite: 'gengar' };
  await page.receive(swapped);
  expect(page.main.querySelector('.reroll-banner.mine')?.textContent).toBe('⚅¡Usaste tu re-roll!Era el único de esta preparación.');
  expect(page.main.querySelector('.prep-side.mine .prep-card.reroll-die b')?.textContent).toBe('Re-roll…');
  await settleTimers(REROLL_MS);
  expect(ownCards(page.main)[3].querySelector('b')?.textContent).toBe('Gengar');
  expect(ownCards(page.main)[3].className).toContain('rerolled-in');
  expect(ownCards(page.main)[3].querySelector('.reroll-tag')?.textContent).toBe(' Re-roll');
  expect(music.sfx).toHaveBeenCalledWith('cry', { sprite: 'gengar' });
  expect(page.main.querySelector('.prep-side.mine .reroll-note')?.textContent).toBe(' Ya usaste tu re-roll. Era el único de esta preparación.');
  await settleTimers(REROLL_BANNER_MS - REROLL_MS);
  expect(page.main.querySelector('.reroll-banner')).toBeNull();
});

test('a watcher sees both sides from the left player and the choosing title', async () => {
  const page = await openPrep(previewOf({ you: null }));
  expect(page.main.querySelector('.status-line b')?.textContent).toBe(' Preparación de batalla · eligiendo');
  expect(page.main.querySelector('.prep-side.mine')).toBeNull();
  expect(texts(page.main, '.prep-side h2 .who-pill')).toEqual(['AshRed', 'MistyMisty']);
  expect([...page.main.querySelectorAll('.prep-side h2 .who-pill')].map((pill) => pill.className)).toEqual(['who who-pill by-me', 'who who-pill by-foe']);
});

test('leaving mid-roll stops every prep timer and sound', async () => {
  const frame = previewOf();
  frame.preview.mode = 'random';
  const page = await openPrep(frame);
  const timers = vi.getTimerCount();
  expect(timers).toBeGreaterThan(5);
  page.navigate('/');
  await settleTimers();
  vi.mocked(music.sfx).mockClear();
  await settleTimers(10_000);
  expect(music.sfx).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBeLessThan(timers - 5);
});

test('a revealed doubles side counts the four it picked', async () => {
  const revealed = previewOf({}, [{ needed: 4, ready: true, picks: [0, 1, 2, 3] }, { needed: 4, ready: true, picks: [3, 1, 0, 5] }]);
  revealed.preview.revealed = true;
  const page = await openPrep(revealed);
  expect(page.main.querySelector('.prep-side.rival .prep-chips span:last-child')?.textContent).toBe(' Eligió estos 4');
});

const duoPreview = (you: number | null, extra: Partial<PrepSide>[] = [{}, {}, {}, {}]) => {
  const frame = previewOf({ you }, extra);
  const [ash, misty] = frame.preview.sides;
  frame.preview.sides = [
    { ...ash, side: 0, needed: 2, ...(you === 2 ? { partner: true as const } : {}) },
    { ...misty, side: 1, needed: 2 },
    { ...prepSide('Brock', you === 0 ? seenParty() : ownParty(), extra[2]), trainerId: 'u3', side: 0, needed: 2, ...(you === 0 ? { partner: true as const } : {}) },
    { ...prepSide('Gary', seenParty(), extra[3]), trainerId: 'u4', side: 1, needed: 2 },
  ];
  return frame;
};

test('a duo prep shows my party, my partner next to me and both rivals across', async () => {
  const page = await openPrep(duoPreview(0, [{}, {}, { draft: [2] }, { ready: true }]));
  expect(page.main.querySelector('.prep')?.className).toBe('prep duo');
  expect(page.main.querySelector('.prep-side.mine h2')?.textContent).toBe('Elige 2 de tus 6');
  expect([...page.main.querySelectorAll('.prep > *')].map((element) => element.className)).toEqual(['card prep-side mine', 'card prep-side partner', 'vs-mark', 'card prep-side rival', 'card prep-side rival']);
  expect(texts(page.main, '.prep-side:not(.mine) h2 .who-pill')).toEqual(['BrockMisty', 'MistyMisty', 'GaryMisty']);
  expect(page.main.querySelector('.prep-side.partner .prep-chips span:last-child')?.textContent).toBe('Eligiendo… 1/2');
  expect(page.main.querySelectorAll('.prep-side.partner .prep-card.drafting')).toHaveLength(1);
  fireEvent.click(ownCards(page.main)[0]);
  await settleTimers();
  fireEvent.click(button(dialogOf(page.main), 'Elegir · sale 1º'));
  await settleTimers();
  fireEvent.click(ownCards(page.main)[1]);
  await settleTimers();
  fireEvent.click(button(dialogOf(page.main), 'Elegir · sale 2º'));
  await settleTimers();
  fireEvent.click(button(page.main, 'Continuar'));
  await settleTimers();
  await page.receive(duoPreview(0, [{ ready: true, picks: [0, 1] }, {}, {}, { ready: true }]));
  expect(page.main.querySelector('.prep-side.mine .prep-foot')?.textContent).toBe('Esperando a Misty…');
  await page.receive(duoPreview(0, [{ ready: true, picks: [0, 1] }, { ready: true }, { ready: true }, { ready: true }]));
  expect(page.main.querySelector('.prep-side.mine .prep-foot')?.textContent).toBe('¡Todos eligieron! La batalla parte en segundos.');
});

test('the partner seat sees the leader as its partner, and a watcher sees each pair on its own half', async () => {
  const partner = await openPrep(duoPreview(2));
  expect(texts(partner.main, '.prep-side.partner h2 .who-pill')).toEqual(['AshRed']);
  cleanup();
  const watcher = await openPrep(duoPreview(null));
  expect(texts(watcher.main, '.prep-side h2 .who-pill')).toEqual(['AshRed', 'BrockMisty', 'MistyMisty', 'GaryMisty']);
  expect([...watcher.main.querySelectorAll('.prep-side h2 .who-pill')].map((pill) => pill.className.replace('who who-pill ', ''))).toEqual(['by-me', 'by-me', 'by-foe', 'by-foe']);
});
