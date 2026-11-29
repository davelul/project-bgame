# Project Wizard

Et fargerikt, lavpoly 3D-sandkassespill i nettleseren der du er en magiker i en magisk skog.
Bygget med [Three.js](https://threejs.org/) (grafikk), [Rapier](https://rapier.rs/) (fysikk), TypeScript og Vite.

## Kom i gang

Krever [Node.js](https://nodejs.org/) 20 eller nyere.

```bash
npm install
npm run dev
```

Åpne adressen som vises (vanligvis http://localhost:5173).

## Kontroller

| Tast | Handling |
| --- | --- |
| Klikk | Lås musa for å se rundt (etter start i menyen) |
| Venstre mus | Kraftstøt (sikt med siktet midt på skjermen) |
| W A S D | Gå |
| Shift | Løp |
| Space | Hopp (hold for høyere hopp) |
| V | Bytt mellom første- og tredjeperson |
| Musehjul | Zoom i tredjeperson |
| Esc | Pause (fortsett, tilbake til start, bytt magiker, innstillinger) |

Alle tastene kan endres under Innstillinger → Taster.

## Kommandoer

| Kommando | Hva den gjør |
| --- | --- |
| `npm run dev` | Starter utviklingsserver med automatisk oppdatering |
| `npm test` | Kjører enhetstester |
| `npm run build` | Typesjekker og bygger til `dist/` |
| `npm run preview` | Viser det bygde spillet på http://localhost:4173 |
| `npm run smoke` | Røyktest i ekte nettleser mot `preview` (krever `npx playwright install chromium` første gang) |

## Mappestruktur

```
src/
  core/      spill-løkke, hendelsesbuss
  render/    renderer, scene, kamera, lys
  physics/   Rapier-oppsett og kobling til 3D-objekter
  player/    spillerbevegelse, kamera og figur
  world/     terreng, trær, dam, gress, himmel
  ui/        HUD og menyer
```

## Publisering

Hver merge til `main` bygges og publiseres automatisk til GitHub Pages.
