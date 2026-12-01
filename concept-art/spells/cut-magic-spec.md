# Konsept & Kode-audit: Dimensjonskutt (Anime Cut Magic)

**Referansefiler:**
- Kast-animasjon & Retningsbestemt stavsveip: [cut-slash-casting.jpg](./cut-slash-casting.jpg)
- Anime VFX-progresjon (Snitt → Impact Frame → Tjukt AoE-kutt → Etterglød): [cut-slash-vfx.jpg](./cut-slash-vfx.jpg)
- Eksisterende kode: `src/magic/CutMagic.ts`, `src/magic/cutMath.ts`, `src/world/cut/WorldCutter.ts`, `src/player/apprentice/poses.ts`, `src/audio/CutSounds.ts`, `src/render/PostFx.ts`, `src/main.ts:1227-1268`

---

## 1. Kode-audit av dagens kuttemagi

### Hva som allerede er rått i repoet
- **Ekte 3D-CSG-slicing (`WorldCutter.slice` + `strokeWedge` i `cutMath.ts`):** Trær, kasser, hus og steiner kuttes *faktisk* i to fysiske halvdeler langs kuttplanet du tegner på skjermen, og monstre/svermer deles langs samme plan (`main.ts:1241-1246`).
- **Tegn-i-lufta-oppsettet (`CutMagic.ts`):** Har allerede 2D-canvas overlay med NDC-koordinater (`Stroke { ax, ay, bx, by }`), vinkel-beregning og `onStart` / `onStroke`-hooks.

### Hvorfor den føles tam i dag (og hvordan vi gjør den 100 % EPIC ANIME!)
1. **Alt skjer øyeblikkelig uten oppbygging (`main.ts:1234-1268`):** I samme øyeblikk du slipper knappen, kalles `worldCutter.slice()` og `monsters.cut()` med én gang — ingen 3D-rift i lufta, ingen dramatisk anime-pause, ingen impact frame og ingen camera shake!
2. **Stav-animasjonen ignorerer retningen du tegnet (`poses.ts:570-620`, `main.ts:1250`):** `wizard.cast('cut')` spiller alltid nøyaktig samme horisontale høyre→venstre-sving, selv om du tegnet et kutt ovenfra og ned, nedenfra og opp, eller diagonalt venstre→høyre!
3. **Ren 2D-strek (`CutMagic.ts:193-216`):** Streken er bare en flat 2D `ctx.stroke()` på skjermen som blekner på 0.45s — den eksisterer ikke i 3D-verdenen, så når kameraet snur seg eller ting faller fra hverandre føles det som et UI-klistremerke i stedet for en rift i selve rommet.
4. **Ingen «tjukt kutt» / stor AoE-sjokkeffekt:** Kuttet treffer kun det eksakte tynne planet (flott for geometri-delingen!), men mangler en bred, eksplosiv **AoE-sjokk-korridor** som knuser svermer, slenger løse ting og monstre til hver sin side vinkelrett på kuttet, virvler opp løv/støv og rister hele skjermen!

---

## 2. Den 4-stegs Anime-koreografien (Timeline & Følelse)

Målet er en blanding av **Studio Ghibli-malte farger** og **Jujutsu Kaisen / Demon Slayer / Ufotable anime-tyngde**:

```
[Tegning i lufta] ──slipp──▶ [Steg 2: Stavsveip] ──▶ [Steg 3: Anime-pause] ──▶ [Steg 4: IMPACT FRAME + TJUKT AoE-KUTT!] ──▶ [Etterglød]
   (hold mus)                  0.00s – 0.14s           0.14s – 0.30s              0.30s (0.04s blits!) → 0.75s               0.75s – 1.60s
```

> **Gameplay-tips for responsivitet:** Total forsinkelse fra slipp til detonasjon bør være **kort og stram (~0.26–0.32s)**! Lenge nok til at hjernen rekker å *kjenne* den ikoniske anime-pausen etter stavsveipet, men kort nok til at kampen fortsatt føles kjapp og dødelig.

---

### Steg 1: Markering i lufta (`drawing === true`)
- Mens spilleren holder venstre mus og drar streken fra `(ax, ay)` til `(bx, by)`:
  - **2D + 3D sammen:** Tegn en skjelvende, sylskarp hvit kjerne med elektrisk cyan (`#5ef2ff`) og kosmisk fiolett (`#9d5cff`) aura — pluss små **«knust glass»-fasetter / stjernegnister** som glitrer langs streken.
  - **Magikeren følger streken i sanntid!** Vend magikeren mot kameraets sikt (`wizard.turnTo(rig.yaw)`) og la stavspissen (og hodet) spore markør-retningen mens du drar, med glødende cyan-fiolette runer på underarmene (`glow: 0.75`, ny `violet` eller cyan-lilla glød på krystallen).
  - **Subtil tidsbrems / fokus (valgfritt i singleplayer):** Svak vignette + lett nedtonet metning i kantene av skjermen mens du tegner, som skaper intenst anime-fokus!

