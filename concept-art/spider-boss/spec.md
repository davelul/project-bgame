# Konsept & Kode-audit: Edderkoppdronningen (The Spider)

**Referansefiler:**
- Karakterark: [character-sheet.jpg](./character-sheet.jpg)
- Angrepsanimasjoner: [attack-animations.jpg](./attack-animations.jpg)
- Eksisterende kode: `src/enemies/SpiderBoss.ts`, `src/enemies/spiderBossMath.ts`, `src/enemies/SpiderWebs.ts`, `src/enemies/EggSac.ts`

---

## 1. Kode-audit & Visuell kritikk av dagens implementasjon

### Hva som fungerer bra i dag
- **Ekte 2-ledds IK-gange (`kneeAt` i `spiderBossMath.ts:189-217`, `SpiderBoss.ts:790-866`):** Føttene står plantet på terrenget og flyttes i to alternerende 4-beins-grupper, og ett bein kan sømløst overstyres til `stabLeg` eller `wantFront` ved `rear`. Dette er teknisk imponerende — **ikke kast bort IK-systemet!**
- **Variert kampdesign:** Nærkamp (front-bitt + flank/bak-beinstikk) balansert mot avstand (nettvolley, eggsekker, giftkjegle) og Fase 2-nettveggbur som kan brennes med ildmagi.
- **Gode bakkenett- og veggteksturer:** Prosedyralt tegnet lerret i `SpiderWebs.ts:27-113` ser allerede overraskende organisk ut.

### Svakheter som bør fikses
1. **Svart, uleselig silhuettklump (se `docs/screenshots/pr-41-bite.png`):**
   - Kropp `#2a2233` og bein `#1b1622` med `flatShading: true` og `roughness: 0.8` smelter sammen til en mørk, kantete klump mot det lyse grønne gresset. Du ser knapt hvor forkropp, bakkropp og bein møtes.
   - **Løsning:** Bytt til `solidPaint()` med varm/kjølig plomme-indigo-palett (`#352947` mid, `#51406b` light, `#7a6899` rim-highlight) og **`rim: 0.5`**! Lyskanten rundt lodne former og bein vil gjøre henne umiddelbart lesbar i både solskinn og skumring.
2. **Stive, nåletynne bein (`SpiderBoss.ts:47-49`):**
   - `thighGeo` og `shinGeo` er 6-sidede sylindre som ser ut som svarte fyrstikker med skarpe oktaeder-knær (`IcosahedronGeometry(0.17, 0)`).
   - Bør erstattes med buede, muskuløse og avsmalnende ledd (`LatheGeometry` / organisk profil), lodne hårtuster over kneleddene, og tydelige spisse klør nederst.
3. **Soppene og mosen på ryggen ser «limt på» ut (`SpiderBoss.ts:260-299`):**
   - Hver sopphatt er en ren halvkule på en rett sylinder. Gi dem mykt bølgede hatter (lett støy-deformert `LatheGeometry`), lett buede stilker (`tube()`), myk konturlinje og svak bioluminescerende halo/sporer som driver oppover fra bakkroppen!
4. **GC-allokeringer i `think()` (`SpiderBoss.ts`):**
   - Linje 613: `VENOM.clone().multiplyScalar(...)` kjører opptil `160 * dt` ganger per frame under `venom`-sprut!
   - Linje 504, 537, 543, 645, 680, 691: Oppretter `new THREE.Vector3(...)` og `new THREE.Color(...)` direkte i spill-løkken. Gjenbruk pre-allokerte felt.
5. **Flate varsler og enkel død:**
   - Giftkjeglen (`coneMat`) og stikk-ringen (`ringMat`) er enkle ensfargede `MeshBasicMaterial`-flater.
   - Dødsanimasjonen (`linger = 3.2`) bare senker kroppen og krøller beina — fortjener at soppene slukner gradvis, sporer stiger opp, og et tydelig siste rykk.

---

## 2. Visuelt design & 3D-geometri (Ghibli-stil)

