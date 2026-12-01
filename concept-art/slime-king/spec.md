# Konsept & Kode-audit: Slimkongen (The Slime King)

**Referansefiler:**
- Karakterark: [character-sheet.jpg](./character-sheet.jpg)
- Angrepsanimasjoner: [attack-animations.jpg](./attack-animations.jpg)
- Eksisterende kode: `src/enemies/SlimeKing.ts`, `src/enemies/kingMath.ts`, `src/enemies/KingRings.ts`, `src/enemies/KingPuddles.ts`

---

## 1. Kode-audit & Visuell kritikk av dagens implementasjon

### Hva som fungerer bra i dag
- **Fysikk-fjær (`squash` / `crownY`):** Sub-stepping i 8 ms-steg (`SlimeKing.ts:611-618`) holder gelé-fjæringen stabil selv ved variabel FPS.
- **Sjarm og personlighet:** `fix`-handlingen (retter på skjev krone med lukkede øyne) og `giggle` når han treffer deg er gull verdt — behold dette!
- **Gameplay-sløyfe:** Stort hopp → sjokkbølge man må hoppe over, spytt av småslimer, sluking som krever formelkasting for å komme fri, og deling i to små konger ved død er supergøy og godt testet i `kingMath.ts`.

### Svakheter som bør fikses
1. **Lavpoly-silhuett (`SlimeKing.ts:31,173-182`):** Kroppen er en `IcosahedronGeometry(1, 2)` med `flatShading: true` og `MeshStandardMaterial`. Sammenlignet med nye `Slime.ts` (som bruker `gumdrop(1)` + `solidPaint` + drypp + glimt + `addOutline`) ser kongen ut som en gammel kantete grønn ball.
2. **Lite synlig «blåse opp kinnene» i `spit` (`SlimeKing.ts:634`):** `1 + this.puff * 0.12` gir bare 12 % breddeøkning på hele kroppen — spilleren ser knapt forskjell på `spit` og vanlig pusting før slimene allerede er skutt ut.
3. **Flate, umalte VFX (`KingRings.ts:32`, `KingPuddles.ts:41`):**
   - `KingRings` er en helt ensfarget halvgjennomsiktig bånd-mesh (`#e8ffd0`) uten bølgekam eller skum.
   - `KingPuddles` er flate halvkuler med `flatShading: true` som ser litt ut som grønne krystallkupler.
4. **Mangler delings-animasjon ved død (`SlimeKing.ts:632,645`):** Når han dør, bare flates han ned og fader `opacity` ut i 0.45s mens to små konger dukker opp.
5. **Småkode-plukk:**
   - Linje 659 bruker `Math.random()` i stedet for `this.rng()` på `blinkT`.
   - `buildCrown()` (`SlimeKing.ts:46-67`) bruker `flatShading: true` metallmateriale og er svært kantete (10-sidet sylinder + 4-sidede kjegler).

---

## 2. Visuelt design & 3D-geometri (Ghibli-stil)

### Kropp & Gelé-materiale
- **Form:** Bytt `IcosahedronGeometry` med en høyoppløst, myk **dråpe-/klokkeform (`gumdrop`)** (som i `Swarm.ts`, men med mer oppløsning rundt bunnen) pluss et **bølgete drypp-skjørt** (8–10 myke overlappende drypp-lober rundt basen som skvulper utover ved landing).
- **Gjennomsiktighet + Malt stil:**
  - Bruk en to-lags eller custom-patched `solidPaint()`-shader:
    - **Ytre gelé-kappe:** `solidPaint` med `gloss: 1.0`, `rim: 0.65`, `wrap: 0.75`, `translucency: 0.55`, `transparent: true`, `opacity: 0.84`.
    - **Konturlinje uten gjennomskinn:** Vanlig `BackSide`-kontur (`addOutline`) kan bli synlig *gjennom* en gjennomsiktig slimkropp. Løsning: enten rendrer konturen med `depthWrite: true, colorWrite: false` pre-pass / `renderOrder`, ELLER bruk **fresnel-kontur direkte i fragment-shaderen** (`smoothstep(0.68, 0.82, 1.0 - dot(N, V))` blandet mot dyp skoggrønn `#1a3d24` i Fase 1 / `#4a1518` i Fase 2). Fresnel-kontur på halvgjennomsiktig slim ser ekte Ghibli ut uten noen z-sorting-artefakter!
  - **Malt høylys-flekk:** En myk, nyreformet hvit-lime glansflekk øverst på skulderen (som på `Slime.ts`, men litt rikere).
  - **Indre slimer (4 stk i stor, 2 i liten):** Gi hver av de indre slimene faktiske søte små `gumdrop`-former med små prikkøyne og smil (ikke bare nakne `IcosahedronGeometry`-klumper!), som svømmer sakte rundt i kretsløp inni magen.

