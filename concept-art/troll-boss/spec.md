# Konsept & Kode-audit: Fjelltrollet (The Troll Boss)

**Referansefiler:**
- Karakterark (Boss — Fjelltrollet): [character-sheet.jpg](./character-sheet.jpg)
- Angrepsanimasjoner (Boss): [attack-animations.jpg](./attack-animations.jpg)
- Referanseark (Skogstroll — grunnstil & anatomi): [forest-troll-reference.jpg](./forest-troll-reference.jpg)
- Referanseark (4-stegs forsteiningsdød & debris): [forest-troll-death-reference.jpg](./forest-troll-death-reference.jpg)
- Eksisterende kode: `src/enemies/TrollBoss.ts`, `src/enemies/trollBossMath.ts`, `src/enemies/TrollHazards.ts`, `src/enemies/Troll.ts`

---

## 1. Kode-audit & Visuell kritikk av dagens implementasjon

### Hva som fungerer bra i dag
- **Rik, episk sluttsjef-design:** 7 distinkte angrep som tester alle ferdighetene til spilleren (hoppe over bølger og rullende trestammer, dodge kampesteiner sideveis, lese sprekker før steinpigger, vri seg løs fra grep, håndtere tilkalte småtroll, og overleve Fase 2-jordskjelvskritt).
- **Hierarkisk lem-rigg (`Limb { root, mid, end }`) + eksponentiell utjevning (`ease()`):** Gir allerede god struktur for skulder/albue/hånd og hofte/kne/ankel.
- **Matematikk og tester:** `trollBossMath.ts` er ren, godt dokumentert og testet — behold alle tall og hitboxer!

### Svakheter som bør fikses
1. **Blokkete robot-geometri (se `docs/screenshots/pr-42-face.png` og `pr-42-slam.png`):**
   - Armer og bein er rette 8-sidede sylindre (`limbGeo`), skjegget er 7 stive kjeglestaver (`beardGeo`), og kropp/hode er udeformerte `IcosahedronGeometry(1, 1)` med `flatShading: true`.
   - De glødende sprekkene i Fase 2 (`crackGeo = BoxGeometry(1, 1, 1)`) er rette klosser som stikker ut av huden!
   - **Løsning:** Oppgrader til samme håndmalte Studio Ghibli-kvalitet som `character-sheet.jpg` og `forest-troll-reference.jpg`: støy-deformert organisk granitt/bark-geometri, `TubeGeometry`-rot-skjegg, shader-basert mose og shader-basert forsteining/Voronoi-sprekker!
2. **Alvorlig per-frame GC-allokering i `update()` (`TrollBoss.ts:1016-1018`):**
   ```ts
   // I DAG (kjører HVER FRAME!):
   const base = i === 0 ? SKIN : i === 1 ? SKIN.clone().multiplyScalar(0.72) : SKIN.clone().lerp(new THREE.Color('#b8866a'), 0.35);
   m.color.copy(base).lerp(i === 1 ? STONE.clone().multiplyScalar(0.8) : STONE, stoneK);
   ```
   Dette allokerer 4–5 nye `THREE.Color`-instanser på hver eneste render-frame. Flytt `SKIN_DARK`, `SKIN_NOSE` og `STONE_DARK` ut som modul-konstanter! (Samme opprydding for `new THREE.Vector3` i `think()` på linje 475, 491, 564, 624, 701 og `new THREE.Color` i `burst()`.)
3. **Dødssekvensen utnytter ikke 4-stegs konseptet (`TrollBoss.ts:771-806`):**
   - I dag synker han bare rett ned på kne og forsvinner i `w.dust`-partikler i `onRemoved()`.
   - Oppgrader til den fulle **4-stegs forsteining → frosset statue → sprekker/risting → fysisk knusing i steinchunks**-sekvensen!
4. **Umalte farer i `TrollHazards.ts`:**
   - Steinpiggene er nakne 5-sidede kjegler, kampesteinene er lavpoly-icosahedrons (bruk heller `boulder()` fra `src/world/painted/boulder.ts`!), og bølgene er flate beige `MeshBasicMaterial`-bånd uten støv-kam eller kontrast.
5. **Manglende nærkamp-telegraph for `swipe` og `grab`:**
   - `swipe` bør ha en synlig fartsbue/vindstripe (smear arc) når furua feier gjennom lufta, og `grab` bør ha en tydelig åpen-hånd-oppspenning med en subtil støv- eller skyggeindikator foran ham.

