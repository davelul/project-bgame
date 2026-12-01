# Konsept & Skalerings-spec: Lys & Mørke AoE- og Passive Formler

**Referansefiler:**
- **Dommedags-merke (Passiv Lys/Mørke):** [doomsday-mark.jpg](./doomsday-mark.jpg)
- **Stjerne-glorie (Passiv Lys / Gate of Light):** [star-halo.jpg](./star-halo.jpg)
- **Avgrunns-teppe (Aktiv Mørke AoE):** *(visuell beskrivelse nedenfor — bildeark genereres neste runde pga. bildekvote)*
- **Sol-katedral (Aktiv Lys AoE):** *(visuell beskrivelse nedenfor — bildeark genereres neste runde pga. bildekvote)*
- **Ikoner:** Se [`../../ikoner/`](../../ikoner/README.md) (`doomsday-mark.svg`, `star-halo.svg`, `abyss-carpet.svg`, `sun-cathedral.svg`)
- **Oppgraderingssystem i repoet:** `src/game/upgrades.ts` (`MAX_LEVEL = 15`, `SPELL_UPGRADES`, `STEP`, `UPGRADE_CAP`)

---

## 1. Skaleringsprinsipp (Lv 1 → Lv 15 i `src/game/upgrades.ts`)

Alle fire formlene er designet for **horde-rydding (50–200 monstre)** og følger eksisterende `UpgradeKind`-modell i `src/game/upgrades.ts` slik at hvert valgkort i `LevelUpCards.ts` gir tydelig kraftøkning OG synlig visuell utvikling (Lv 1 → Lv 8 → Lv 15):

| Formel | Type | Element | Oppgraderinger (`SPELL_UPGRADES`) | Visuell utvikling (Lv 1 → Lv 8 → Lv 15) |
| --- | --- | --- | --- | --- |
| **Dommedags-merke** (`doomsdayMark`) | Passiv (intervall) | Lys + Mørke | `damage`, `area`, `count`, `cooldown` | Enkel sol/måne-rune → dobbel ring-sigil → brennende formørkelses-krone med overlappende kjedebølger |
| **Stjerne-glorie** (`starHalo`) | Passiv (intervall) | Lys | `damage`, `area`, `count`, `cooldown` | 3 slanke lyskniver → 7 utsmykkede stjernespyd med dobbel ring → 12 himmelske lanser i full glorie |
| **Avgrunns-teppe** (`abyssCarpet`) | Aktiv AoE | Mørke | `damage`, `area`, `duration`, `cooldown` | Liten boblende blekkpøl → bredt fiolett myrområde med tette hender & øyne → kolossalt avgrunnsdomene med kjempearmer |
| **Sol-katedral** (`sunCathedral`) | Aktiv AoE | Lys | `damage`, `area`, `count`, `cooldown` | Liten sol-sigil med 3 stråler → rosevindu-mandala med 7 brede søyler → enorm himmel-katedral med 12 overlappende søyler |

---

## 2. Detaljert design per formel

### A. Dommedags-merke (`doomsdayMark` — Passiv Lys/Mørke-kombo)
*Se [doomsday-mark.jpg](./doomsday-mark.jpg).*

- **Intervall & Merking:** Hvert `cooldown` (`4.2s` → ned mot `2.2s` oppgradert) velges `count` (`4` på Lv 1 → opptil `10–12` på Lv 15) fiender innen `24 m` (prioriterer fiender i tette klynger!).
- **Visuelt merke:** En roterende, glødende **Sol & Halvmåne-rune** (varm gull `#ffd452` + kosmisk fiolett `#9d5cff`) svever `0.8 m` over hodet til hvert merkede monster med en tynn lystråd ned til kroppen.
- **Trigger ved drap:** Så fort *hvilken som helst* formel (Kraftstøt, Ildkule, Kutt, Stjerne-glorie osv.) dreper et merket monster:
  1. Runen smeller rett ned i monsteret (`0.08s`) og komprimeres til et blendende hvit-gull/fiolett stjernepunkt.
  2. **Detonasjon:** En virvlende **formørkelses-sjokkbølge** av gyllent sollys + mørkelilla skyggeflammer eksploderer i radius `area` (`3.8 m` på Lv 1 → `7.5 m+` på Lv 15)!
  3. **Kjedereaksjon:** Dreper eksplosjonen et *annet* merket monster i nærheten, utløses neste detonasjon etter `0.09s` forsinkelse → kjedereaksjon som rydder hele flokker med rytmisk *BOOM-BOOM-BOOM!*
- **Skalering:**
  - `count`: +2 merkede monstre per oppgradering.
  - `area`: +12 % eksplosjonsradius per oppgradering.
  - `damage`: +25 % eksplosjonsskade per oppgradering.
  - `cooldown`: ×0.90 kortere intervall mellom hver merkebølge.

---

### B. Stjerne-glorie (`starHalo` — Passiv Lys / Gate of Light)
*Se [star-halo.jpg](./star-halo.jpg).*

