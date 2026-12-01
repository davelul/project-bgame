# Concept Art, Animasjonsdesign & Kode-audit: Skogens Tre Sjefer

> **Formål:** Denne mappen inneholder visuell konseptkunst, angreps-storyboards, tekniske 3D/shader-spesifikasjoner og en detaljert kode-audit av de tre eksisterende sjefene i *Project Wizard* (`The Slime King`, `The Spider` og `The Troll`), tilpasset spillets nye håndmalte Studio Ghibli-stil.
>
> **Merk til implementering (Claude):** Eksisterende mekanikk, matematikk (`kingMath.ts`, `spiderBossMath.ts`, `trollBossMath.ts`) og fysikk-kollidering fungerer allerede godt og har enhetstester. Oppgraderingen bør derfor bevare eksisterende gameplay-tall og tilstandsmaskiner, og fokusere på **geometri, malte materialer/konturlinjer, nøkkelramme-animasjoner, telegraphs, VFX og dødssekvenser**.

---

## Mappeoversikt

| Kategori | Konseptark (Karakter / VFX) | Konseptark (Animasjon) | Teknisk spec & audit |
| --- | --- | --- | --- |
| **1. Slimkongen (The Slime King)** | [character-sheet.jpg](./slime-king/character-sheet.jpg) | [attack-animations.jpg](./slime-king/attack-animations.jpg) | [slime-king/spec.md](./slime-king/spec.md) |
| **2. Edderkoppdronningen (The Spider)** | [character-sheet.jpg](./spider-boss/character-sheet.jpg) | [attack-animations.jpg](./spider-boss/attack-animations.jpg) | [spider-boss/spec.md](./spider-boss/spec.md) |
| **3. Fjelltrollet (The Troll)** | [character-sheet.jpg](./troll-boss/character-sheet.jpg) + [forest-troll-reference.jpg](./troll-boss/forest-troll-reference.jpg) | [attack-animations.jpg](./troll-boss/attack-animations.jpg) + [forest-troll-death-reference.jpg](./troll-boss/forest-troll-death-reference.jpg) | [troll-boss/spec.md](./troll-boss/spec.md) |
| **4. Små Edderkopper & Spiderlings** | [character-sheet.jpg](./small-spiders/character-sheet.jpg) | *(inkludert i arket: lur, byks, død)* | [small-spiders/spec.md](./small-spiders/spec.md) |
| **5. Starter-skill: Kraftstøt (Force Blast)** | [force-blast.jpg](./spells/force-blast.jpg) | *(inkludert i arket: sikt → støt → rekyl)* | [spells/spec.md](./spells/spec.md) |
| **6. Ildkule (Fireball + Lading & Overføring)** | [fireball-vfx.jpg](./spells/fireball-vfx.jpg) | [fireball-casting.jpg](./spells/fireball-casting.jpg) | [spells/spec.md](./spells/spec.md) |
| **7. Dimensjonskutt (Anime Cut Magic)** | [cut-slash-vfx.jpg](./spells/cut-slash-vfx.jpg) | [cut-slash-casting.jpg](./spells/cut-slash-casting.jpg) | [spells/cut-magic-spec.md](./spells/cut-magic-spec.md) |
| **8. Ultimate: Solformørkelse & Planetskred** | [ultimate-eclipse-vfx.jpg](./spells/ultimate-eclipse-vfx.jpg) | [ultimate-eclipse-casting.jpg](./spells/ultimate-eclipse-casting.jpg) | [spells/ultimate-eclipse-spec.md](./spells/ultimate-eclipse-spec.md) |
| **9. Passiv: Dommedags-merke** | [doomsday-mark.jpg](./spells/doomsday-mark.jpg) | *(inkludert i arket + Lv 1–15 skalering)* | [spells/light-dark-spells-spec.md](./spells/light-dark-spells-spec.md) |
| **10. Passiv: Stjerne-glorie** | [star-halo.jpg](./spells/star-halo.jpg) | *(inkludert i arket + Lv 1–15 skalering)* | [spells/light-dark-spells-spec.md](./spells/light-dark-spells-spec.md) |
| **11. Aktiv AoE: Avgrunns-teppe** | *(venter på bildekvote — full spec klar)* | *(beskrevet i spec + Lv 1–15 skalering)* | [spells/light-dark-spells-spec.md](./spells/light-dark-spells-spec.md) |
| **12. Aktiv AoE: Sol-katedral** | *(venter på bildekvote — full spec klar)* | *(beskrevet i spec + Lv 1–15 skalering)* | [spells/light-dark-spells-spec.md](./spells/light-dark-spells-spec.md) |
| **Ikoner (alle 12 formler)** | [`../ikoner/preview.png`](../ikoner/preview.png) | — | [`../ikoner/README.md`](../ikoner/README.md) |
| **Meny & Innlastingsbakgrunn** | [menu-background.jpg](./menu/menu-background.jpg) | *(Ken Burns + ildfluer + overgang til 3D)* | [menu/spec.md](./menu/spec.md) |
| **Hytta i Skogen (Eksteriør & Interiør)** | [cottage-exterior.jpg](./buildings/cottage-exterior.jpg) | [cottage-interior.jpg](./buildings/cottage-interior.jpg) | [buildings/spec.md](./buildings/spec.md) |
| **Verdens-props (Kasser, Tønner & Steiner)** | [props-sheet.jpg](./props/props-sheet.jpg) | [props-destruction.jpg](./props/props-destruction.jpg) | [props/spec.md](./props/spec.md) |