---

## 2. Visuelt design & 3D-geometri (Ghibli-stil)

Fjelltrollet skal føles som den **eldgamle, hus-store kongen** av arten vist i [forest-troll-reference.jpg](./forest-troll-reference.jpg) — samme DNA, samme håndmalte materialer og proporsjoner, men i kolossal fjellskala (~3,5–4× spillerens høyde):

### 1. Proporsjoner & Organisk Geometri (Unngå kuler og glatte sylindre)
- **Silhuett:** Tung, lutrygget og asymmetrisk kroppsbygning med massiv fjell-pukkel, enorme skuldre, lange gorilla-aktige armer som henger ned mot knærne, og korte, søyleaktige bein med brede, flate steinføtter.
- **Kropp, armer og bein:** Bygg torso, overarmer, underarmer, lår og legger med **støy-deformerte `BufferGeometry` / `LatheGeometry`-former** (gjenbruk/utvid støy-prinsippet fra `src/world/painted/boulder.ts` + `mergeVertices()` + `computeVertexNormals()`) slik at huden ligner grov, forvitret bark og grågrønn naturstein med myke fasetter — aldri glatte sylindre!
- **Ansikt & Hode:** Dypt innsunket mellom skuldrene.
  - Kraftig, overhengende steinete øyenbrynsbue.
  - Bred, knudrete potetnese.
  - Markant underbitt med to kraftige, buede elfenben-hoggtenner som stikker opp fra underkjeven (`jaw`).
  - Små, dyptliggende øyne med varm rav/gul glød (`#ffb84d`, `emissiveIntensity: 1.2`).
- **Hår og rot-skjegg:** Erstatt kjegle-skjegget med 9–14 tykke, bølgete, avsmalnende **«rot-lokker»** bygget med `tube()` (`src/player/apprentice/build.ts`) langs buede `CatmullRomCurve3`-baner i forvitret gråbrunt (`#7a7265` / `#5e564a`), hengende fra kjeven og nakken.
- **Hender & Føtter:** Store, knudrete steinknoker med **4 tykke fingre/klør** (ikke bare 3 små kuler!) og tunge, flate steinføtter med 4 grove tær.

### 2. Fjellrygg, Mose, Sopp & Furuer
- **Fjellrygg-stein:** 6–8 ujevne, malte kampesteiner (`boulder()`) smeltet inn i skuldre og pukkelrygg så overkroppen danner en ekte miniatyr-fjellkjede.
- **Shader-basert mose-lag (`paintedMaterial` / `normal.y > 0.35`):** Legg dyp skoggrønn og olivengrønn mose (`#466e2d` / `#5c8a38`) organisk over oversiden av skuldre, rygg, hode og underarmer — kombinert med noen opphøyde moseputer for silhuett.
- **Kjuker (shelf fungi) & bregner:** Lagdelte, halvsirkelformede kjuker i kremhvit/oker (`#d8b888` / `#8f6a42`) som stikker horisontalt ut fra skuldrene og overarmene (som i `character-sheet.jpg`), samt små slyngende ranker langs ryggen.
- **Tre krokete nordiske furuer på ryggen:** Bytt ut de kantete kjegle-trærne (`pine()`) med malte mini-furuer (bøyd stamme med `tube()` + myke, lagdelte bar-klaser i spillets nye `PaintedTree`-stil) som svaier svakt når han tramper og slår!

### 3. Klubba (Hel opprykket furu)
- Bygg furustammen med lett bøyd, knortete `tube()`/`LatheGeometry`, tykk **rotklump med jord og småstein** i treff-enden, og 7–9 vridde, avsmalnende røtter (`tube()` langs kurver) som spriker utover. Litt grønt barnål-kratt over grepet i høyre hånd.

