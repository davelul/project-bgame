# Konsept & Arkitektur-spec: Hytta i Skogen (`cottage` & `hut`)

**Referansefiler:**
- Eksteriør (Trollmannshytta + Lille Skogshytta + detaljer): [cottage-exterior.jpg](./cottage-exterior.jpg)
- Interiør & knusbare møbler (snitt + props): [cottage-interior.jpg](./cottage-interior.jpg)
- Meny-nøkkelbilde (samme hytte i kontekst): [../menu/menu-background.jpg](../menu/menu-background.jpg)
- Eksisterende kode: `src/world/buildings/plan.ts`, `src/world/buildings/Buildings.ts`, `src/world/destruction/build.ts`, `src/world/layout.ts`, `src/world/Places.ts`

---

## 1. Kode-audit av dagens bygninger

### Hva som fungerer kjempebra (behold dette!)
- **Ekte knusbar arkitektur (`plan.ts` + `Buildings.ts`):** Hver veggseksjon, takflate, gavl, pipe, dør og hvert møbel (peis, bord, 3 krakker, seng, bokhylle med bøker/flasker, bordlykt, tønne) er allerede en egen `Prop` med `supports`-avhengigheter så taket raser når veggene ryker, og alt kan brenne, kuttes og sprenges!
- **Plassering & omgivelser (`layout.ts` + `Places.ts`):** Hovedhytta (`cottage`, `6.0 × 4.6 m`) står allerede på en egen haug med mosegrodd steintrapp opp mot døra, og lille skogshytta (`hut`, `4.2 × 3.6 m`) står ved skogkanten.

### Hvorfor hyttene fortsatt ser litt «klossete» ut (og hvordan vi løfter dem til Studio Ghibli-nivå!)
1. **Rette kasser & glatte sylindre (`plan.ts:142-149`, `destruction/build.ts`):**
   - Tømmerstokkene slutter helt flatt ved hjørnene uten klassiske nordiske **lafteknuter** (overlappende stokkeender som stikker ~0.18–0.22 m forbi hjørnene).
   - Takflatene er helt plane bokser uten synlige takspon/takstein-rader, moseflak, eller lett organisk svai i mønet.
   - Døråpningen er firkantet i stedet for en myk, eventyrlig **bueformet tredør** med smijernshengsler.
2. **Manglende Ghibli-detaljer rundt eksteriøret:**
   - Mangler små, billige silhuett-løftere som gir enorm varme: **blomsterkasser med urter/blomster** under vinduene, åpne **treskodder** ved siden av sprossevinduene, **hengende messing-lykt** ved inngangsdøra (med varmt kveldslys!), **tørkede urtebunter** under gavl-takskjegget, og en liten **vedstabel** ved veggen!
3. **Lille Skogshytta (`hut`) sitt torvtak:**
   - I dag er taket bare grønnmalte planker. Ved å legge på noen få moseputer (`boulder()`-flak), små bregner, markblomster og 4–6 små oransje skogsopper på takflaten får den et ekte, levende **nordisk torvtak** (se `cottage-exterior.jpg` nederst i midten!).
4. **Konturlinjer & varme farger:**
   - Legg på tynne, varmbrune konturlinjer (`#2c1e16` via `addOutline` eller på hoveddeler) og lett støy-deformering på steinmuren/peis-steinene (samme teknikk som `Places.slab()` i `Places.ts:60-80`!) så muren og pipa ser ut som ekte, grovhugget naturstein!
5. **Lys-ytelse (`Buildings.ts:32-40`):**
   - Sjekk at peis- og lyktelysene bruker felles `LightPool` (`src/render/LightPool.ts`) slik at de ikke brenner opp faste punktlys-slots når spilleren er langt ute i skogen!

---

## 2. Design-spesifikasjon for Claude