---

## Overordnet Kode-audit & Stilkritikk (På tvers av alle tre sjefer)

### 1. Hovedfunn: Stilbrudd mot Milepæl 25–31
I commit `54d050b` ble skogen, himmelen, bygningene, trollmannen og alle vanlige monstre (`Slime.ts`, `Spider.ts`, `Troll.ts`, `Swarm.ts`) oppgradert til håndmalt Ghibli-estetikk med `solidPaint()` / `paintedMaterial()` (`src/world/painted/paint.ts`), myke konturlinjer (`addOutline()` i `src/world/painted/outline.ts`) og skulpturerte former (`gumdrop`, `boulder`, `apprentice/build.ts` + `apprentice/sdf.ts`).

**Alle tre sjefene + effektene og trofeene deres henger igjen i den gamle lavpoly-stilen:**
- `SlimeKing.ts`, `KingPuddles.ts`, `KingRings.ts`
- `SpiderBoss.ts`, `EggSac.ts`, `SpiderWebs.ts`
- `TrollBoss.ts`, `TrollHazards.ts`
- Trofeene `buildCrown()`, `buildSilk()`, `buildTooth()` og skattekistene i `Bosses.ts`

Alle disse bruker fortsatt `MeshStandardMaterial({ flatShading: true })` og udeformerte primitiver (`IcosahedronGeometry`, `DodecahedronGeometry`, `CylinderGeometry`, `ConeGeometry`) **uten konturlinjer**. Resultatet er at de viktigste møtene i spillet ser mer kantete og mindre polerte ut enn de små skogsmonstrene rundt dem.

### 2. Anbefalt material- og konturstrategi i dette repoet
Repoet har to beslektede Ghibli-materialsystemer:
1. **`solidPaint()` / `paintedMaterial()`** (`src/world/painted/paint.ts`) — brukt på hele verden og alle vanlige monstre.
   - **Fordel for sjefer:** Integrerer automatisk med dagslys/skumring (`uSunRef`, `uAmbRef`), skygger, `gloss` (skarpt malt glimt), `rim` (lyskant mot bakgrunn), `moss` (`normal.y`-basert mose), `strokes3d` (penselstrøk) og `Monster.ts` sitt eksisterende skadeblink (`MeshLambertMaterial` + `userData.glow`).
