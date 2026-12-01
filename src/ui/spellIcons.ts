import type { SpellId } from '../magic/spells';

/** Små lavpoly-ikoner for trylleformlene (SVG, 48×48). */
export const SPELL_ICONS: Record<SpellId, string> = {
  force: `<svg viewBox="0 0 48 48"><g stroke="#bff6ff" stroke-width="3" stroke-linecap="round"><path d="M24 4v7M24 37v7M4 24h7M37 24h7M10 10l5 5M33 33l5 5M38 10l-5 5M15 33l-5 5"/></g><polygon points="24,13 33,19 33,29 24,35 15,29 15,19" fill="#7ad8ff"/><polygon points="24,17 29,21 29,27 24,31 19,27 19,21" fill="#eafdff"/></svg>`,
  fire: `<svg viewBox="0 0 48 48"><polygon points="24,3 35,18 38,30 32,42 16,42 10,30 14,20 19,26" fill="#ff6a1a"/><polygon points="24,14 31,25 31,34 26,41 21,41 17,34 19,27 22,30" fill="#ffb347"/><polygon points="24,26 28,33 26,40 22,40 20,34" fill="#fff3b0"/></svg>`,
  shield: `<svg viewBox="0 0 48 48"><polygon points="24,4 40,10 38,28 24,44 10,28 8,10" fill="#5fc6ff"/><polygon points="24,4 40,10 38,28 24,44" fill="#3a9be0"/><polygon points="24,12 32,15 31,26 24,35" fill="#bdeaff"/></svg>`,
  teleport: `<svg viewBox="0 0 48 48"><ellipse cx="24" cy="26" rx="15" ry="18" fill="#6b3fd1"/><ellipse cx="24" cy="26" rx="10" ry="13" fill="#a36bff"/><ellipse cx="24" cy="26" rx="5" ry="7" fill="#f0dcff"/><polygon points="38,6 40,11 45,12 40,14 38,19 36,14 31,12 36,11" fill="#ffe27a"/></svg>`,
  cut: `<svg viewBox="0 0 48 48"><path d="M8 40 Q20 10 42 6 Q28 18 14 42 Z" fill="#dff7ff"/><path d="M8 40 Q20 10 42 6" stroke="#7ad8ff" stroke-width="3" fill="none"/></svg>`,
  meteor: `<svg viewBox="0 0 48 48"><polygon points="4,6 26,22 22,28" fill="#ff9a2e" opacity="0.8"/><polygon points="10,4 28,20 24,24" fill="#ffd25a" opacity="0.8"/><polygon points="30,20 40,22 44,32 38,42 26,42 20,32 22,24" fill="#8a6b5a"/><polygon points="30,20 40,22 36,30 26,30 22,24" fill="#b08d78"/></svg>`,
  void: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="#8b45d6" opacity="0.55"/><circle cx="24" cy="24" r="14" fill="#c9a6ff" opacity="0.5"/><circle cx="24" cy="24" r="10" fill="#0d0718"/></svg>`,
  eclipse: `<svg viewBox="0 0 48 48"><circle cx="24" cy="21" r="19" fill="#8c4dff" opacity="0.35"/><circle cx="24" cy="21" r="14" fill="#ffd04d" opacity="0.75"/><circle cx="24" cy="21" r="12" fill="#fff4c2"/><circle cx="24" cy="21" r="10.5" fill="#070412"/><ellipse cx="24" cy="22" rx="20" ry="6" transform="rotate(-16 24 22)" fill="none" stroke="#c084fc" stroke-width="2" stroke-dasharray="6 3"/><polygon points="12,44 16,38 21,41 18,46" fill="#8b8880"/><polygon points="29,43 34,37 38,42 33,46" fill="#77746d"/></svg>`,
};