### A. Trollmannshytta — Hovedhytte (`type: 'cottage'`, `6.0 × 4.6 m`)
- **Grunnmur & Trapp:** Mosegrodd natursteinmur med avrundede, ujevne steinblokker (`slab`/støy-boks) som glir naturlig inn i steintrappa fra `Places.ts`.
- **Laftede tømmervegger:** Varm honningbrun (`#b87c3c`) og dyp valnøtt (`#63432c`) med synlige **avrundede lafteknuter** i alle fire hjørner (stikker ut `0.18 m` i annenhver høyde!).
- **Tak:** Bratt, lett rustikk **terrakotta-rødt tre-/tegltak** (`#b24e35` / `#8f3b28`) med horisontale spon-/takstein-rader (subtil trappetrinn-geometri eller malt tekstur), **3–5 organiske moseflak** (`#5c8532`) og grov mørk mønebjelke + synlige taksperrer under takskjegget!
- **Steinpipe (venstre gavl):** Avsmalnende, grovhugget grå natursteinpipe (`#85837d` / `#66645e`) med mose på skuldrene og rolig stigende, håndmalt røyk fra toppen.
- **Dør & Vinduer:**
  - **Bueformet eikedør** med 2 svarte/mørkebrune smijernshengsler og dør-ring.
  - **Sprossevinduer** med varm, svak `emissive` innvendig gullglød (`#ffe078` som blir sterkere i skumringen!), åpne **treskodder** på sidene og **blomsterkasse** med grønne urter/små blomster under karmen.
  - **Ute-props ved døra:** Hengende messing-lykt på bjelke ved døra, en liten **vedstabel**, eiketønna som allerede finnes, og 2–3 små tørkede urtebunter under gavlen.

### B. Skogshytta — Liten laftehytte (`type: 'hut'`, `4.2 × 3.6 m`)
- Kompakt, koselig rund-laftet hytte med tydelige utstikkende lafteknuter, lav kraftig tredør og ett lite sprossevindu på siden.
- **Levende torvtak:** Tykt, ujevnt grønt moselag oppå takbjelkene (`#4c7a30` / `#62913b`) dekorert med små bregneblader, fargerike markblomster og små oransje hattesopper langs takkanten.

### C. Interiør (`furnishCottage` & `furnishHut` i `plan.ts`)
Behold den eksisterende, geniale 100 % knusbare møbelplanen i `plan.ts:468-589`, men løft detaljnivået:
- **Peis & Ildsted:** Rundet steinbue over ildstedet, tykk mørk trebjelke som peishylle, glødende kubber og levende flammepartikler.
- **Bokhylle & Brygg:** Skjeve, fargerike tryllebøker + **lysende glassflasker** (cyan `#5ef2ff`, lilla `#c084fc`, smaragd `#4ade80`) med svak `emissiveIntensity: 0.7` så rommet får et magisk skjær ved siden av det varme peislyset!
- **Seng:** Varmt rutete/lappeteppe i skoggrønt (`#4d7838` / `#649448`) og kremfarget lin-pute.
- **Bord & Bordlykt:** Solid trebord med 3 trebeinte krakker og en varmt glødende messinglykt på midten.
- **Destruksjon:** Når en formel (Ildkule, Dimensjonskutt, Meteor, Solformørkelse) treffer hytta, splintres den naturlig i **individuelle tømmerstokker, takplanker, steinblokker og glasskår** (akkurat som i `cottage-interior.jpg` nederst til høyre!).

---

## 3. Fargepalett
| Materiale | Farge | Bruk |
| --- | --- | --- |
| Varm honningtømmer | `#bd833e` | Laftevegger, gulvplanker, bord |
| Mørk valnøttbjelke | `#5c3e27` | Taksperrer, peishylle, skodder, seng |
| Terrakotta-tak | `#b35238` | Takstein/takspon på hovedhytta |
| Mosetak-grønn | `#5e8a33` | Torvtak på skogshytta & moseflak på hovedtaket |
| Forvitret steingrå | `#8a8882` | Grunnmur, steintrapp, pipe og peis |
| Varm lykt-gul | `#ffd86b` | Vindusglød, bordlykt, peislys |
| Magiske brygg | `#5ef2ff` / `#c084fc` / `#4ade80` | Glødende flasker i bokhylla |
| Konturlinje | `#2b1e16` | Tynn varmbrun Ghibli-kontur |