2. **`toon()` / `lineMaterial()` + `tube()` / `lathe()` / `sdf.ts`** (`src/player/apprentice/build.ts`, `sdf.ts`) — brukt på trollmannslærlingen.
   - **Fordel for sjefer:** `tube()`, `lathe()` og `boulder()` (`src/world/painted/boulder.ts`) er ideelle for å bygge organiske former (rot-skjegg, knudrete lemmer, buede edderkoppbein, fururøtter) som deretter kan bruke `solidPaint()`/`paintedMaterial()` (eller utvidede shader-uniformer som `uPetrifyProgress` / `uCrackProgress`) + fargetonede konturlinjer!
   - **Konturregel:** Unngå tykke helsvarte `#000000`-linjer. Bruk fargetonede mørke konturer:
     - Slimkongen: dyp skoggrønn `#1a3d24` (Fase 1) → mørk kirsebær `#4a1518` (Fase 2)
     - Edderkoppdronningen: dyp plomme-indigo `#171022` (med sterkt `rim: 0.45` så silhuetten ikke blir en svart klump!)
     - Fjelltrollet: varm mørkebrun/skifer `#2c241e` (som i `LINE.brown` / `outline.ts`)

### 3. Ytelses- og kodekvalitetsfunn (GC-allokeringer i hot paths)
Under gjennomgangen ble det funnet unødige per-frame/per-tick objektallokeringer som bør ryddes samtidig med oppgraderingen:
- **`TrollBoss.ts` (linje 1016–1018):** Oppretter 4–5 nye `THREE.Color`-objekter *hver eneste frame* i `update()` (`SKIN.clone()`, `new THREE.Color('#b8866a')`, `STONE.clone()`). Pre-alloker konstante basefarger én gang!
- **`TrollBoss.ts` (linje 475, 491, 564, 624, 701, 721):** Oppretter `new THREE.Vector3` / `new THREE.Color` i angreps- og burst-kode i stedet for å gjenbruke felt.
- **`SpiderBoss.ts` (linje 613):** Kaller `VENOM.clone().multiplyScalar(...)` opptil ~160 ganger per sekund under `venom`-sprut, samt `new THREE.Vector3` i `bite`/`stab`/`poison`/`touch`.
- **`SlimeKing.ts` (linje 659):** Bruker `Math.random()` i stedet for `this.rng()` for blunking.

### 4. Felles prinsipper for sjefsanimasjoner (Ghibli-følelse)
For at angrepene skal føles både rettferdige og filmatiske:
1. **Tydelig oppspenning (Anticipation):** Hvert angrep har en klar silhuett-endring *før* skaden skjer (kompresjon, løft, vridning, øye-glimt), som matcher eksisterende `*Windup`-tall i `*Math.ts`.
2. **Overlapping & Follow-through:** Kronen på Slimkongen, soppene/bakkroppen på Edderkoppen, og skjegget/furuene/klubba på Trollet skal henge litt etter kroppen med fjærdemping (`spring-damper`).
3. **Lesbare, håndmalte telegraphs:** Bytt ut flate `MeshBasicMaterial`-ringer og -kjegler med teksturerte/animerte malte varsler (pulserende børstestrøk-kant, syrebobler, sprekker som kryper framover) som matcher skogens estetikk.
4. **Minneverdige faseoverganger og dødssekvenser:** Alle tre sjefer har en 50 % HP fase-2-overgang og en unik død (deling i to, sluknende sopphage, 4-stegs forsteining og knusing).

---

## Anbefalt rekkefølge for implementering
1. **Fjelltrollet (`TrollBoss.ts` + `TrollHazards.ts`)** — størst visuelt løft (har både referanseark for skogstroll, boss-ark og 4-stegs forsteiningsdød).
2. **Slimkongen (`SlimeKing.ts` + `KingRings.ts` + `KingPuddles.ts`)** — rask å løfte med `gumdrop` + `solidPaint`, ekstremt sjarmerende animasjonsgevinst.
3. **Edderkoppdronningen (`SpiderBoss.ts` + `SpiderWebs.ts` + `EggSac.ts`)** — eksisterende IK er allerede råsterk; trenger hovedsakelig ny organisk bein/kroppsgeometri, lysere plomme-palett med `rim`, og oppgraderte VFX.
4. **Trofeer & Kister (`Bosses.ts`)** — oppgrader `buildCrown`, `buildSilk`, `buildTooth` og skattekisten til `solidPaint` + `addOutline` så alt matcher.