### Steg 2: Retningsbestemt Stavsveip (`0.00s – 0.14s` ved slipp)
- Beregn strekvinkelen på skjermen:
  ```ts
  const angle = Math.atan2(st.by - st.ay, st.bx - st.ax); // -π .. π (0 = venstre→høyre, -π/2 = nedover)
  ```
- **Utvid `cutAt()` i `src/player/apprentice/poses.ts` til å ta en `angle: number`!**
  - I stedet for fast horisontal bane, roter stavens svingplan rundt fremover-aksen (`-Z`) med `angle`:
    - `Horisontal (→ / ←)`: Bred rotasjon i rygg/hofte fra ene siden til den andre.
    - `Diagonal (↘ / ↗ / ↙ / ↖)`: Dynamisk skrått hugg med skulderdykk eller oppadgående kutt.
    - `Vertikal (↓ / ↑)`: Overarms-kløyving rett ovenfra og ned, eller eksplosivt oppadgående løft!
  - **Stavens anime-smear (`ApprenticeFx.trail`):** Bred, barberbladskarp **halvmånebue (crescent smear arc)** i blendende hvitt → is-cyan → kosmisk fiolett (`#ffffff → #5ef2ff → #8c4dff`) som henger langs hele svingen i 0.25s!
  - **3D-riften låses i verden:** I det staven skjærer forbi, spawn et **3D-snittplan i scenen** langs strålene `(cutEye, dirA, dirB)` i dybde `3m → cutReach` (en syltynn, glødende 3D-knivlinje med lysende stjerneglimt i endene og langs treffpunktene).

### Steg 3: Anime-pausen — Låst snitt (`0.14s – 0.30s`)
- **Det mest episke 0.16-sekundet i spillet:**
  - Magikeren fryser i sin lave, dramatiske **follow-through-positur** (hår, tunika og flasker henger lett i lufta).
  - Den sylskarpe, hvitglødende 3D-riften står **dødsstille tvers gjennom trærne, steinene og monstrene** med en skarp, mørk indigo-svart kontrastlinje tett rundt den hvite kjernen og 2–4 skarpe **4-taggede stjerneglimt** (`starTexture`) som blinker langs kuttet!
  - **Vakuum-effekt:** Partikler (støv, løv, gnister) i nærheten suges kort *innover mot kuttlinjen* i 0.14s, og lyden gjør en skarp «vacuum inhale / klinge-klang»!

### Steg 4: ANIME IMPACT FRAME + DET TJUKKE KUTTET & STOR AoE! (`0.30s`)
Akkurat på `0.30s` utløses selve detonasjonen:

1. **Anime Impact Frame (`0.04s – 0.06s` — 2–3 frames!):**
   - En kort, rå **høy-kontrast grafisk blits** (implementer som en enkel fullskjerms-overlay eller shader-uniform i `PostFx.ts` / `CutMagic.ts`):
     - 1–2 frames med dyp midnattsindigo/svart høy-kontrast skyggelegging + blendende hvit-cyan **jagged diagonal lyn-spalte** rett over kuttlinjen + skarpe svarte/hvite **anime speed-lines** langs skjermkanten!
     - Valgfri **hit-stop (0.04s fryser fysikk/animasjon)** så slaget føles kolossalt tungt!
2. **Kraftig Camera Shake + FOV-punch:**
   - Utløs sterk **`shake(0.95)`** (retningsbestemt risting vinkelrett på kuttlinjen + kraftig generell risting i 0.45s!) og en kjapp **FOV-dytt** (`+5°` ut → fjærer tilbake på 0.25s) så hele skjermen føles som den revner!
