# Konsept & Kode-audit: Kraftstøt (Starter) & Ildkule (Fireball + Lading)

**Referansefiler:**
- Starter-skill (Kraftstøt + kast-animasjon): [force-blast.jpg](./force-blast.jpg)
- Ildkule VFX-progresjon (Vill flamme → Kontroll → Flukt → Eksplosjon): [fireball-vfx.jpg](./fireball-vfx.jpg)
- Ildkule kast-animasjon (Venstre hånd → Stav → Avfyring → Rekyl): [fireball-casting.jpg](./fireball-casting.jpg)
- Eksisterende kode: `src/magic/ForceBlast.ts`, `src/magic/Fireball.ts`, `src/magic/blast.ts`, `src/magic/spells.ts`, `src/player/Wizard.ts`, `src/player/apprentice/poses.ts`, `src/player/apprentice/fx.ts`, `src/main.ts`

---

## 1. Kode-audit av dagens formler & trylleanimasjoner

### Funn i `ForceBlast.ts` og `Fireball.ts`
1. **Samme generiske animasjon for begge formlene (`Wizard.ts:9-11`):**
   - Både `force` og `fire` bruker nøyaktig samme korte `thrust`-positur i `poses.ts:658-679`, og `fire` skytes øyeblikkelig uten lading. Det fjerner både tyngden og den magiske følelsen av å kontrollere levende ild.
2. **Gammel lavpoly-grafikk på prosjektilene (`ForceBlast.ts:51-54`, `Fireball.ts:65-71`):**
   - Prosjektilene er to enkle, roterende `IcosahedronGeometry`-kuler med `MeshBasicMaterial`, og trykkbølgen er en flat, hard `RingGeometry` uten håndmalt pensel- eller flammestil.
3. **Egene `PointLight`-instanser utenfor `LightPool`:**
   - Både `ForceBlast.ts:43-44` og `Fireball.ts:50-51` oppretter egne `THREE.PointLight` (`flashLight`, `orbLight`). Etter PR #54 (`src/render/LightPool.ts`) bør dynamiske formel-lys gå gjennom felles `LightPool` for å unngå shader-rekompilering og holde maks punktlys per piksel nede!
4. **GC-allokeringer i hot paths:**
   - `ForceBlast.ts:176` (`spark`) og `Fireball.ts:194, 204, 245` (`explode`, `flame`) oppretter nye `THREE.Vector3` i tette løkker (opptil ~155 vektorer i ett ildkule-smell). Bruk pre-allokerte scratch-vektorer!

---

## 2. Starter-skill: Kraftstøt (`ForceBlast`)

### Følelse & Estetikk (se [force-blast.jpg](./force-blast.jpg))
Kraftstøt er lærlingens raske, presise kjerneformel (`cooldown: 0.4s`, `speed: 34 m/s`). Den skal føles **lett, skarp, kinetisk og ren** — iskald hvit-cyan energi med et svakt lavendel-skjær, i tydelig kontrast til ildkulens tunge varme.

### Kast-animasjon (3-stegs hurtig `thrust` i `poses.ts`)
Bruker `UPPER`-lagring (`castOver()`), så beina fortsetter å gå/løpe sømløst mens overkroppen kaster:
1. **Sikt (`0.00s – 0.06s`):** Høyre hånd trekker staven kjapt noen centimeter bakover, overkroppen vrider seg lett mot høyre (`spine.y ≈ -0.18`), krystallen og de cyan runene på underarmene lyser opp (`glow: 0.65, gold: 0`).
2. **Støt (`0.06s – 0.14s`, `snapOut`):** Høyre arm støter staven rett fram som en lanse (`staffDir` peker rett mot målet), venstre hånd fører balansen lett bak/ut. På `0.08s` avfyres prosjektilet med en skarp **4-tagget cyan-hvit stjerneblits** (`starTexture()` fra `apprentice/textures.ts`) og 10–14 sprakende gnister fra krystallspissen!
3. **Rekyl (`0.14s – 0.34s`):** Lett etterheng der stavspissen hever seg ørlite og trekker 1–2 tynne, gjennomsiktige **cyan lysbånd** (`trail: 0.6 → 0`) før armen glir tilbake til gangen.

### Prosjektil & Treff-VFX (`ForceBlast.ts`)
- **I flukt:**
  - **Kjerne:** Myk sfære (`SphereGeometry(0.11, 12, 8)`) i blendende ishvitt (`#f0feff`) med cyan fresnel-kant.
  - **Vind-ringer:** 2 tynne, skråstilte, roterende **kinetiske ringer** rundt kulen (malt børstekant på CanvasTexture) i himmel-cyan (`#7ad8ff`) og svak lavendel (`#b8a6ff`).
  - **Hale bak:** Et kort, avsmalnende **energi-bånd** (ribbon trail) + små 4-taggede stjernegnister som driver av i lufta.
