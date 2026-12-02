/**
 * Forhåndsvisning av lasteskjermen og hovedmenyen (`npm run menu`): det
 * levende malte bildet, overgangen fra lasting til meny, og uttoningen når
 * eventyret starter. Ingen 3D-verden lastes, så den åpner på et øyeblikk.
 */
import { menuArt } from '../ui/MenuArt';
import { Menus } from '../ui/Menus';
import { MapScreen } from '../ui/MapScreen';
import type { MapId } from '../game/maps';
import { DEFAULT_SETTINGS } from '../core/settings';
import { DEFAULT_BINDINGS } from '../core/keybinds';

const style = document.createElement('style');
style.textContent = `
  .menu-preview-world { display: grid !important; place-items: center; background: radial-gradient(ellipse at 50% 60%, #6f9a63, #2d4630); color: #f3ead2; font: 18px/1.6 system-ui, sans-serif; text-align: center; cursor: pointer; }
  .menu-preview-world b { color: #f5c96b; }
  .menu-preview-saves { position: fixed; top: 10px; right: 12px; z-index: 30; display: flex; align-items: center; gap: 6px; padding: 5px 6px 5px 12px; border-radius: 999px; background: rgba(14, 18, 34, 0.8); border: 1px solid rgba(245, 201, 107, 0.28); font: 12px system-ui, sans-serif; color: #c8bfa6; }
  .menu-preview-saves button { padding: 4px 10px; border-radius: 999px; border: 0; background: rgba(255, 244, 204, 0.08); color: #f3ead2; font: inherit; cursor: pointer; }
  .menu-preview-saves button.on { background: #f5c96b; color: #3a2410; font-weight: 700; }
  body.is-loading .menu-preview-saves { display: none; }
`;
document.head.append(style);

const art = menuArt()!;
let inMenu = true;

// --- Kartskjermen: «Start the adventure» åpner veien gjennom eventyret ---
// Forhåndsvisningen lagrer ingenting. Velg en lagring øverst til høyre (eller
// ?save=new|boss|won i adressen) for å se veien før og etter at Skogen er slått.
type FakeSave = 'new' | 'boss' | 'won';
const SAVES: Record<FakeSave, { label: string; cleared: MapId[]; bosses: boolean[]; bestTime: number; wins: number; fastestWin: number }> = {
  new: { label: 'New player', cleared: [], bosses: [false, false, false], bestTime: 0, wins: 0, fastestWin: 0 },
  boss: { label: 'Beaten 2 bosses', cleared: [], bosses: [true, true, false], bestTime: 1034, wins: 0, fastestWin: 0 },
  won: { label: 'Forest cleared', cleared: ['forest'], bosses: [true, true, true], bestTime: 1287, wins: 3, fastestWin: 1241 },
};
/** Valg for forhåndsvisningen når den vises som én selvstendig side (uten adresse-parametre). */
const embed = (window as { __menuPreview?: { open?: string; load?: number; save?: string } }).__menuPreview ?? {};
const query = new URLSearchParams(location.search);
const asked = (query.get('save') ?? embed.save ?? null) as FakeSave | null;
let fake: FakeSave = asked && asked in SAVES ? asked : 'boss';
let selectedMap: MapId = 'forest';
const map = new MapScreen(() => ({
  cleared: SAVES[fake].cleared,
  selected: selectedMap,
  info: () => ({ bossesBeaten: SAVES[fake].bosses, bestTime: SAVES[fake].bestTime, wins: SAVES[fake].wins, fastestWin: SAVES[fake].fastestWin }),
}));
map.onSelect = (id) => (selectedMap = id);
map.onStart = () => setMenu(false);

const switcher = document.createElement('div');
switcher.className = 'menu-preview-saves';
switcher.innerHTML = '<span>Preview save</span>' + (Object.keys(SAVES) as FakeSave[]).map((k) => `<button type="button" data-save="${k}">${SAVES[k].label}</button>`).join('');
const markSave = (): void => {
  for (const b of switcher.querySelectorAll('button')) b.classList.toggle('on', b.dataset.save === fake);
};
switcher.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  fake = b.dataset.save as FakeSave;
  markSave();
  if (map.open) map.show();
});
markSave();
document.body.append(switcher);
const menus = new Menus({ mode: 'survival' }, { ...DEFAULT_SETTINGS }, DEFAULT_BINDINGS, {
  onProfileChange: () => {},
  onStart: () => map.show(),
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
if (query.has('map') || embed.open === 'map') map.show();

// Later som spillet laster i et par sekunder, så lasteskjermen kan ses
const wait = Number(query.get('load') ?? embed.load ?? 3.5);
window.setTimeout(() => {
  const loading = document.getElementById('loading');
  loading?.classList.add('done');
  document.body.classList.remove('is-loading');
  window.setTimeout(() => loading?.remove(), 900);
}, wait * 1000);
