# Konsept & Kode-audit: Knusbare Verdens-props (Kasser, Tønner & Småsteiner)

**Referansefiler:**
- Prop-design & varianter: [props-sheet.jpg](./props-sheet.jpg)
- Destruksjon & biter (`Hel → Skadet → Knust i biter`): [props-destruction.jpg](./props-destruction.jpg)
- Eksisterende kode: `src/world/Props.ts`, `src/world/destruction/pieces.ts`, `src/world/destruction/build.ts`, `src/world/destruction/Destruction.ts`, `src/world/Rocks.ts`

---

## 1. Kode-audit av dagens props

### Hva som allerede fungerer rått (behold dette!)
- **1-til-1 fysikk-destruksjon (`pieces.ts` + `Props.ts`):** Hver kasse og tønne bygges av de nøyaktig samme delene (`PieceSpec[]`) som spretter avgårde som Rapier-legemer når de knuses, og `Props.meshFrom()` slår sammen geometri per materiale for få tegnekall.

### Svakheter som gjør at propsene ser ut som gamle lavpoly-blokker
1. **Helt flate trekasser (`pieces.ts:72-103`):** `cratePieces()` er bare 2 flate planker per side og 4 rette hjørnestolper — ingen **skråavstiver (diagonal Z-bjelke)**, ingen forsenket plankeflate, ingen mørke **hjørnebeslag av smijern**, og ingen mose/stjerne-detalj.
2. **Rette sylindertønner uten buk (`pieces.ts:108-130`):** `barrelPieces()` bruker 12 helt rette, flate `BoxGeometry`-staver — så tønna ser ut som en tynn rørstump i stedet for en fyldig, **buet eiketønne** med jernbånd og nedsenket lokk med trepropp!
3. **Knusbare småsteiner skiller seg ikke fra faste steiner (`Props.ts:128-142` vs `Rocks.ts`):**
   - Begge bruker nøyaktig samme `boulder()` + `MATERIALS.stone` — spilleren har **null visuell hint** om hvilke småsteiner som kan dyttes og knuses!
   - **Løsning:** Gi de knusbare steinene tydelige, naturlige **sprekker**, moseklumper og 3 varianter (inkl. én med svake lysende cyan krystallspisser i sprekkene og én med små oransje skogsopper) — da skjønner spilleren instinktivt at de kan knuses!
4. **Manglende skade-tilstand & konturlinjer (`build.ts` + `Props.ts:149-170`):**
   - Props mangler tynn, varm mørkebrun konturlinje (`#2b1e16` via `addOutline`) som resten av den malte skogen har fått.
   - Et raskt visuelt **«Skadet»-steg** (f.eks. mørke sprekker / økt jitter når `hp < maxHp * 0.5`) gjør at det føles dobbelt så tilfredsstillende før ting smeller i biter!

---

## 2. Design-spesifikasjon per prop-type

### 1. Trekasser — Stor (`0.85 m`) & Liten (`0.55 m`)
*Se [props-sheet.jpg](./props-sheet.jpg) kolonne 1 og [props-destruction.jpg](./props-destruction.jpg) rad 1.*

- **Rammeverk & dybde:**
  - Ytre tykk treramme (`woodLight` / `wood`) som stikker `0.025 m` utenfor de **forsenkede sideplankene** (3 horisontale/vertikale planker i vekslende `wood` og `woodDark` for liv og kontrast!).
  - **Diagonal Z-bjelke** på skrå over hver sideflate (`rot: [0, a, ±Math.PI / 4]`) — dette gir umiddelbart den klassiske, ikoniske eventyrkasse-silhuetten!
  - **Smijernsbeslag på hjørnene:** L-formede mørke metallplater (`metal`, `#585c66`) i alle 8 hjørner med små nagler.
  - **Sjarmerende Ghibli-detalj:** En liten innbrent/malt stjernerune på én side + en liten moseflekk langs bunnkanten.
