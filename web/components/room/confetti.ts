const CONFETTI_COLORS = ['#ffcf4a', '#ff7a9c', '#5ec8ff', '#4fd18b', '#b45ae0', '#ffffff'];
const CONFETTI_PIECES = 60;

export function confettiOn(host: HTMLElement): void {
  host.classList.add('has-confetti');
  for (let i = 0; i < CONFETTI_PIECES; i++) {
    const piece = document.createElement('i');
    piece.className = 'confetti';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    host.append(piece);
    piece.animate?.(
      [
        { transform: 'translateY(-10%) rotate(0deg)', opacity: 1 },
        { transform: `translateY(${host.clientHeight * 1.2 + 40}px) rotate(${360 + Math.random() * 540}deg)`, opacity: 0 },
      ],
      { duration: 1800 + Math.random() * 1400, delay: Math.random() * 600, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' },
    );
  }
}
