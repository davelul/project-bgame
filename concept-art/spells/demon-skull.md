# Demon Skull: ofre et monster, tilkall en demonskalle

**Referansefiler:**
- Skallen (utseende, størrelse ved siden av magikeren): [demon-skull-character.jpg](./demon-skull-character.jpg). Dette arket er fasiten for utseendet.
- Skallens animasjoner: [demon-skull-animation.jpg](./demon-skull-animation.jpg) (tidene på arket er gjetninger fra bildemodellen, ikke fasit)
- Formelens effekter steg for steg: [demon-skull-effects.jpg](./demon-skull-effects.jpg) (skallen er tegnet for stor her)
- Kode: `src/magic/demonSkullMath.ts` (regler, tall, positurer), `DemonSkull.ts` (klokka), `demonSkullModel.ts` (selve skallen), `DemonSkullFx.ts` (alt du ser), `demonSkullCast.ts` (hvem som ofres og sprenges), `DemonSkullSpell.ts` (binder det sammen), `src/audio/DemonSkullSounds.ts`

## Bestemt av Petter

- En tilkallingsformel som **ofrer et mål**. Bare vanlige monstre kan ofres, aldri bosser.
- Den tilkaller en svevende, uhyggelig demonskalle som **følger magikeren**.
- Skallen er **permanent** når den først er tilkalt.
- Den sprenger et mål **hvert 10. sekund** («ganske sjeldent i starten»), og smellet skader alle rundt målet. Ventetiden kan kortes ned med oppgraderingskort.
- **Størrelsen på offeret bestemmer styrken på smellene** (skade og rekkevidde), ikke hvor ofte det smeller.
- 3D-skallen er laget av Petter i Meshy fra ark 1 (teksturmodus N1, bare fargekart). `scripts/prepare-demon-skull.mjs` gjør den klar: kjeven skjæres løs i kjeveleddene, modellen forenkles fra 930 000 til 42 000 trekanter, og fargekartet krympes. Resultatet er `public/models/demon-skull.glb` (2 MB). Originalen på 35 MB ligger ikke i repoet.

## Utseende

Elfenbenshvit skalle med sprekker som gløder karmosinrødt, to forkullede værhorn som krøller seg forover, rød sjeleild i skrå øyehuler med hvitglødende pupiller, og en løs kjeve som henger etter og klaprer. I panna står seglet: et loddrett spalteøye i en trekant med spissen ned. Det samme seglet brennes inn i ofrene og målene. I stedet for hals har den en hale av svart røyk med glør og bleke, blågrønne sjeler.

Farger: karmosinrødt, svart og bein til demonen, blek blågrønn til sjelene. Det skiller den fra Fireball (oransje og gult) og Gravity Crush (fiolett).

## Gangen i formelen

1. **Merke:** Med formelen valgt lyser seglet over det monsteret siktet peker på.
2. **Ofring:** Venstreklikk. Verden mister fargene (bare rødt og sjelefargen står igjen) og går sakte et øyeblikk. En ring brenner seg inn i bakken, monsteret blir til aske, og sjelen rives opp av det.
3. **Tilkalling:** Sjelen skjærer en rift i lufta over stedet. Skallen presser seg ut av mørket med ansiktet mot deg, brøler, og flyr bort til skulderen din.
4. **Blikket:** Når det er tid for et smell fester skallen blikket på monsteret med flest naboer. En tynn rød strek trekkes fra øynene, seglet brenner over målet, og ringene på bakken viser hvor langt smellet når.
5. **Smellet:** Et kort mørkt blunk, så ild i stråler ut fra målet, svart røyk og en tynn ring langs bakken.
6. **Høsten:** Sjelene til de som døde flyr i buer inn i kjeften på skallen.
7. **Avskjed:** Ofrer du et nytt monster brenner den gamle skallen bort fra hornspissene mens den nye kommer.

## Tallene (forslag, ligger i Balance Editor under `spells` → `DEMON_SKULL`)

| Offer | Hvem | Skade på målet | Skade rundt | Rekkevidde | Skallen |
|---|---|---|---|---|---|
| Lite | slimelinger, edderkoppunger, små slimer | 400 | 250 | 4 m | liten |
| Middels | biller, edderkopper, ulver, mellomstore slimer | 550 | 350 | 5 m | middels |
| Stort | troll, Leshy, Glutton og elitemonstre | 750 | 480 | 6 m | stor |

- Ett smell hvert 10. sekund, første smell 2,5 s etter tilkallingen. Kort kan korte det ned til 4 s.
- Målet velges innen 24 m fra skallen. Bosser kan ikke ofres, men tar vanlig skade av smellene.
- Formelen kan brukes igjen etter 45 s. Da byttes skallen ut med en som er så sterk som det nye offeret.
- Kort: skade, større smell, kortere ventetid.
- Låses opp av målet «Hold out for 7 minutes».
