# Konsept & Teknisk Spec: Ultimate — Solformørkelse & Planetskred (Eclipse Cataclysm)

**Referansefiler:**
- Channeling, sveving & kamerakoreografi: [ultimate-eclipse-casting.jpg](./ultimate-eclipse-casting.jpg)
- Solformørkelse, voksende planetkule, nedslag & sjokkbølge: [ultimate-eclipse-vfx.jpg](./ultimate-eclipse-vfx.jpg)
- Eksisterende systemer å bygge på: `src/world/Sky.ts`, `src/world/mood.ts`, `src/player/CameraRig.ts`, `src/player/apprentice/poses.ts`, `src/player/apprentice/fx.ts`, `src/magic/BlackHole.ts`, `src/magic/Meteor.ts`, `src/audio/synth.ts`, `src/render/LightPool.ts`

---

## 1. Visjon & Konsept

Spillets ultimate dommedags-formel — inspirert av *Chibaku Tensei / Planetary Devastation* møter håndmalt Studio Ghibli-magi. Lærlingen løfter seg opp fra bakken i en gyllen beskyttelsesaura (**immun mot all skade**), **formørker sola** med en kolsvart gravitasjons-singularitet, **river opp trær og kampesteiner fra hele skogen** til en kolossal svevende planetkule mens et episk anime-dommedagskor stiger mot klimaks — og slipper hele planeten ned i dalen så **alle vanlige monstre og svermer utslettes** i en apokalyptisk sjokkbølge (mens sjefer overlever med tung skade og stagger)!

---

## 2. Full 5-Stegs Tidslinje (`~6.5 – 7.5 sekunder` totalt)

### Steg 1: Oppstigning & Immunitetsaura (`0.0s – 1.2s`)
- **Spiller-tilstand:** Magikeren blir **immun mot skade** (`invulnerable = true`) og låses mot avbrudd (kan ikke gripes/dyttes mens ultimate kanaliseres).
- **Kroppsanimasjon (`poses.ts` — ny `eclipseChannel(progress, time)`):**
  - `lift` stiger rolig fra `0.0 m → 2.6 m` med vektløs sveving (gjenbruk `hover`-fysikken for dinglende føtter, hår, tunika og flyvende flasker med `updraft = 1.0`).
  - **Høyre hånd (`handR`, `gripR = 1`):** Løfter den krokete staven **høyt og rett oppover** som et lysende fyrtårn (`glow: 0.6 → 1.3`, `gold: 1.0`).
  - **Venstre hånd (`handL`, `gripL = 0`):** Starter nede ved hofte/bryst med åpen håndflate oppover, og **løfter seg sakte, uavbrutt og høytidelig oppover** fra `0% → 100%` gjennom hele kanaliseringen!
- **Immunitets-VFX:** 2–3 roterende, halvgjennomsiktige **gylne runeringer** (`#fff1b8` / `#ffd266`) som kretser rundt den svevende kroppen og pulserer avvisende hvis noe prøver å treffe ham.

### Steg 2: Kamera-tilt & Solformørkelse (`1.0s – 2.8s`)
- **Kamera (`src/player/CameraRig.ts`):**
  - Aktiver en myk cinematisk overstyring (`cinematicOverride`):
    - Trekk kameraet bakover (`pullBack → 7.5 m`) og litt nedover mot bakken, mens **`pitch` glir dramatisk oppover** (`+0.55 rad` / ~32° oppover!) så vi ser **lav-vinkel forbi den svevende, lysende lærlingen rett opp mot sola!**
    - Lett FOV-utvidelse (`+6°`) for enorm himmel-skala.
- **Himmel-formørkelse (`src/world/Sky.ts` + `src/world/mood.ts`):**
  - Legg til en uniform `uEclipse` (`0.0 → 1.0` over `1.8s`):
    - En **kolsvart gravitasjons-sirkel** vokser og dekker solskiven i retning `sunDir`.
    - Rundt kanten tennes en blendende **gull-hvit og kosmisk fiolett korona-ring** (`#fff4c2 → #ffd04d → #8c4dff`) + 2–3 svake mørke gravitasjonsbølger som brer seg utover skyene.
    - Dagslyset (`uSunRef`/retningslys) dempes ned til **dyp, trolsk formørkelses-skumring** (kjølig midnattsindigo skygger `#1c1d3d`, stjerner titter fram midt på dagen!), mens lærlingens gylne aura og stavkrystall lyser ekstra sterkt i mørket!