### Ansikt & Uttrykk
- **Fase 1 (Glad & kongelig):** Store blanke mørkegrønne/kullfargede Ghibli-øyne med doble hvite lysglimt, myke smilerynker under øynene, og en bred, buet halvmåne-munn.
- **Kinn-meshes (for `spit`):** To skjulte/innsunkne kinn-lober på hver side av munnen som skalerer kraftig ut (`0 → 1`) under `spitWind` så han tydelig ser ut som en oppblåst ballongfisk!
- **Fase 2 (Rasende rød `#e84838`):**
  - Tykke mørke øyenbryn som vinkles skarpt innover (`-0.45 rad`) og kaster skygge over øynene.
  - Munnen åpnes i et bredt, glisende rovdyrsmil med øvre og nedre rad av skarpe hvite tegneserietenner.
  - Hvite Ghibli-dampskyer (runde myke kuler/billboards) som puffer ut ved tinningene/kronen.
- **Små delte konger:**
  - *Med krone:* Sint og oppblåst med den overdimensjonerte gullkronen tippet på snei.
  - *Uten krone (`sulky`):* Halvlukkede, fornærmede øyelokk og sur nedovermunn — umiddelbar komisk lesbarhet!

### Gullkronen (`buildCrown`)
- Myk, lett utsvinget gullring (`LatheGeometry`, 20–24 segmenter) med **5 lett utoverbøyde spisser** med små gullkuler ytterst, runde/fasetterte edelstener i innfatning (rubin `#e63946`, safir `#3a86ff`, smaragd `#2ec4b6`), varm gull-palett (`solidPaint` med `gloss: 0.9`) og tynn varmbrun konturlinje (`#4a3210`).

### Fargepalett
| Element | Skygge | Mellomtone | Lys / Høylys | Kontur |
| --- | --- | --- | --- | --- |
| Fase 1 Gelé | `#1f6e3a` | `#44b856` | `#8be67c` / `#d8ffbe` | `#1a3d24` |
| Fase 2 Rasende | `#7d1d1c` | `#d93b32` | `#ff7a66` / `#ffd0c2` | `#4a1518` |
| Gullkrone | `#9c6615` | `#e0a92b` | `#ffdc6b` / `#fff6c2` | `#4a3210` |
| Indre slimer | — | `#ff9ebb`, `#7ad7ff`, `#ffe066`, `#c59bff` | — | — |
| Slimpøl | `#4f8f18` | `#9fe02b` | `#d8ff5a` | — |

---

## 3. Angrepsanimasjoner & VFX-spesifikasjon

Timing-tallene under er låst mot eksisterende konstanter i `kingMath.ts`:

### Angrep 1: Stort Hopp & Sjokkbølge (`crouch` → `air` → `land`)
1. **Oppspenning (`crouch`, 0.8s / Fase 2: 0.5s):**
   - Kroppen klemmes kraftig sammen: `sy` ned mot `0.52`, `sxz` ut mot `1.38`.
   - Subtil vibrasjon (sinus-jitter økende i frekvens de siste 0.25s) og kinnene fylles lett opp.
   - Kronen trykkes litt ned i geléen.
