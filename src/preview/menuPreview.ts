/**
 * Forhåndsvisning av lasteskjermen og hovedmenyen (`npm run menu`): det
 * levende malte bildet, overgangen fra lasting til meny, og uttoningen når
 * eventyret starter. Ingen 3D-verden lastes, så den åpner på et øyeblikk.
 */
import { menuArt } from '../ui/MenuArt';
import { Menus } from '../ui/Menus';
import { DEFAULT_SETTINGS } from '../core/settings';
import { DEFAULT_BINDINGS } from '../core/keybinds';

const style = document.createElement('style');
style.textContent = `
  .menu-preview-world { display: grid !important; place-items: center; background: radial-gradient(ellipse at 50% 60%, #6f9a63, #2d4630); color: #f3ead2; font: 18px/1.6 system-ui, sans-serif; text-align: center; cursor: pointer; }
  .menu-preview-world b { color: #f5c96b; }
`;
document.head.append(style);

const art = menuArt()!;
let inMenu = true;
const menus = new Menus({ mode: 'survival' }, { ...DEFAULT_SETTINGS }, DEFAULT_BINDINGS, {
  onProfileChange: () => {},
  onStart: () => setMenu(false),
  onTalents: () => {},
  onResume: () => {},
  onRespawn: () => {},
  onMainMenu: () => setMenu(true),
  onSettingsChange: () => {},
  onBindingsChange: () => {},
});
menus.setTalentBadge(2);

function setMenu(on: boolean): void {
  inMenu = on;
  menus.showMain(on);
  art.show(on);
}
document.getElementById('app')!.addEventListener('click', () => !inMenu && setMenu(true));
window.addEventListener('keydown', (e) => e.code === 'Escape' && !inMenu && setMenu(true));

// Later som spillet laster i et par sekunder, så lasteskjermen kan ses
const wait = Number(new URLSearchParams(location.search).get('load') ?? 3.5);
window.setTimeout(() => {
  const loading = document.getElementById('loading');
  loading?.classList.add('done');
  document.body.classList.remove('is-loading');
  window.setTimeout(() => loading?.remove(), 900);
}, wait * 1000);
