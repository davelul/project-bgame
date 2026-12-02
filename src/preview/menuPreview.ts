/**
 * Forhåndsvisning av lasteskjermen og hovedmenyen (`npm run menu`): det
 * levende malte bildet, overgangen fra lasting til meny, og uttoningen når
 * eventyret starter. Ingen 3D-verden lastes, så den åpner på et øyeblikk.
 */
import { menuArt } from '../ui/MenuArt';
import { Menus } from '../ui/Menus';
import { MapScreen } from '../ui/MapScreen';
import { TalentScreen } from '../ui/TalentScreen';
import type { MapId } from '../game/maps';
import { claimGoals, learnTalent, newMeta, type MetaState, type TalentId } from '../game/meta';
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
  .talents { padding-top: 52px !important; }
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

// --- Oppgraderingstreet: «Upgrades» åpner treet med en liksom-lagring per valg ---
// (ingenting lagres; bytt lagring øverst til høyre, eller ?talents i adressen)
function fakeMeta(kind: FakeSave): MetaState {
  const m = newMeta();
  const spend = (ids: [TalentId, number][]): void => {
    for (const [id, n] of ids) for (let i = 0; i < n; i++) learnTalent(m, id);
  };
  if (kind === 'new') {
    m.level = 4;
    m.exp = 60;
    claimGoals(m, { time: 200, level: 6, elites: 0, bosses: [] });
  } else if (kind === 'boss') {
    m.level = 38;
    m.exp = 900;
    m.runs = 14;
    m.bossesBeaten = [0, 1];
    m.items = ['slimeCrown', 'spiderSilk'];
    m.unlockedSpells = ['force', 'fire', 'shield', 'slimePulse', 'teleport'];
    claimGoals(m, { time: 1034, level: 31, elites: 9, bosses: m.bossesBeaten });
    spend([['arcanePower', 5], ['blastArea', 5], ['haste', 3], ['crit', 2], ['forceMastery', 2], ['vitality', 5], ['armor', 4], ['heartSpring', 2], ['swift', 3], ['magnet', 5], ['wisdom', 4]]);
  } else {
    m.level = 128;
    m.exp = 5200;
    m.runs = 41;
    m.bossesBeaten = [0, 1, 2];
    m.items = ['slimeCrown', 'spiderSilk', 'trollTooth'];
    m.unlockedSpells = ['force', 'fire', 'shield', 'slimePulse', 'teleport', 'solarBeam'];
    m.mapsCleared = ['forest'];
    claimGoals(m, { time: 1287, level: 48, elites: 30, bosses: m.bossesBeaten });
    spend([
      ['arcanePower', 5], ['blastArea', 5], ['haste', 5], ['crit', 5], ['forceMastery', 5], ['fireMastery', 5], ['passiveMastery', 3], ['giantBreaker', 5], ['critMass', 3], ['doubleCast', 1], ['soulBurst', 2], ['archmage', 1],
      ['vitality', 5], ['armor', 5], ['fleetLung', 3], ['heartSpring', 5], ['closeCall', 3], ['blastWard', 1], ['luck', 3], ['eliteFeast', 5], ['vitality2', 5], ['aegisMastery', 2], ['secondChance', 1],
      ['swift', 5], ['magnet', 5], ['wisdom', 5], ['reroll', 3], ['banish', 2], ['prepared', 2], ['blinkMastery', 3], ['fortune', 5], ['treasureSense', 2], ['eliteBounty', 3], ['wideChoice', 1],
    ]);
  }
  return m;
}
const metas: Record<FakeSave, MetaState> = { new: fakeMeta('new'), boss: fakeMeta('boss'), won: fakeMeta('won') };
const talents = new TalentScreen(() => metas[fake]);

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
  if (talents.open) talents.show();
});
markSave();
document.body.append(switcher);
const menus = new Menus({ mode: 'survival' }, { ...DEFAULT_SETTINGS }, DEFAULT_BINDINGS, {
  onProfileChange: () => {},
  onStart: () => map.show(),
  onTalents: () => talents.show(),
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
if (query.has('talents') || embed.open === 'talents') talents.show();

// Later som spillet laster i et par sekunder, så lasteskjermen kan ses
const wait = Number(query.get('load') ?? embed.load ?? 3.5);
window.setTimeout(() => {
  const loading = document.getElementById('loading');
  loading?.classList.add('done');
  document.body.classList.remove('is-loading');
  window.setTimeout(() => loading?.remove(), 900);
}, wait * 1000);