### Kropp, Pels & Anatomi
- **Forkropp (Cephalothorax):** Mykt avrundet, lett støy-deformert pæreform i fløyelsmørk plomme-grå (`solidPaint`, `rim: 0.45`, `wrap: 0.5`) med mørk indigo kontur (`#171022`).
- **Bakkropp (Abdomen):** Stor, tung og dråpeformet — dekket av myke, lagdelte **pels-tuster** (flate, lett buede hårtuster rundt nedre halvdel og langs sidene, orientert langs normalene) slik at silhuetten føles myk og lodden (som i Studio Ghibli / *Spirited Away*s Kamaji-vibber møter skogsdemon).
- **Ansikt & 8 øyne:**
  - Symmetrisk klynge av 8 blanke rubinrøde øyne (`#d91e36`, `emissiveIntensity: 1.2`, `gloss: 1.0`) med skarpe hvite dobbelt-glimt (`shineMat`).
  - To store buede elfenbensfargede **hoggtenner** (`tube()` langs en innoverbuet `CatmullRomCurve3`, ikke rette kjegler!) med mørk bunn og lys spiss, flankert av lodne pedipalper som dirrer lett i idle.
- **Åtte bein (behold IK-skjelettet!):**
  - **Lår (`thigh`):** Tykkest ved hoften og kneet, lett organisk bue + 3–4 lodne hårtuster langs oversiden.
  - **Kne (`knee`):** Avrundet ledd med en klynge strittende pels-tuster.
  - **Legg (`shin`):** Avsmalnende mot en mørk, blank klosspiss (`gloss: 0.6`).
  - Konturlinje på hvert ledd (`addOutline`) i dyp indigo `#171022` som følger beinskaleringen pent (pass på tykkelsen siden `bone()` skalerer `y` med lengden — bruk uniform tykkelse i verdensrommet eller bake lengden inn i geometrien i stedet for non-uniform `scale.y`!).

### Bioluminescerende sopphage på ryggen
- **Mosebase:** Myke overlappende moseputer (`boulder()`-deformert, flate) i 3 rike skoggrønne nyanser (`#3d5c30`, `#4f7a38`, `#659142`) langs hele oversiden av bakkroppen.
- **Sopp-klynger (10–14 sopper i 3 størrelser):**
  - Buede kremhvite stilker (`tube()`), paraply- og klokkeformede hatter med lyse prikker på toppen.
  - **Fase 1 farger:** Bioluminescerende turkis (`#45e8cf`), is-cyan (`#78f0ff`), varm rav-oransje (`#ffb347`) og lys lime (`#a8ff6a`). Svak pustende puls i `emissiveIntensity` (ulik fase per sopp).
  - **Fase 2 (Rasende, < 50 % HP):** Alle sopphatter skifter til pulserende **blodrød/karmosin (`#ff3838`)**, og pelsen på ryggen får et svakt varmt rødt gjenskinn (`rim` + `emissive`).
  - **Ambient VFX:** La 2–4 ørlite lysende spore-prikker (samme farge som soppene) drive rolig opp fra ryggen hennes hvert sekund!

### Eggsekker (`EggSac.ts`) & Trofé (`buildSilk`)
- **Eggsekker:** Avrundet pæreform i lys lavendel-hvit silke (`solidPaint` + `addOutline`), omsluttet av 4–5 skråstilte, ujevne silkebånd (`TubeGeometry`), med en klynge av små glødende limegrønne øyeprikker som pulserer raskere og kraftigere etter hvert som `ripeness` nærmer seg `1.0`.
- **Trofé (`buildSilk`):** En sjarmerende håndmalt tresnelle/spole viklet tett med lysende hvit-lavendel silketråd, med én liten glødende turkis sopp spirende opp fra kanten (se `character-sheet.jpg`!).

---

## 3. Angrepsanimasjoner & VFX-spesifikasjon

Timing-tallene er låst mot eksisterende konstanter i `spiderBossMath.ts`:

### Angrep 1: Hoggbitt (`bite`, `biteWindup = 0.55s`)
1. **Oppspenning (`0.0s – 0.55s`):**
   - Hun rygger kort tilbake mens forkroppen reiser seg (`rear → 0.55`) og de to fremste beinparene løftes truende i lufta med krummede klør.
   - Kjevene spiles maksimalt opp (`fangOpen → 1.0`), de 8 røde øynene blusser opp (`glow → 2.4`), og en liten rød-hvit gnist/glimt blinker på hoggtennene.