### 4. Shader-oppgradering: Fase 2 (Steinkjempe) & Forsteining
Utvid trollets `paintedMaterial` (via `onBeforeCompile`) med to shader-uniformer som løser **både Fase 2 og Dødssekvensen** uten `BoxGeometry`-klosser:
- `uPetrifyProgress` (`0.0 → 1.0`): Krypende forsteining oppover kroppen basert på lokal `vPaintWorld.y + noise * 0.6`. Konverterer hud til kald, matt lysegrå granitt (`#8a8c8f`), fjerner metning i mosen (tørr, støvete grågrønn `#70756b`), og slukker øyeglød ved død.
- `uCrackProgress` (`0.0 → 1.0`) + `uCrackGlow` (`0.0 → 2.0`): Prosedyral **3D/2D Voronoi-sprekk-mønster** direkte i fragment-shaderen:
  - **I Fase 2 (Steinkjempe):** `uPetrifyProgress = 0.85`, `uCrackProgress = 1.0`, `uCrackGlow = 1.5 + 0.4 * sin(uTime * 3.0)` → glødende smeltet rav-oransje sprekker (`#ff7b1c` med gul kjerne `#ffd166`) lyser gjennom den grå steinhuden!
  - **I Dødssekvensen (Steg 3):** Sprekkene blir mørke, skarpe kløfter (med et svakt blekt glimt idet han brister) før han knuses!

---

## 3. Angrepsanimasjoner & VFX-spesifikasjon

Timing-tallene er låst mot eksisterende konstanter i `trollBossMath.ts`:

### Angrep 1: Klubbeslag (`slam`, `1.05s` / Fase 2: `0.75s`) & Feieslag (`swipe`, `0.7s`)
- **Klubbeslag (`slam`):**
  1. *Oppspenning:* Lener seg tungt bakover (`lean = -0.25`), løfter furuklubba høyt over hodet med begge skuldre involvert; furuene på ryggen lener seg bakover og støv drysser fra rotklumpen.
  2. *Nedslag:* Eksplosiv akselerasjon (`rate = 30`) rett ned i bakken med en **hit-pause / tyngdefølelse** (0.06s knuse-kompresjon i knærne), kraftig jordsky, flyvende jordklumper og en malt **jord-sjokkbølge** (`TrollHazards.wave` med bølgete steinete støvkam + støvsky-partikler langs kanten).
- **Feieslag (`swipe`):**
  1. *Oppspenning:* Vrir hele overkroppen kraftig til høyre (`twist = -0.9`) med klubba trukket lavt og langt bak.
  2. *Sveip:* Pisker overkroppen helt rundt til venstre (`twist = +1.0`). Legg til en stor, håndtegnet **hvit-beige fartsbue (smear arc mesh)** langs sveipbanen i 0.22s for å gjøre den `8.5 m` lange rekkevidden umiddelbart lesbar!

### Angrep 2: Grep, Klem & Kast (`grab` → `hold` → `throw`)
1. **Grep (`grab`, `grabWindup = 0.6s`):** Venstre kjempehånd åpner alle 4 fingre bredt og feier lavt rett langs skogbunnen mot spilleren med støvstripe etter knokene.
2. **Hold (`hold`, `1.8s` / 8 trykk):** Løfter magikeren høyt opp foran det snerrende, skjeggete fjeset. Kjeven åpner og brummer, og for hvert `struggle()`-trykk rykker hånden litt og løsner grepet visuelt!
3. **Kast (`throw`, `0.42s` slipp):** Trekker armen langt bakover med overkroppsvridning, så en tung overarms-sleng som sender magikeren gjennom lufta med fartsstripe.

### Angrep 3: Kampestein (`boulder`, `1.0s`) & Rullende Furu (`tree`, `1.2s`)
- **Oppgraving (`0% – 35%`):** Bøyer seg dypt ned (`lean = 0.75`), slår venstre neve i bakken og **river opp** enten en mosegrodd `boulder()`-kampestein eller en hel malt furu (med stor jord- og gress-eksplosjon!).
- **Kast & Rulling:**
  - *Kampestein:* Må unngås sideveis. Etterlater jevnt støvspor og små steinfliser mens den ruller, og knuses i 8–10 små steinbiter på slutten av banen.
  - *Rullende furu:* Ligger på tvers og ruller mot spilleren (**hopp over den!**). Bruk malt bark, avbrukne røtter i ene enden og noen krokete grønne grener i den andre, med tydelig støvsky under rullelinjen.

