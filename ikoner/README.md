# Spell-ikoner (`ikoner/`)

Håndlagde vektorikoner (SVG, `viewBox="0 0 128 128"`) i felles Studio Ghibli × fantasi-RPG-stil — skarpe i alle størrelser fra `36px` spell bar til `128px+` talenttre og valgkort.

Forhåndsvisning av hele settet: [preview.png](./preview.png)

## Oversikt for Claude (`src/ui/spellIcons.ts`, spell bar, talenttre & valgkort)

| Filnavn | Foreslått `SpellId` | Navn | Kategori / Element |
| --- | --- | --- | --- |
| [force-blast.svg](./force-blast.svg) | `force` | Kraftstøt (Force Blast) | Aktiv · Kraft / Kinetisk |
| [fireball.svg](./fireball.svg) | `fire` | Ildkule (Fireball) | Aktiv (Lading) · Ild |
| [shield.svg](./shield.svg) | `shield` | Skjold (Shield) | Aktiv · Kraft / Beskyttelse |
| [teleport.svg](./teleport.svg) | `teleport` | Teleporter (Teleport) | Aktiv · Rom / Arkan |
| [cut.svg](./cut.svg) | `cut` | Dimensjonskutt (Cut) | Aktiv · Rom / Anime-kutt |
| [meteor.svg](./meteor.svg) | `meteor` | Meteor | Aktiv · Ild / Jord |
| [black-hole.svg](./black-hole.svg) | `void` | Svart Hull (Black Hole) | Aktiv · Mørke / Gravitasjon |
| [eclipse.svg](./eclipse.svg) | `eclipse` | Solformørkelse & Planetskred | Ultimate · Sol / Gravitasjon |
| [doomsday-mark.svg](./doomsday-mark.svg) | `doomsdayMark` | Dommedags-merke | Passiv (intervall) · Lys + Mørke |
| [star-halo.svg](./star-halo.svg) | `starHalo` | Stjerne-glorie | Passiv (intervall) · Lys |
| [abyss-carpet.svg](./abyss-carpet.svg) | `abyssCarpet` | Avgrunns-teppe | Aktiv AoE · Mørke |
| [sun-cathedral.svg](./sun-cathedral.svg) | `sunCathedral` | Sol-katedral | Aktiv AoE · Lys |

## Brukstips i Vite / TypeScript
- Kan importeres direkte som rå SVG-streng i `src/ui/spellIcons.ts` via Vite `?raw` (f.eks. `import forceIcon from '../../ikoner/force-blast.svg?raw';`) eller som URL (`import forceUrl from '../../ikoner/force-blast.svg';`).
- **Obs på unike SVG-ID-er ved inline-rendering:** Hvis flere ikoner rendres inline i samme DOM samtidig, har hvert ikon allerede **unike gradient- og clipPath-ID-er** (`force`, `fire`, `shield`, `tp`, `cut`, `meteor`, `void`, `eclipse`, `mark`, `halo`, `abyss`, `sun`) så de aldri kolliderer! (Hvis *samme* ikon vises flere steder inline samtidig, bruk `<img src={url}>` så nettleseren isolerer SVG-dokumentene.)
