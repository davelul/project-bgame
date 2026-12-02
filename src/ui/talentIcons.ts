/**
 * Et lite ikon for hvert talent i oppgraderingstreet, tegnet i samme flate
 * stil som kort-ikonene. Mestringstalentene låner ikonet til formelen sin.
 */
import type { TalentId } from '../game/meta';
import { SPELL_ICONS } from './spellIcons';

const svg = (body: string): string => `<svg viewBox="0 0 48 48">${body}</svg>`;

const HEART = (fill = '#ff6b81', dark = '#e8455f'): string =>
  `<polygon points="24,42 6,24 5,14 11,7 18,6 24,12" fill="${dark}"/><polygon points="24,42 42,24 43,14 37,7 30,6 24,12" fill="${fill}"/>`;
const SHIELD = `<polygon points="24,4 40,10 38,28 24,44 10,28 8,10" fill="#3fd29a"/><polygon points="24,4 40,10 38,28 24,44" fill="#24a57a"/>`;
const CARD = (x: number, y: number, rot: number, fill: string): string =>
  `<rect x="${x}" y="${y}" width="18" height="26" rx="3" fill="${fill}" stroke="#16223f" stroke-width="1.5" transform="rotate(${rot} ${x + 9} ${y + 13})"/>`;

export const TALENT_ICONS: Record<TalentId, string> = {
  // --- Damage ---
  arcanePower: svg(
    `<polygon points="24,3 29,18 45,18 32,28 37,44 24,34 11,44 16,28 3,18 19,18" fill="#ff8a4a"/><polygon points="24,12 27,21 36,21 29,27 32,36 24,30 16,36 19,27 12,21 21,21" fill="#ffd166"/>`,
  ),
  blastArea: svg(
    `<circle cx="24" cy="24" r="19" fill="none" stroke="#ff8a4a" stroke-width="4" stroke-dasharray="9 5"/><circle cx="24" cy="24" r="11" fill="none" stroke="#ffd166" stroke-width="4"/><circle cx="24" cy="24" r="4.5" fill="#fff4cc"/>`,
  ),
  haste: svg(
    `<polygon points="12,4 36,4 36,8 28,22 36,38 36,44 12,44 12,38 20,22 12,8" fill="#ff8a4a"/><polygon points="16,10 32,10 24,21" fill="#fff4cc"/><polygon points="24,28 32,40 16,40" fill="#ffd166"/>`,
  ),
  crit: svg(
    `<polygon points="24,2 28,17 44,14 31,24 44,34 28,31 24,46 20,31 4,34 17,24 4,14 20,17" fill="#ffdf3b"/><circle cx="24" cy="24" r="6" fill="#fff8d6"/>`,
  ),
  forceMastery: SPELL_ICONS.force,
  fireMastery: SPELL_ICONS.fire,
  passiveMastery: svg(
    `<circle cx="24" cy="24" r="17" fill="none" stroke="#ff8a4a" stroke-width="2.5" opacity=".7"/><circle cx="24" cy="24" r="7" fill="#ffd166"/><circle cx="24" cy="24" r="3" fill="#fff4cc"/><circle cx="24" cy="7" r="5" fill="#ff8a4a"/><circle cx="9.3" cy="32.5" r="5" fill="#ff8a4a"/><circle cx="38.7" cy="32.5" r="5" fill="#ff8a4a"/>`,
  ),
  giantBreaker: svg(
    `<rect x="21" y="18" width="6" height="27" rx="2" fill="#a86a3a"/><rect x="7" y="5" width="34" height="17" rx="4" fill="#ff8a4a"/><rect x="7" y="5" width="34" height="6" rx="3" fill="#ffd166"/><polygon points="22,22 26,22 28,29 24,27 21,30" fill="#fff4cc"/>`,
  ),
  critMass: svg(
    `<polygon points="24,3 43,22 24,45 5,22" fill="#ff8a4a"/><polygon points="24,3 43,22 24,22" fill="#ffd166"/><polygon points="24,13 27,20 34,22 27,24 24,32 21,24 14,22 21,20" fill="#fff8d6"/>`,
  ),
  staggeringBlows: svg(
    `<circle cx="24" cy="26" r="13" fill="#ff8a4a"/><circle cx="24" cy="26" r="13" fill="none" stroke="#c9502a" stroke-width="2"/><path d="M17 21l5 5-5 5M31 21l-5 5 5 5" fill="none" stroke="#fff4cc" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><polygon points="24,2 26,8 32,9 27,12 28,18 24,15 20,18 21,12 16,9 22,8" fill="#ffd166"/><polygon points="7,8 8.5,12 12.5,13 9,15 9.5,19 7,17 4.5,19 5,15 1.5,13 5.5,12" fill="#ffe9a8"/><polygon points="41,8 42.5,12 46.5,13 43,15 43.5,19 41,17 38.5,19 39,15 35.5,13 39.5,12" fill="#ffe9a8"/>`,
  ),
  doubleCast: svg(
    `<path d="M4 44 L15 25" stroke="#ff8a4a" stroke-width="5" stroke-linecap="round" opacity=".6"/><path d="M22 38 L30 22" stroke="#ffd166" stroke-width="4" stroke-linecap="round" opacity=".6"/><circle cx="19" cy="20" r="10" fill="#ff8a4a"/><circle cx="16" cy="17" r="4" fill="#ffe9a8"/><circle cx="35" cy="14" r="8" fill="#ffd166"/><circle cx="33" cy="12" r="3" fill="#fff8d6"/>`,
  ),
  soulBurst: svg(
    `<g stroke="#b9a2ff" stroke-width="3" stroke-linecap="round"><path d="M24 3v6M5 14l5 4M43 14l-5 4M4 33l6-2M44 33l-6-2"/></g><path d="M24 11c7 7 11 12 11 19a11 11 0 0 1-22 0c0-7 4-12 11-19z" fill="#b9a2ff"/><path d="M24 22c3 3 5 6 5 9a5 5 0 0 1-10 0c0-3 2-6 5-9z" fill="#f1eaff"/>`,
  ),
  archmage: svg(
    `<polygon points="26,3 37,33 11,33" fill="#8d6bff"/><polygon points="26,3 37,33 26,33" fill="#6f4fe0"/><ellipse cx="24" cy="36" rx="20" ry="6" fill="#6f4fe0"/><rect x="12" y="29" width="24" height="5" fill="#ffd166"/><polygon points="25,14 27,18 31,19 28,22 29,26 25,24 21,26 22,22 19,19 23,18" fill="#ffe9a8"/>`,
  ),
  // --- Survival ---
  vitality: svg(`${HEART()}<rect x="21" y="16" width="6" height="18" rx="1" fill="#fff"/><rect x="15" y="22" width="18" height="6" rx="1" fill="#fff"/>`),
  armor: svg(`${SHIELD}<polygon points="24,11 33,14.5 32,26 24,36 16,26 15,14.5" fill="#9af7d3" opacity=".55"/>`),
  fleetLung: svg(`<polygon points="28,4 11,26 23,26 19,44 37,20 25,20" fill="#48e5c2"/><polygon points="26,10 16,23 24,23 22,36 32,22 24,22" fill="#c9fff3"/>`),
  heartSpring: svg(
    `<circle cx="24" cy="24" r="20" fill="#3fd29a" opacity=".28"/><circle cx="24" cy="24" r="14" fill="none" stroke="#3fd29a" stroke-width="3"/><g transform="translate(9.6 10.4) scale(.6)">${HEART()}</g><circle cx="39" cy="9" r="3.5" fill="#9af7d3"/><circle cx="8" cy="40" r="2.8" fill="#9af7d3"/>`,
  ),
  closeCall: svg(
    `<g stroke="#3fd29a" stroke-width="3.5" stroke-linecap="round"><path d="M24 2v7M24 39v7M2 24h7M39 24h7M8 8l5 5M35 35l5 5M40 8l-5 5M13 35l-5 5"/></g><g transform="translate(12 12.5) scale(.5)">${HEART()}</g>`,
  ),
  blastWard: svg(
    `${SHIELD}<path d="M24 13c5 5 8 9 8 14a8 8 0 0 1-16 0c0-5 3-9 8-14z" fill="#ff8a4a"/><path d="M24 22c2 2 4 4 4 6a4 4 0 0 1-8 0c0-2 2-4 4-6z" fill="#ffe9a8"/>`,
  ),
  luck: svg(
    `<rect x="19" y="4" width="10" height="9" rx="1.5" fill="#e8f2ff"/><rect x="17" y="3" width="14" height="4" rx="2" fill="#c9a36a"/><path d="M18 13h12l8 16a10 10 0 0 1-9 15H19a10 10 0 0 1-9-15z" fill="#3fd29a"/><path d="M12.5 27h23l2.5 3a10 10 0 0 1-9 14H19a10 10 0 0 1-9-14z" fill="#ff6b81"/><circle cx="19" cy="34" r="2.5" fill="#ffd3da"/><circle cx="27" cy="38" r="1.8" fill="#ffd3da"/>`,
  ),
  eliteFeast: svg(
    `<polygon points="9,18 3,4 17,12" fill="#3fd29a"/><polygon points="39,18 45,4 31,12" fill="#3fd29a"/><path d="M9 24a15 15 0 0 1 30 0v8l-5 4v7H14v-7l-5-4z" fill="#eef4ff"/><circle cx="18" cy="25" r="4.5" fill="#24a57a"/><circle cx="30" cy="25" r="4.5" fill="#24a57a"/><rect x="19" y="36" width="3" height="7" fill="#24a57a"/><rect x="26" y="36" width="3" height="7" fill="#24a57a"/>`,
  ),
  vitality2: svg(
    `<g transform="translate(13 2) scale(.72)">${HEART('#ff9aaa', '#ff6b81')}</g><g transform="translate(0 13) scale(.72)">${HEART()}</g><rect x="14.5" y="24" width="5" height="14" rx="1" fill="#fff"/><rect x="10" y="28.5" width="14" height="5" rx="1" fill="#fff"/>`,
  ),
  aegisMastery: SPELL_ICONS.shield,
  secondChance: svg(
    `<path d="M5 20c0-7 8-12 14-6-3 0-5 2-6 5-3-1-6-1-8 1z" fill="#9af7d3"/><path d="M43 20c0-7-8-12-14-6 3 0 5 2 6 5 3-1 6-1 8 1z" fill="#9af7d3"/><g transform="translate(8 12) scale(.66)">${HEART()}</g><polygon points="24,19 30,27 26.5,27 26.5,34 21.5,34 21.5,27 18,27" fill="#fff"/>`,
  ),
  // --- Utility ---
  swift: svg(
    `<polygon points="14,10 26,10 26,30 40,34 40,40 12,40" fill="#7fd0ff"/><polygon points="14,10 20,10 20,40 12,40" fill="#4fa6e0"/><g stroke="#e9fbff" stroke-width="3" stroke-linecap="round"><path d="M2 20h8M4 28h7M2 36h8"/></g>`,
  ),
  magnet: svg(
    `<path d="M10 8v16a14 14 0 0 0 28 0V8h-9v16a5 5 0 0 1-10 0V8z" fill="#ff5a6e"/><rect x="10" y="6" width="9" height="7" fill="#e8f2ff"/><rect x="29" y="6" width="9" height="7" fill="#e8f2ff"/><polygon points="24,36 28,40 24,46 20,40" fill="#5fe8b0"/>`,
  ),
  wisdom: svg(
    `<polygon points="6,11 24,15 24,41 6,37" fill="#7aa8ff"/><polygon points="42,11 24,15 24,41 42,37" fill="#4f7fe0"/><polygon points="24,4 27,9 32,10 28,13 29,18 24,15 19,18 20,13 16,10 21,9" fill="#ffd166"/>`,
  ),
  reroll: svg(
    `<path d="M39 21a15.5 15.5 0 0 0-28-6" fill="none" stroke="#7aa8ff" stroke-width="5" stroke-linecap="round"/><polygon points="5,7 15,17 3,20" fill="#7aa8ff"/><path d="M9 27a15.5 15.5 0 0 0 28 6" fill="none" stroke="#ffd166" stroke-width="5" stroke-linecap="round"/><polygon points="43,41 33,31 45,28" fill="#ffd166"/>`,
  ),
  banish: svg(
    `${CARD(15, 9, -6, '#7aa8ff')}<g stroke="#ff5a6e" stroke-width="5.5" stroke-linecap="round"><path d="M10 10l28 28M38 10L10 38"/></g>`,
  ),
  prepared: svg(
    `${CARD(8, 13, -12, '#4f7fe0')}${CARD(19, 9, 6, '#7aa8ff')}<circle cx="35" cy="35" r="10" fill="#ffd166"/><rect x="33" y="29" width="4" height="12" rx="1" fill="#3a2410"/><rect x="29" y="33" width="12" height="4" rx="1" fill="#3a2410"/>`,
  ),
  blinkMastery: SPELL_ICONS.teleport,
  fortune: svg(
    `<path d="M24 26c2 6 4 12 9 18" fill="none" stroke="#24a57a" stroke-width="3.5" stroke-linecap="round"/><circle cx="16" cy="15" r="9" fill="#5fe8b0"/><circle cx="32" cy="15" r="9" fill="#3fd29a"/><circle cx="16" cy="29" r="9" fill="#3fd29a"/><circle cx="32" cy="29" r="9" fill="#5fe8b0"/><circle cx="24" cy="22" r="4" fill="#ffd166"/>`,
  ),
  treasureSense: svg(
    `<polygon points="14,7 34,7 45,20 24,45 3,20" fill="#c58bff"/><polygon points="14,7 34,7 30,20 18,20" fill="#e6ccff"/><polygon points="3,20 18,20 24,45" fill="#a86bf0"/><polygon points="45,20 30,20 24,45" fill="#8f52dc"/><polygon points="38,3 39.5,7 43.5,8.5 39.5,10 38,14 36.5,10 32.5,8.5 36.5,7" fill="#fff8d6"/>`,
  ),
  eliteBounty: svg(
    `<polygon points="14,3 22,3 26,20 18,22" fill="#4f7fe0"/><polygon points="34,3 26,3 22,20 30,22" fill="#7aa8ff"/><circle cx="24" cy="31" r="14" fill="#ffd166"/><circle cx="24" cy="31" r="10.5" fill="#f5b942"/><polygon points="24,22 26.6,28 33,28.5 28,32.5 29.800,39 24,35.300 18.200,39 20,32.5 15,28.5 21.400,28" fill="#fff4cc"/>`,
  ),
  wideChoice: svg(`${CARD(3, 15, -24, '#4f7fe0')}${CARD(11, 11, -8, '#7aa8ff')}${CARD(19, 11, 8, '#4f7fe0')}${CARD(27, 15, 24, '#ffd166')}`),
  treasure: svg(
    `<path d="M6 22a18 12 0 0 1 36 0z" fill="#c98a45"/><rect x="6" y="22" width="36" height="20" rx="2" fill="#a86a3a"/><rect x="6" y="20" width="36" height="5" fill="#ffd166"/><rect x="12" y="10" width="4" height="32" fill="#ffd166" opacity=".8"/><rect x="32" y="10" width="4" height="32" fill="#ffd166" opacity=".8"/><rect x="20" y="19" width="8" height="10" rx="2" fill="#fff4cc"/><circle cx="24" cy="24" r="2" fill="#3a2410"/>`,
  ),
};