3. **Det TJUKKE 3D-Kuttet (Massive Cleave Corridor):**
   - Den tynne glødende linjen **eksploderer opp i bredde (`0.04m → 1.4–2.2m` tykkelse på 0.05s!)** til en kolossal, gnistrende 3D-energikorridor av blendende hvitt → elektrisk cyan → kosmisk lilla som river tvers gjennom hele `cutReach` (`35m+`)!
   - **Geometri-kløyving:** `worldCutter.slice()` kjører nå på detonasjonsrammen — trær, steiner, tønner og hus **spaltes rent i to** og gis ekstra separasjonsimpuls (`CUT.separate` × 2.5!) med glødende cyan-hvite snittflater som fader ut over 0.8s!
   - **STOR AoE-effekt rundt hele kuttplanet:**
     - I tillegg til direkte kutt langs planet, beregn avstand til kutt-kilen/planet for alle monstre, svermer og løse fysikklegemer innenfor en **bred AoE-korridor (f.eks. `±3.5 m` på hver side av planet hele veien ut til `cutReach`)**:
       - Monstre i kjernen (`< 1.2m` fra planet): full kuttskade + skarpe kryssende anime-slash-streker!
       - Monstre & svermer i den brede AoE-sonen (`1.2m – 3.5m`): tung AoE-skade + kraftig **vinkelrett knockback** vekk fra hver sin side av kuttplanet (det ser ut som selve lufttrykket kløyver flokken i to!) + ekstra dytt på løse tønner/kasser/steiner!
   - **Eksplosive anime-partikler langs hele kuttplanet:**
     - **Vindbånd (Wind Ribbons):** 6–10 store, bølgete hvite-cyan vindbånd som feier vinkelrett ut til begge sider av snittet.
     - **Knust-rom-skår (Shattered Light Shards):** 40–60 skarpe, fasetterte diamant/trekant-skår i ishvitt og fiolett som eksploderer ut fra kuttlinjen og snurrer i lufta!
     - **Skogseffekt:** Stor sky av avkuttede grønne løv, jordstøv og en **glødende, brennende/svidd fuge langs skogbunnen** der kuttplanet traff terrenget!
4. **Etterglød (`0.75s – 1.60s`):**
   - Det tjukke kuttet smeller tilbake til en tynn, flakkende fiolett-cyan rift som knitrer med noen siste små lyn og glør før den lukker seg helt, mens kuttede løv daler stille ned.

---

## 3. Fargepalett (Anime Dimensjonskutt)

| Lag | Farge | Bruk |
| --- | --- | --- |
| Blendende kjerne | `#ffffff` | Sentrum av snittlinje, impact-bolt, stjerneglimt |
| Elektrisk is-cyan | `#5ef2ff` | Hovedglød, vindbånd, snittflate-kant |
| Arkan himmelblå | `#248bff` | Mellomlag i det tjukke kuttet |
| Kosmisk fiolett | `#8c4dff` | Ytterkant, dimensjons-aura, etterglød-rift |
| Dyp void-indigo | `#0d0a1f` | Negativ rom-kontrast i anime-pausen & impact frame |
| Bakkespor / Glød | `#ff8c38` / `#4a2e1f` | Svidd fuge i terrenget der kuttet rispet bakken |

---

## 4. Konkrete implementeringspunkter for Claude (Arkitektur-forslag)

1. **`src/magic/CutMagic.ts`:**
   - Returner strekens vinkel og retning i `Stroke` (har allerede `ax, ay, bx, by`), og legg til en `pendingCleave`-tilstand for den `0.16s` anime-pausen + `0.05s` impact-frame-overlay (inkludert radielle anime speed-lines tegnet raskt på `cut-overlay`-canvasen!).
   - Legg til en callback `onDrawMove(ax, ay, bx, by)` så magikeren kan følge streken med staven mens spilleren tegner.
2. **`src/player/apprentice/poses.ts` & `Wizard.ts`:**
   - Utvid `cast('cut', angle)` så `cutAt(k, extra, angle)` roterer svingplanet rundt `-Z` etter den tegnede vinkelen — da veiver lærlingen staven i **nøyaktig samme retning** som spilleren tegnet!
   - La `follow`-fasen holde posituren stramt gjennom den `0.16s` anime-pausen før den slapper av etter detonasjonen.
3. **Ny `src/magic/CutEffects.ts` (3D VFX-klasse i scenen):**
   - Holder det aktive 3D-snittet (tynn glødende 3D-rift → tykk ekspanderende 3D-energikorridor med lagdelt hvitt/cyan/fiolett shader-bånd → knuste lys-skår `InstancedMesh` → vindbånd → glødende fuge-decal på terrenget).
   - Bruker felles `LightPool` (`src/render/LightPool.ts`) for det kraftige cyan-fiolette lysglimtet ved detonasjon!
4. **`src/magic/cutMath.ts` & `src/main.ts`:**
   - Behold `strokeWedge()` for den rene CSG-kløyvingen, og legg til en ren matematisk hjelpefunksjon `distanceToStrokePlane(point, eye, dirA, dirB, reach)` for den brede **AoE-sjokk-korridoren** (`aoeHalfWidth ≈ 3.2 m`) som skader og slenger monstre/svermer/fysikklegemer ut til hver sin side vinkelrett på `wedge.normal`!
   - Koble `w.shake(0.95)` (eller kameraets shake + kort FOV-punch) på eksakt detonasjonsramme!