### Angrep 4: Jordstamp & Steinpigger (`stomp`, `stompWindup = 0.8s`)
- **Oppspenning:** Løfter høyre steinfot høyt med kneet bøyd og armene ut til siden for balanse (tungt vektskifte over på venstre bein!).
- **Stamp & Pigger:** Foten smeller i bakken → mørke, håndtegnede **jordsprekker** raser framover langs bakken (`spikeWarn = 0.45s` per pigg, 1 linje i Fase 1, 3 vifte-linjer i Fase 2) og eksploderer sekvensielt opp i **fasetterte, malte granittpigger** (bytt 5-sidet kjegle til deformert, taggete steinprismer med `solidPaint` + kontur og jord/grus-sprut!).

### Angrep 5: Brøl (`roar`, `1.7s`) & Fase 2 Steinkjempe (`transform`, `2.2s`)
- **Brøl:** Kaster hodet bakover (`headX = -0.55`), gaper vidt (`jaw = 0.7`), spenner brystkassen og sender 2–3 ekspanderende, håndtegnede **lydbølge-ringer** ut fra munnen mens små skogstroll klatrer opp av bakken med jord-sprut rundt spilleren.
- **Fase 2-forvandling (50 % HP):**
  - 2.2s dramatisk forvandling der `uPetrifyProgress` kryper over ham, `uCrackProgress` tenner glødende rav-oransje Voronoi-sprekker over hele brystet og skuldrene, steinbiter og gnister drysser ned, og øynene flammer gyllent.
  - Deretter sender **hvert eneste tunge fottrinn** en kort, glødende jordskjelv-ring (`quakeMax = 9 m`) langs bakken!

---

## 4. 4-Stegs Dødssekvens (Forsteining → Statue → Sprekker → Knusing)

Basert på [forest-troll-death-reference.jpg](./forest-troll-death-reference.jpg). Sett `linger = 4.2` (eller styr opprydding etter steg 4):

### Steg 1: Dødsøyeblikk & Krypende Forsteining (`0.0s – 0.9s`)
- Trollet sjangler litt bakover med et siste tungt brøl og faller delvis ned mot knærne mens animasjonshastigheten bremser jevnt ned (`timeScale: 1.0 → 0.0`).
- Shader-uniformen `uPetrifyProgress` går fra `0.0 → 1.0` nedenfra og opp (føtter/hender → torso → hode) med støy-kant, slik at huden blir kald, matt granitt og den grønne mosen tørker til støvete grågrønn.
- Øynenes glød og Fase 2-sprekkgløden slukner fullstendig til kald stein.

### Steg 2: Frosset Steinstatue (`0.9s – 1.7s`)
- **Helt stiv statue** i sin siste dramatiske positur (ingen pusting, ingen bevegelse, furuene slutter å svaie).
- 0.8 sekunders dramatisk stillhet så spilleren tydelig oppfatter at kjempen har blitt til stein.

### Steg 3: Sprekkdannelse & Risting (`1.7s – 2.4s`)
- Statuen begynner å vibrere med økende posisjons-jitter (`±0.02 → ±0.09 m` høyfrekvent risting).
- `uCrackProgress` går raskt `0.0 → 1.0` med skarpe, dype svarte/svakt hvitglødende Voronoi-sprekker som sprer seg ut fra brystet og leddene.
- Forvarsels-partikler: små gruskorn, steinstøv og noen løse moseflak drysser ned fra skuldrene og spretter på bakken.

### Steg 4: Knusing i mange biter (`2.4s+`)
- På eksakt `2.4s`: Skjul hoved-meshen til trollet (og utløs sterk `w.shake(0.95)` + knuselyd).
- **Spawn 35–55 individuelle debris-biter** fra trollets kroppsvolum med `InstancedMesh` (eller pool av 4 fasetterte `boulder()`-steinchunks + løse moseklumper + kjuker + de 3 små furutrærne fra ryggen + den opprykkede klubba som velter!).
- **Fysikk:** Utadrettet eksplosjonsimpuls + tilfeldig `angularVelocity`, gravitasjon og bakkekollisjon (`groundAt(x, z)`) med sprett (`restitution ~ 0.25–0.35`) og friksjon til alt legger seg som en naturlig steinhaug.
- **VFX:** Kraftig, håndtegnet Ghibli-støvsky (20–30 myke, store lysegrå røyk-kuler/billboards som ekspanderer og fader rolig ut) + trofé-tannen (`buildTooth`) som stiger opp fra midten av steinhaugen!
- **Opprydding:** Etter `6–8 sekunder` på bakken synker steinbitene sakte ned i jorden (`y -= dt * 0.4` eller skaleres ned til `0`) for ren ytelse.