- **Passiv anime-glorie:** Hvert `cooldown` (`2.6s` → ned mot `1.3s`) åpner en glødende **halvsirkel av små gylne magiske ringer** bak skuldrene til lærlingen mens han løper/hopper — uten å avbryte andre kast!
- **3-stegs automatisk sekvens:**
  1. **Fremkalling (`0.00s – 0.20s`):** `count` (`3` på Lv 1 → opptil `12` på Lv 15) eteriske, spisse **gylne lysspyd / stjernesverd** skyter ut fra ringene i vifteform bak ryggen hans.
  2. **Låsing (`0.20s – 0.45s`):** Spydene vrir seg skarpt mot de nærmeste fiendene (fordelt utover flokken, eller konsentrert på en boss hvis få fiender er igjen!) og henger et stramt `0.25s` øyeblikk med et blendende **stjerneglimt** på hver spiss.
  3. **Synkront regn (`0.45s+`):** Alle spydene skyter ned samtidig (eller med `0.03s` rapid-fire stagger) i stramme gylne lysstriper! Hvert spyd borer seg ned i bakken/fienden og detonerer i et lite, skarpt **stjerneformet Lys-AoE** (`area`: `1.8 m` → `3.6 m`) som skader alle i klyngen!
- **Skalering:**
  - `count`: +2 spyd i glorien per oppgradering (gir visuelt større og rikere anime-glorie!).
  - `area`: +12 % radius på hvert stjerne-nedslag.
  - `damage`: +25 % skade per spyd.
  - `cooldown`: ×0.91 raskere salver.

---

### C. Avgrunns-teppe (`abyssCarpet` — Aktiv Mørke AoE)
*Visuell stil: Studio Ghibli (Spirited Away / Mononoke mørke ånder) × anime skyggefelt.*

- **Kasting:** Lærlingen slår venstre hånd ned mot bakken (fiolette runer på underarmen, `slam`-aktig venstrehånds-impuls) og kaster ut en mørk kule som sprer seg til en bred, boblende **blekksvart og kosmisk fiolett skyggepøl** (`#0d0818` kjerne, `#8c4dff` / `#d946ef` glødende kant) under målområdet.
- **Effekt i sonen (`duration`: `4.5s` → `8.5s`, `area`: `5.0 m` → `10.5 m`):**
  - Dusinvis av stiliserte, vuggende **blekksvarte skyggehender og røyk-tentakler med glødende lilla kontur** skyter opp av bakken!
  - **Crowd Control:** Alle vanlige monstre og svermer i teppet **bremses kraftig (`-55 %` til `-75 %` fart)** og tar jevn mørk skade hvert `0.25s`.
  - **Visuell payoff:** Små svermedderkopper og slimer som dør i teppet blir **grepet av to skyggehender og dratt rett ned i mørket** med en lilla boblepuff!
  - **Oppgradering Lv 1 → Lv 15:** Fra liten blekkpøl med få hender → bredt domene med glødende lilla øyne i mørket → gigantiske spektrale skyggearmer som klemmer hele horder!
- **Skalering:**
  - `area`: +14 % teppe-radius per oppgradering.
  - `duration`: +20 % varighet.
  - `damage`: +25 % skade per sekund (DoT) + avslutningsklem.
  - `cooldown`: ×0.92 kortere ventetid.

---

### D. Sol-katedral (`sunCathedral` — Aktiv Lys AoE)
*Visuell stil: Himmelsk gyllen rosevindu-mandala × anime orbital-søyler.*

- **Kasting:** Lærlingen hever staven med begge hender (gjenbruk `raise`-posituren i `poses.ts` med gyllent lys `gold = 1`!). Et stort, intrikat **gyllent katedral-runemønster (mandala)** tegnes på skogbunnen der du sikter (`area`: `7.0 m` → `14.0 m` radius).
- **Effekt:**
  1. **Varsel (`0.0s – 0.45s`):** Skyene lyser varmt opp over mandalaen, gyllent støv stiger opp fra runene.
  2. **Lyssøyler i trommevirvel (`0.45s – 1.8s`):** `count` (`5` på Lv 1 → opptil `13` på Lv 15) blendende **gylne-hvite sollyssøyler** (`r = 1.6–2.6 m` hver) hamrer ned fra himmelen én etter én med `0.10s` mellomrom over hele sirkelen — med kraftig gull-hvit bakke-sjokkbølge, stagger på troll/edderkopper og enorm skade på hele svermer!
  3. **Hellig etterglød (`1.8s – 4.5s`):** Mandalaen blir liggende med myke, stigende gull- og mintgull-støvkorn. Står **magikeren** inni sirkelen, regenererer han rolig litt liv (f.eks. `3–6 %` maks HP/s) — belønner aggressiv posisjonering!
- **Skalering:**
  - `count`: +2 himmelske lyssøyler per oppgradering.
  - `area`: +12 % større katedral-sirkel og bredere søyler.
  - `damage`: +25 % skade per lyssøyle (+ litt bedre healing).
  - `cooldown`: ×0.92 kortere ventetid.