### Steg 3: Planetskred — Objekter samles fra kartet (`2.2s – 5.2s`)
- **Venstre hånd (`handL`):** Når nå stadig høyere mot himmelen; fingrene krøller seg sakte innover (`FINGERS.open → FINGERS.claw`) med tydelig kraft-dirring (`shake`).
- **Gravitasjonskulen i lufta (`y ≈ 26–32 m` over bakken, rett foran/over målområdet):**
  - Starter som den svarte formørkelses-kjernen (`r = 1.2 m`) omringet av virvlende **fiolett-gylne gravitasjonsbånd** (gjenbruk/utvid shader-prinsippet fra `BlackHole.ts`!).
  - **Samler ekte & visuelle objekter fra kartet:**
    - Løse kasser, tønner, gjerdebiter, steinchunks og opprykkede **furutrær og kampesteiner** (`boulder()` + malte furuer fra `Forest` / midlertidige løsrevne kopier i `25–50 m` radius) løftes sakte fra bakken først, så **akselererer de i dramatiske spiralbaner oppover mot kulen** med fiolett-gylne støv- og lysstriper etter seg!
    - Når hvert objekt treffer kulen, **låses det fast i kule-gruppen** (`planetGroup.attach(...)` eller `InstancedMesh` av stein/trær) mens hele planetkulen roterer tungt og vokser fra `r = 1.5 m → 7.5 m` — en massiv, taggete svevende måne av kampesteiner, jord og hele furutrær som stikker ut til alle kanter!
    - Svak, kontinuerlig **sub-rumling + økende camera shake** (`0.04 → 0.18`) mens jorda rives opp rundt deg.

### Steg 4: Dommedags-slipp & Nedslag (`5.2s – 6.2s`)
- **0.25s Dramatisk stillhet før slipp (`5.0s – 5.25s`):** Musikken/koret når sin høyeste akkord og kutter plutselig til et øyeblikks sug av stillhet!
- **Kommando-bevegelse (`5.25s`):** Lærlingen **slår venstre hånd og staven skarpt nedover** mot bakken (`snapOut`), mens kameraet følger planetkulen idet den slipper himmelen og **styrter rett ned mot bakken**!
- **Atmosfærisk fall (`5.25s – 6.1s`):**
  - Den kolossale kloden faller med akselererende tyngde (`t^2.2`), innhyllet i en brennende **gull-oransje og kosmisk fiolett atmosfære-kjegle** + tykke røyk- og ildhaler og anime speed-lines langs skjermkanten.
  - En enorm, pulserende **mørk-gyllen varselsring** brer seg under nedslagspunktet.

### Steg 5: Apokalyptisk Nedslag & Total Utslettelse (`6.1s+`)
- **0.06s Anime Impact Frame:** Høy-kontrast blendende hvitt-gull/indigo invertert blits + **maks camera shake (`1.0` over `1.1s`)** + kraftig FOV-punch!
- **Geometri & Terreng:**
  - Enormt krater i bakken (`Terrain.dig` / som `Meteor`, bare enda bredere!) + knuste steinchunks og brennende trestammer som kastes utover.
- **3-lags Apokalyptisk Sjokkbølge (ekspanderer over hele dalen, `0 → 95 m` på `1.4s`):**
  1. **Indre blendende hvit-gull energiring** (raskest, lyser opp hele skogen via `LightPool`).
  2. **Elektrisk kosmisk fiolett arkan-bølge** (skarp kant, gnistrer over bakken).
  3. **Tårnhøy, malt Ghibli-støvvegg** (rullende lysebrune/grå røykskyer + tornado av avrevne grønne løv og grus).
- **Gameplay-effekt (ekskluderer sjefer!):**
  - **Alle vanlige monstre (`Slime`, `Spider`, `Troll`) og hele `Swarm`-svermen** på kartet (eller innen enorm radius, f.eks. `120 m`) **elimineres øyeblikkelig** når sjokkbølgen treffer dem (slynges bort / fordamper i gylne og fiolette partikler + teller som beseiret / gir EXP-orbs!).
  - **Sjefer (`m.boss === true` — Slimkongen, Edderkoppdronningen, Fjelltrollet):** **Overlever** (blir IKKE one-shottet!), men tar en stor, balansert porsjon skade (f.eks. `15–20 %` av maks HP) og et synlig skadeblink/stagger!