2. **Svev (`air`, 1.2s, høyde 7 m):**
   - Ved sats: brå vertikal strekk (`sy ≈ 1.45`, `sxz ≈ 0.82`), drypp-skjørtet strekker seg nedover som hale.
   - Øynene store og overrasket/ivrige, munnen blir en liten «O».
   - **Bakke-telegraph:** Mørk rund skygge vokser fra `0.45r` til `1.1r`; rundt kanten en **malt, pulserende rød varselsring** (tykkelse ~0.25 m, rotasjon + puls) i radius `radius + KING.landReach`.
3. **Landing & Sjokkbølge (`land` → `recover`, 0.7s):**
   - **Pannekake-klask:** Umiddelbar kraftig squash (`sy ≈ 0.45`, `sxz ≈ 1.55`) med fjærende etterdønning (3–4 gelé-svingninger).
   - **Krone-follow-through:** Kronen spretter `0.6–0.9 m` rett opp i lufta, roterer litt og lander skjevt tilbake på toppen 0.25s etter kroppen!
   - **Sjokkbølgen (`KingRings.ts`):** Gi bølgen en organisk, bølgete toppkant (`h * (0.8 + 0.35 * sin(ang * 14 + time * 8))`) og en lysere krem-lime skumkam på toppen + 25–30 sprutdråper langs ringen ved start.
   - **Slimpøl (`KingPuddles.ts`):** Rundere, organisk bølgekant (støy i radien) med `solidPaint` + `gloss: 1.0` og små stigende bobler.

### Angrep 2: Slim-Spytt (`spit`, `spitWind = 0.7s`)
1. **Blåser opp (`0.0s – 0.65s`):**
   - Kroppen lener seg lett bakover, kinn-lobene blåses opp til maks, øynene kniper seg litt sammen.
   - De indre pastell-slimene samles og presses framover mot munnen.
2. **Spytt (`0.7s`):**
   - Rask framover-rekyl, munnen spiles opp i en stor «O», og 3–5 småslimer skytes ut i vifteform med en kort sprut av grønne slimdråper og tynne strekk-partikler.
   - Etterpå «puster han ut» (kort negativ squash) og én indre slim forsvinner midlertidig som før.

### Angrep 3: Sluk & Rap (`mouth` → `hold` → `release`)
1. **Gap og utfall (`mouth`, `swallowWind = 0.55s`):**
   - Munnen åpnes enormt (`mouthOpen → 1.0`), overkroppen lener seg fremover mens han glir mot spilleren.
   - Legg til 3–4 lysegrønne, strekkbare **slimstrenger** (tynne sylindre/tubes) mellom over- og underleppe som strekkes ut mens gapet åpner seg!
2. **Fanget inni (`hold`, maks 3.0s / 3 formler):**
   - Magikeren holdes synlig inne i den halvgjennomsiktige geléen.
   - Hver gang spilleren kaster en formel (`struggle()`), utløs et skarpt **gelé-rykk** (`squashV += 4`), et kort gult/hvitt lysglimt inni magen og bobler som stiger til overflaten — så spilleren umiddelbart kjenner at kampen virker!
3. **Rap-utslipp (`release`):**
   - Kongen kniper øynene sammen i et frekt fnis, blåser ut en rund Ghibli-sky av lysegrønn rap-tåke (8–12 myke ekspanderende partikler) samtidig som magikeren skytes ut.

### Fase 2 & Dødsdeling (`rage` & `split`)
- **Fase 2 overgang (`50 % HP`):** 1.5s fargeovergang fra smaragd til brennende korall-rød med damp-sky som puffer fra toppen, øyenbryn som smeller ned og tenner som gliser fram. Trippel-hopp-kjeden (`rageJumps = 3`) sender 3 konsentriske bølgeringer tett etter hverandre.
- **Deling ved død (`linger` kan økes fra `0.45s` til `0.7s` visuelt, eller spilles under utskyting):**
  - På 0.0s–0.3s: Kroppen strekkes kraftig sidelengs (`sx → 1.8`, `sy → 0.65`) med en innsnevring i midten og kraftig dirring.
  - På 0.3s: «RIVER» i to med en stor sprut av røde slimdråper og strekk-tråder; de to små kongene slynges til hver sin side (`launch()`), mens kronen flyr i en bue og lander på hodet til den ene!