- **Knusing (`cratePieces`):** Når kassa ryker, flyr de individuelle plankene, skråbjelkene, hjørnestolpene og metallhjørnene til alle kanter i en varm støvsky av sagflis og trebiter!

### 2. Eiketønner (`BARREL`: radius `0.38 m`, høyde `0.95 m`)
*Se [props-sheet.jpg](./props-sheet.jpg) kolonne 2 og [props-destruction.jpg](./props-destruction.jpg) rad 2.*

- **Buende tønne-silhuett (IKKE rett sylinder!):**
  - Gi stavene (12 stk) en ekte **tønne-buk**: bredere på midten (`r_mid = 0.40 m`) enn oppe og nede (`r_end = 0.32 m`), enten med en lett bøyd `hull`/3-segments stav-geometri (`curve`-profil langs `y`) eller to skråstilte halv-staver per stav som møtes mykt på midten!
  - Veksle stavfargene rytmisk mellom varm honningeik (`#bd833e`) og mørkere valnøtteik (`#7d5232`) så de individuelle plankene synes tydelig.
- **Jernbånd & Lokk:**
  - **2 tykke, hamrede smijernsbånd** (`y = ±0.24 m`, formet som flate bånd rundt buken, ikke tynne runde rør!) med små nagler.
  - **Nedsenket topplokk** (`0.04 m` under overkanten av stavene så man ser tønnekanten!) med en liten rund **trepropp (bung)** litt ut fra midten.
- **Knusing (`barrelPieces`):** Ved treff spretter de to jernringene av, lokket flyr opp, og de 12 buede eikestavene eksploderer utover i en rund støvsky!

### 3. Knusbare Småsteiner (`rock`, `0.36–0.50 m`, 3 varianter)
*Se [props-sheet.jpg](./props-sheet.jpg) kolonne 3 og [props-destruction.jpg](./props-destruction.jpg) rad 3.*

For å skille knusbare steiner tydelig fra faste `Rocks.ts`-kampesteiner:
- **Variant (a) — Sprukken mosegranitt:** Kompakt, fasettert `boulder()` med **dype, synlige mørke sprekker** (malt eller skjært inn / mørk Voronoi-sprekk i `paintedMaterial`) + tykk myk mosepute øverst.
- **Variant (b) — Krystallstein (Magisk malm):** Sprukken mosegranitt med **2–3 små, skråstilte lysende is-cyan krystallspisser** (`#7ef4ff`, `emissiveIntensity: 0.7`, `gloss: 0.9`) som stikker opp av sprekkene! Gir magisk variasjon i skogen og glitrer svakt når de knuses!
- **Variant (c) — Lagdelt skifer med sopp:** Skrå, trappeformet lagdelt skiferstein med grønne mosekanter og 2 bittesmå oransje skogsopper på siden.
- **Knusing (`rockPieces`):** Sprekker først opp i dypere sprekker ved skade (`hp < 50 %`), og eksploderer ved brudd i **6 fasetterte steinchunks**, 2–3 løse moseklumper, småstein, en håndmalt grå Ghibli-støvsky (og cyan gnister hvis det var variant b!).

---

## 3. Felles teknisk tips til `src/world/destruction/build.ts`
- **Tynn varmbrun kontur (`#2b1e16`):** Legg `addOutline(mesh, 0.014, '#2b1e16')` på `crate`, `smallCrate`, `barrel` og knusbar `rock` i `Props.ts` (behold myke normaler på buede tønner/steiner, eller bruk bare kontur på ytterkroppen for å spare draw calls).
- **Fargepalett:** Harmonerer 100 % med `concept-art/buildings/spec.md`:
  - Varm honningfuru `#bd833e`, Mørk valnøtteik `#63432c`, Hamret jern `#585c66`, Forvitret granitt `#9c9b94`, Sprekk-kull `#232124`, Skogsmose `#669138`, Krystall-cyan `#7ef4ff`.