- **Treff & Trykkbølge:**
  - En **malt, bølgete trykkbølge-ring** (CanvasTexture med håndtegnede børstestrøk i stedet for skarp geometri-ring) som ekspanderer raskt ut langs treffnormalen + en kort gjennomsiktig halvkule-blits (`0.18s`) + støvsky som ruller utover.

---

## 3. Ildkule (`Fireball`) — Lading, Kontroll, Overføring & Avfyring

> **Kjerneidé:** Ildkula skal IKKE bare «poppe ut av staven». Lærlingen tenner først en **vill, levende rød og gul flamme i venstre hånd**, temmer den under magisk kontroll til en tett **brennende ball**, **overfører flammeballen over til tryllestaven**, og **skyter den av gårde med rike effekter bak**!

### A. Gameplay- og Lademekanikk (`Fireball.ts` + `main.ts`)
- **Hold for å lade (anbefalt):**
  - Når spilleren holder inne museknappen med Ildkule valgt, starter ladingen (`charge`: `0.0 → 1.0` over ca. `0.85s`).
  - **Minimum terskel (f.eks. `charge >= 0.45` eller full lading `1.0`):**
    - *Alternativ 1 (ren lading):* Må holdes til kontroll-terskel (`~0.75–0.85s`) før slipp utløser overføring og avfyring (slippes den for tidlig, slukker den uregjerlige flammen i en liten røykpuff — eller fullfører ladingen automatisk hvis man klikker kjapt, avhengig av ønsket kontrollfølelse!).
    - *Anbefaling for best spillfølelse:* **Hold for å lade** (med mulighet til å holde fulladet mens man sikter!), og hvis man bare gjør et kort klikk, kan den enten avbrytes med en «fizzle»-røykpuff eller lade automatisk til minstekravet (`0.65s`) før den overføres til staven og skytes. Skaler gjerne størrelse/skade litt mellom minimum (`0.65s`, 85 % kraft) og full kontroll (`0.95s`, 115 % kraft) for ekstra belønning!
  - **Bevegelse under lading:** Spilleren kan fortsatt gå/løpe mens han lader (`castOver` legger overkroppsanimasjonen oppå beina, gjerne med lett fartsdemping f.eks. `0.8x` under full konsentrasjon).

### B. 5-Stegs Kast-animasjon (`poses.ts` + `Wizard.ts`)
Se [fireball-casting.jpg](./fireball-casting.jpg). **Viktig anatomiregel i 3D-riggen:**
- **`handR` (høyre hånd)** holder ALLTID tryllestaven (`gripR = 1`).
- **`handL` (venstre hånd)** er den frie hånden (`gripL = 0`) som tenner, kontrollerer og overfører flammen!

| Steg | Tid / Tilstand | Kropp & Hender (`poses.ts`) | Runer & Krystall |
| --- | --- | --- | --- |
| **1. Tenning (Venstre hånd)** | `charge: 0.0 → 0.35` | Staven holdes lavt og rolig i høyre hånd (`handR` litt bak/til siden). Venstre hånd (`handL`) løftes åpen med håndflaten opp foran brystet (`FINGERS.open`). Overkroppen vrider seg svakt mot venstre hånd. | `gold: 1.0`, `glow: 0.4 → 0.65`. Varmt flammelys fra `handL` lyser opp ansikt og tunika (via `LightPool`). |
| **2. Lading & Kontroll** | `charge: 0.35 → 1.0` (og ved hold) | Venstre fingre krøller seg lett innover som om han griper/komprimerer ilden (`FINGERS.claw` halvåpen) med en svak, levende hånd-dirring (`shake`). Høyre hånd løfter staven opp i klar-posisjon til høyre. | `gold: 1.0`, `glow: 0.65 → 0.95`. Krystallen begynner å gløde varmt oransje-gult. |
| **3. Overføring til staven** | Ved avfyring: `0.00s → 0.20s` | **Signatur-øyeblikket!** Høyre hånd fører staven skrått fram foran kroppen samtidig som venstre hånd sveiper smidig inn mot krystallspissen (`weaponTip`) med åpen håndflate. Flammen løsner fra `handL` og flyr i en kort, glødende bue rett over på stavspissen! | `gold: 1.0`, `glow: 1.0 → 1.4` idet flammen låses til krystallen! |
| **4. Avfyring (Launch)** | `0.20s → 0.34s` (`snapOut`) | Eksplosivt framover-støt: Høyre arm støter staven rett fram mot siktet (`staffDir` mot målet), venstre arm slår kraftig bakover for motvekt, overkroppen lener seg frem (`spine.x ≈ -0.24`), hår/tunika/flasker slår bakover (`wind` + impuls). Prosjektilet avfyres fra `weaponTip` på `0.24s`! | Kort varm hvit-gul blits ved krystallen + brennende munningsring. |
| **5. Rekyl & Etterglød** | `0.34s → 0.70s` | Staven fjærer litt oppover og tilbake fra rekylen (`overshoot`), før begge armer glir rolig tilbake i vanlig gang/idle. | `glow: 1.0 → 0.0`; en tynn krøll grå røyk + 2–3 glør stiger fra den varme krystallspissen i ~0.8s. |

