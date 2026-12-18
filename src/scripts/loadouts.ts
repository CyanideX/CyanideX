import { copyButton } from './dom';

const picks = [...document.querySelectorAll<HTMLButtonElement>('.pick')];
const setups = [...document.querySelectorAll<HTMLElement>('.setup')];

function select(key: string) {
  for (const p of picks) p.setAttribute('aria-pressed', String(p.dataset.lo === key));
  for (const s of setups) s.hidden = s.dataset.lo !== key;
  history.replaceState(null, '', `#${key}`);
}

for (const p of picks) {
  p.addEventListener('click', () => select(p.dataset.lo!));
}

for (const b of document.querySelectorAll<HTMLButtonElement>('.sum__copy')) copyButton(b, () => b.dataset.copy!);

const start = location.hash.slice(1);
if (picks.some((p) => p.dataset.lo === start)) select(start);
