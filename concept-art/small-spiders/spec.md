# Konsept & Kode-audit: Små Edderkopper (Forest Spiders & Spiderlings)

**Referansefiler:**
- Karakter- og atferdsark: [character-sheet.jpg](./character-sheet.jpg)
- Dronningens stilreferanse: [../spider-boss/character-sheet.jpg](../spider-boss/character-sheet.jpg)
- Eksisterende kode: `src/enemies/Spider.ts`, `src/enemies/Swarm.ts`, `src/enemies/spiderBoss/SpiderModel.ts`, `src/enemies/spiderBoss/shapes.ts`

---

## 1. Kode-audit & Visuell kritikk av dagens implementasjon

### Kontrast mot nye `SpiderBoss` (PR #51–52)
Etter at Edderkoppdronningen ble bygget på nytt i `src/enemies/spiderBoss/SpiderModel.ts` med pæreformet kropp, pels-tuster (`tufts`), buede elfenbens-hoggtenner (`tube`) og organiske avsmalnende bein, ser de vanlige små edderkoppene i `src/enemies/Spider.ts` og svermedderkoppene i `src/enemies/Swarm.ts` synlig enklere ut:
1. **Rene kuler og rette sylindre (`Spider.ts:38-44, 155-212`):** Forkropp og bakkropp er udeformerte `SphereGeometry`-kuler, hoggtennene er rette `ConeGeometry`, og beina er rette sylindre med kule-knær.
2. **Enkel silhuett:** De har bare 8 rette små kjegler som «hårdotter», så på nært hold ser de glatte og plastaktige ut sammenlignet med den loddne dronningen.
3. **Per-frame GC-allokeringer i `Spider.ts:475-496`:** `update()` allokerer 4–6 `new THREE.Vector3()` (`up`, `fwd`, `back`, `right` + luftvektor) *hver eneste frame per edderkopp*. Pre-alloker som gjenbrukbare felt på klassen!

### Hva som fungerer kjempebra (behold dette!)
- **Atferden i `Spider.ts`:** Rykkvis løping, klatring opp trestammer/husvegger, **bakhold opp-ned på trestammer (`perch`)**, lav krumming før hopp (`crouch` → `air` pounce), og død på ryggen med inkrøllede bein.
- **Ytelsen i `Swarm.ts`:** Svermedderkoppene (`spiderling`) tegnes i ett eneste `InstancedMesh`-kall (+ ett kontur-kall) med shader-drevet beinbevegelse (`aPart`, `aHip`). Denne arkitekturen må beholdes!

---

## 2. Visuelt design & 3D-geometri (Ghibli-stil)

De små edderkoppene skal oppleves som **samme art og familie** som Edderkoppdronningen — myke, loddne, smidige skogsjegere som er passe skumle og passe sjarmerende, uten å stjele dronningens fullvoksne sopphage.

### Skogsedderkopp (`src/enemies/Spider.ts`)
- **Gjenbruk `src/enemies/spiderBoss/shapes.ts`!**
  - Bygg forkropp (kompakt pæreform) og bakkropp (fyldig dråpeform, litt flat under) med `surfaceGeometry()` på lavere detaljnivå (`detail = 12×8`) — da får alle små edderkopper samme organiske form som dronningen, med minimal ekstra trekantkostnad.
  - **Pels-tuster:** 12–16 myke, flate hårtuster (`tufts`) rundt silhuetten på bakkroppen og over øynene, som peker bakover og myker opp konturen.
- **Ansikt:**
  - **6 blanke øyne** (2 store i midten, 2 middels på siden, 2 små over) i mørk rav/brun eller rubin (avhengig av fargevariant) med skarpe hvite lysglimt (`gloss: 1.0`).
  - **2 buede elfenbens-hoggtenner** (`tube()` langs kurve, ikke rett kjegle!) + 2 små buede følere (pedipalper) som dirrer lett.
- **Ryggmønster & Mose-detalj:**
  - En klynge av **5–7 myke, svakt glødende flekker** (dråpe/oval-formede, én stor sentral + mindre rundt) som lyser svakt i skumringen (`emissiveIntensity: 0.45`).
  - **Størrelsesdetalj:** Store individer (`this.size > 1.05`) får én liten, asymmetrisk **mosedott + en ørliten kvist** på ryggen — et subtilt nikk til at de en dag kan vokse seg store og mosegrodde som dronningen!
- **Åtte organiske bein (behold eksisterende rigg-hierarki `hip → thigh → knee`):**
  - Erstatt rette sylindre med lett buede, avsmalnende lår og legger (`LatheGeometry` eller 2-segment `tube`, bakt til faste lengder så `addOutline` får jevn tykkelse!), liten lodden kne-tust og spiss mørk klospiss.
- **Materialer & Kontur:**
  - `solidPaint()` med `rim: 0.45`, `wrap: 0.55`, `shade: 0.45` — viktig at pelsen har varm/kjølig lystone og tydelig `rim` så de skiller seg klart fra skogbunnen!
  - Mørk fargetonet kontur (`#1e1624`), tynnere enn på bossen (`0.014–0.018 m`).

### Fargevarianter (`SPIDER_COLORS`)
| Variant | Pels (kropp) | Glødende ryggflekker | Øyne | Stemning |
| --- | --- | --- | --- | --- |
| 1. Plomme & Rav | `#4e3d5c` | `#ffb647` | Rav `#b86b1e` | Klassisk skogskymring |
| 2. Barkbrun & Mynte | `#594637` | `#6ef2d8` | Mørk brun `#382314` | Kamo på trestammer |
| 3. Mosegrønn & Gull | `#536939` | `#e8d84a` | Gylden `#c9981a` | Skjult i gress & bregner |
| 4. Skiferblå & Krimson | `#3f4b61` | `#ff5a6a` | Rubin `#a81c2e` | Aggressiv jeger |

### Svermedderkopp (`spiderling` i `src/enemies/Swarm.ts`)
- **Silhuett:** Mindre, rundere, mer kompakt kropp (nesten som en liten lodden kastanje) med **2 overdimensjonerte blanke hovedøyne** + 2 bittesmå sideøyne for umiddelbar søt-skummel lesbarhet i store svermer!
- **Ryggglød:** Én tydelig, rund **lysende limegrønn prikk** på bakenden (matcher de grønne prikkene som gløder inni `EggSac.ts` før klekking!).
- **Bein:** 8 korte, lett vinklede avsmalnende bein (behold `aPart`/`aHip` shader-animasjon i én `InstancedMesh`).

---

## 3. Animasjonsdetaljer å finpusse i `Spider.ts`
- **Lur på trestamme (`perch`):** Når hun sitter opp-ned på en trestamme, la følerne og frambeina dirre svakt i ventepositur — og når hun ser spilleren, gi en kort `0.15s` øye-glimt / krumming før spranget (`leap`).
- **Krum & Byks (`crouch` → `air`):** Senk bakkroppen ekstra lavt i `crouch`, løft knærne høyt, og strekk de to fremste beinparene aggressivt framover i `air` som gripeklør!
- **Død (`dead`):** Rask vipp over på ryggen med en liten støvsky, der de 8 beina krøller seg mykt innover med lett fjæring før hun krymper bort.