2. **Utfall & Bitt (`0.55s – 0.71s`):**
   - Eksplosivt framover-utfall (`biteLunge = 10 m/s`), forkroppen kaster seg nedover (`dip → 1.0`), kjevene smeller igjen på `0.65s`.
   - **Ny VFX:** En skarp, håndtegnet **hvit-karmosin bitt-bue (slash-arc)** (to kryssende halvmåne-plan foran kjevene som fader ut på 0.18s) gjør treffsonen krystallklar!

### Angrep 2: Beinstikk (`stab`, `stabWindup = 0.6s`)
1. **Oppspenning (`0.0s – 0.6s`):**
   - Det valgte stikk-beinet (`stabLeg`) heves høyt og bakover som et spyd, med kneet spisset rett oppover.
   - **Telegraph på bakken:** En håndmalt, krympende rød sirkel med skarpe penselstrøk-kanter og et svakt fyll som tetter seg mot midten (låser seg på `65 %` av windup som i dagens kode, så spilleren rekker å rulle/løpe unna).
   - **Bein-glimt:** Gi klospissen på `stabLeg` et kort lyst glimt/rød kant mens det holdes oppe.
2. **Stikk (`0.6s – 0.67s`):**
   - Lynrask nedslag på 70 ms rett i senter av ringen med en kraftig, håndtegnet **støv- og jordsky** + skarp vertikal fartsstripe (motion streak) langs leggen.

### Angrep 3: Nettvolley (`volley`, `volleyWindup = 0.8s`) & Eggsekker (`eggs`)
1. **Nettvolley:**
   - Bakkroppen løftes høyt (`abdTilt → 1.0`), spinnvortene gløder sterkt perlehvitt (`#f3efff`), og hver gang en nettklump avfyres (hvert 70 ms) får bakkroppen et lite elastisk rekyl-rykk!
   - **Nettklump i flukt:** Erstatt `IcosahedronGeometry` med en myk, dråpeformet silkeklump som strekker seg i fartsretningen med små hvite trådstumper etter seg.
   - **Varselring på bakken:** Lys sølv-hvit krympende spiralring der hver klump skal lande.
2. **Eggsekker:**
   - Bakkroppen senkes lavt (`abdTilt → -0.6`) og pulserer ved hvert kast (3 i Fase 1, 4 i Fase 2). Eggsekkene lander med et mykt støvpuff og begynner umiddelbart å riste og lyse grønt.

### Angrep 4: Giftsprut (`venom`, `venomWindup = 0.85s`, `venomSpray = 1.0s`)
1. **Oppspenning (`0.0s – 0.85s`):**
   - Forkroppen senkes litt mot bakken, kjevene spiles opp og begynner å dryppe lysende limegrønne dråper.
   - **Bakke-telegraph:** Bytt ut ren `MeshBasicMaterial`-sektor med en **malt, pulserende syre-kjegle** (CanvasTexture med håndmalte bobler og ujevn børstekant) som vokser jevnt ut til `venomRange = 11 m`.
2. **Sprut (`0.85s – 1.85s`):**
   - Tett strøm av malte giftdråper + 2–3 myke, halvgjennomsiktige grønne tåkesky-bølger som ruller ut langs kjeglen. Hodet feier lett fra side til side under spruten for å selge spredningen!

### Angrep 5 (Fase 2): Nettvegg-Bur (`rear`, `1.8s`)
- Utløses ved 50 % HP og deretter hvert 18. sekund.
- Hun reiser seg majestetisk høyt på de bakerste 4 beina (`rear → 1.0`), de fremste 4 beina spriker dramatisk ut i lufta, og **alle soppene på ryggen blusser blodrødt**.
- På `0.9s`: Skyt synlige, stramme hvite **silkelinjer** (korte animerte linje-/bånd-meshes som strekker seg ut på 0.25s) ut til den sirkulære ringen av hengende nettvegger (`wallRadius = 12 m`, 3 tydelige rømingsåpninger).

### Dødssekvens (`linger = 3.2s`)
1. `0.0s – 0.8s`: Et siste skrik — hun rykker bakover, og de glødende soppene på ryggen begynner å flimre og slukne én etter én.
2. `0.8s – 2.2s`: Kroppen synker tungt ned i skogbunnen mens de 8 beina trekker seg sakte inn og krøller seg sammen under henne. En myk sky av lysende turkise/røde soppsporer stiger rolig til værs.
3. `2.2s – 3.2s`: Kroppen og beina falmer/synker rolig ned i mosen og støvet før trofé-snellen stiger opp.