- **Oppklaring (`6.8s – 9.0s`):** `uEclipse` fader rolig tilbake fra `1.0 → 0.0`, sola bryter gyllent fram igjen over den rykende dalen, kameraet glir tilbake til vanlig tredjeperson, og lærlingen daler trygt ned på bakken og mister immuniteten (`invulnerable = false`).

---

## 3. Lyd- og Musikkdesign: Episk Anime-Dommedagskor (Web Audio API)

Siden hele spillet genererer lyd proseduralt i `src/audio/` (uten tunge mp3-filer), kan Claude bygge en egen **`EclipseSounds.ts`** med ren Web Audio API som gir gåsehud:

1. **Syntetisert Episk Kor (Formant Choir Pad):**
   - 3–4 stemmer i moll/frygisk-dominant dommedagsharmoni (f.eks. **D-moll → B♭-dur → G-moll → A-dur7 / D-moll** eller langsomt stigende halvtonetrinn for maksimal spenning!).
   - Hver korstemme bygges av 2 lett detunede `sawtooth`-oscillatorer (`±8 cents`) gjennom **2–3 parallelle `BiquadFilterNode` bandpass-formantfiltre** (vokal «Aah / Ooh»: f.eks. `650 Hz`, `1100 Hz`, `2600 Hz` for «Ah» som glir mot lysere «Ee/Ah» på klimaks!) + lang kunstig romklang (convolver/delay-nettverk) så det høres ut som et enormt katedralkor!
2. **Dype Messinghorn & Sub-bass (Anime «BWAAAM»):**
   - En tung `55 Hz` / `73.4 Hz` (`D2`) sub-sine + filtrert low-pass sawtooth-brass som sveller inn samtidig med solformørkelsen.
3. **Gravitasjons-knirking & Stein-kollisjoner:**
   - Lav båndpass-støy + mørke tre-knirk og tunge steindunk hver gang trær og kampesteiner smeller sammen i planetkulen over hodet ditt.
4. **Stillhet + Klimaks-dropp (`5.0s – 5.25s` → `6.1s`):**
   - Kutt koret og bassen brått inn i et `0.25s` vakuum-sug rett før lærlingen slår hånden ned → dyp fallende vind-hyl → **massiv sub-drop + metallisk klang + jordskjelv-bulder** når planeten treffer bakken!

---

## 4. Arkitektur-koblinger for Claude

| Fil | Endring / Tilkobling |
| --- | --- |
| `src/magic/spells.ts` | Ny ultimate-formel (f.eks. `'eclipse'`, lang cooldown f.eks. `60–90s` eller oppladbar ultimate-måler / egen tast `R` / plass i formelhjulet). |
| `src/magic/Eclipse.ts` *(ny)* | Tilstandsmaskin for 5 steg (`rise → eclipse → gather → drop → impact → settle`), eier den voksende 3D-planetkulen, gravitasjonsbånd, innhentede objekter og 3-lags sjokkbølge. |
| `src/world/Sky.ts` & `src/world/mood.ts` | Uniform `uEclipse (0..1)` som legger den svarte skiven + gull-fiolett korona over `sunDir` og demper dagslyset til dramatisk formørkelses-skumring. |
| `src/player/CameraRig.ts` | Myk cinematisk overstyring (`cinematicPitch`, `cinematicPullBack`) som tilter kameraet opp mot sola/planetkulen under kanalisering og slipper pent tilbake etter nedslag. |
| `src/player/apprentice/poses.ts` | Ny `eclipseChannel(progress, time)` (gradvis løft av `handL`, høy stav i `handR`, `lift` opp i lufta, `updraft = 1`, gyllen aura) + `eclipseDrop` nedslagskommando. |
| `src/player/health.ts` / `main.ts` | `invulnerable`-flagg mens `eclipse.channeling` er aktiv så magikeren er 100 % immun mot skade under hele sekvensen. |
| `src/audio/EclipseSounds.ts` *(ny)* | Proseduralt Web Audio dommedagskor (formant-filtre), messing-swell, gravitasjons-rumling og klimaks-eksplosjon. |
