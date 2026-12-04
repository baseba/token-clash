import { tokensM } from '../../lib/format.ts';
import { animateOnce, coinCount, SHRED_STRIPS } from './recycling.ts';

export interface ShredderParts {
  mouth: HTMLElement;
  output: HTMLElement;
  tray: HTMLElement;
  gain: HTMLElement;
}

export interface Feeding {
  feed: HTMLImageElement;
  sink: Promise<unknown>;
  strips: Promise<unknown>;
}

const spread = (amount: number): number => (Math.random() - 0.5) * amount;

function shredStrip(output: HTMLElement, feed: HTMLImageElement, spriteUrl: string, i: number): Promise<unknown> {
  const strip = document.createElement('span');
  strip.className = 'shred-strip';
  Object.assign(strip.style, { left: `${(i / SHRED_STRIPS) * 100}%`, width: `${100 / SHRED_STRIPS}%`, backgroundImage: `url("${spriteUrl}")`, backgroundSize: `${SHRED_STRIPS * 100}% 100%`, backgroundPosition: `${(i / (SHRED_STRIPS - 1)) * 100}% 0` });
  output.append(strip);
  feed.addEventListener('load', () => (strip.style.backgroundImage = `url("${feed.currentSrc}")`));
  const sway = (i - (SHRED_STRIPS - 1) / 2) * 11 + spread(24);
  const spin = spread(70);
  return animateOnce(
    strip,
    [
      { transform: 'translateY(-105%) rotate(0deg)', opacity: 1 },
      { transform: `translate(${sway * 0.35}px, 15%) rotate(${spin * 0.3}deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${sway}px, 120%) rotate(${spin}deg)`, opacity: 1, offset: 0.75 },
      { transform: `translate(${sway * 1.2}px, 165%) rotate(${spin * 1.2}deg)`, opacity: 0 },
    ],
    { duration: 1400, delay: 300 + Math.random() * 260, easing: 'ease-in', fill: 'both' },
  ).then(() => strip.remove());
}

export function feedShredder(parts: ShredderParts, spriteUrl: string): Feeding {
  const feed = document.createElement('img');
  feed.className = 'shred-feed';
  feed.src = spriteUrl;
  feed.alt = '';
  feed.draggable = false;
  parts.mouth.append(feed);
  const sink = animateOnce(feed, [{ transform: 'translate(-50%, -8%) scale(1.05)' }, { transform: 'translate(-50%, 4%) rotate(-3deg)', offset: 0.2 }, { transform: 'translate(-50%, 130%) rotate(2deg)' }], { duration: 900, easing: 'cubic-bezier(.5, 0, .7, 1)', fill: 'forwards' });
  const strips = Promise.all([...Array(SHRED_STRIPS).keys()].map((i) => shredStrip(parts.output, feed, spriteUrl, i)));
  return { feed, sink, strips };
}

export function dropCoins(parts: ShredderParts, tokens: number): void {
  parts.gain.textContent = `+${tokensM(tokens)}`;
  void animateOnce(parts.gain, [{ transform: 'translate(-50%, 0) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, -18px) scale(1.15)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%, -40px) scale(1)', opacity: 0 }], { duration: 1500, easing: 'ease-out' });
  for (let i = 0; i < coinCount(tokens); i++) {
    const coin = document.createElement('span');
    coin.className = 'shred-coin';
    coin.setAttribute('aria-hidden', 'true');
    parts.tray.append(coin);
    const drift = spread(120);
    void animateOnce(
      coin,
      [
        { transform: 'translate(0, -70px) scale(.5) rotate(0deg)', opacity: 0 },
        { transform: `translate(${drift * 0.5}px, -40px) scale(1) rotate(180deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${drift}px, 0) scale(1) rotate(360deg)`, opacity: 1, offset: 0.75 },
        { transform: `translate(${drift}px, 0) scale(.9) rotate(360deg)`, opacity: 0 },
      ],
      { duration: 1200, delay: 450 + i * 60, easing: 'cubic-bezier(.3, .7, .4, 1)', fill: 'both' },
    ).then(() => coin.remove());
  }
}