---

### C. Flamme- & Prosjektil-VFX i Studio Ghibli-stil (se [fireball-vfx.jpg](./fireball-vfx.jpg))

#### Fargepalett (Rød & Gul levende ild)
- **Hvit-gul kjerne:** `#fff7c8`
- **Klar flammegul:** `#ffd43b`
- **Levende oransje:** `#ff7b1a`
- **Dyp rød flamme:** `#d92b1a` (med mørk karmosinkant `#7a1410` for Ghibli cel-dybde)
- **Varm kullrøyk:** `#4d4642` / `#6e665f`

#### 1. Vill Flamme → Samlet Kjerne (`charge: 0.0 → 1.0`)
Bruk en liten dedikert shader-mesh (eller 2–3 lagdelte, støy-deformerte cel-flame-meshes + partikler) festet over venstre håndflate (`handL` + `+0.14 m` opp):
- **Ved `charge = 0.0–0.45` (Vill & levende):**
  - Høy vertikal vertex-støy og flakkende, uregelmessige **flammetunger som slikker oppover** (rød ytterst, gul innerst) — som en levende ildsjel (Calcifer-følelse!).
  - Lav tetthet, bred og urolig silhuett, høye røde/gule gnister som rømmer oppover.
- **Ved `charge = 0.45–1.0` (Kontrollert brennende ball):**
  - Interpoler flammeparametrene med `control = smoothstep(0.4, 1.0, charge)`:
    - Støy-amplituden dempes og flammene **trekker seg innover i en spiral** til en kompakt, intens kule (`radius ≈ 0.16 → 0.24 m`).
    - Kjernen skifter fra oransje til blendende **hvit-gult**, omgitt av tette, virvlende røde flammeslør.
    - 1–2 tynne, skråstilte **gylne kontroll-ringer** dukker opp og spinner rundt kulen for å signalisere «100 % kontroll / klar til å skytes!».

#### 2. Overførings-bue (`0.00s – 0.20s` ved avfyring)
- Mens `tTransfer` går fra `0 → 1`, følger den brennende kulen en buet `QuadraticBezierCurve3` fra venstre hånd (`handL`) opp over en liten bue og rett ned på stavens krystallspiss (`weaponTip`).
- Trekk et **glødende rød-gult flammebånd** (ribbon mesh, samme teknikk som `ApprenticeFx.trail` i `fx.ts:164-173`) bak kulen under overføringen så bevegelsen fra hånd til stav er krystallklar selv i 3. person bakfra!

#### 3. Avfyring & Effekter bak i flukt (`Fireball.ts`)
- **Munningseffekt ved stavspissen:**
  - En kort, håndmalt **flammende trykkring** rett foran krystallen (ekspanderer 0.25 → 1.1 m på 0.2s) + et lite puff varm grå røyk og glør som slår ut bakover.
- **Ildkula i flukt (slutt på nakne icosahedrons!):**
  - **Kjerne:** Sterk hvit-gul brennende kjerne med levende shader-støy langs ytterkanten (rød-oransje cel-trinn, ikke myk realistisk gradient).
  - **Flammebånd bak (Ribbon Trails):** 2–3 bølgete, avsmalnende **røde og gule flammehaler** som snor seg spiralformet bak prosjektilet (`sin(uTime * 18 + s)` for levende pisking i lufta!).
  - **Røyk, hete-ringer & glør bak:**
    - Runde, malte **Ghibli-røykdotter** (varm kullgrå med mørk bunn) som virvler og ekspanderer i kjølvannet.
    - En liten, tynn **hete-ring** som løsner fra kulen hvert ~0.08s og fader ut bak den (gir rå fartsfølelse!).
    - Tett spor av skarpe gule/oransje **glør** som faller sakte med gravitasjon.

#### 4. Eksplosjon & Svidd merke (`Fireball.ts:173-242`)
- **Cel-shaded ildsky:** 3-lags ekspanderende kule/sky (hvit-gul kjerne → skarp oransje-rød rullende ild → store varme kullgrå Ghibli-røykskyer som stiger opp over flammene).
- **Flammende sjokkbølge-ring** med malt, bølgete kant langs bakken + sprut av 40–50 glør + ujevnt, sprukket mørkt **svidd merke** på gresset.
