# Konsept & UI-audit: Innlastings- og Hovedmenybakgrunn (`#loading` & `.menu-main`)

**Ferdig nøkkelbilde:** [menu-background.jpg](./menu-background.jpg) (`1024×576`, 16:9 — kan eventuelt byttes ut senere med høyere oppløsning på samme filsti).

> **Art-direction-vurdering:** Sitter som et skudd! Venstre 35–40 % er rolig, stjerneklar kveldsskymring og mørk granskog (perfekt kontrast for `.menu-panel`), mens høyre side samler hele spillets identitet: Trollmannslærlingen med cyan stav og levende ild i venstre hånd, hytta, fossen, liljedammen, Slimkongen med gullkrone, Fjelltrollet i diset, og Edderkoppdronningens bioluminescerende sopper og rubinøyne nederst til høyre!
>
> **CSS-fokus-tips til Claude:** Bruk `background-size: cover; background-position: 68% 50%;` (eller `object-fit: cover; object-position: 68% 50%;`) så Trollmannslærlingen, hytta og fossen alltid holdes i bildeutsnittet selv på smalere vinduer, med en lett venstre-scrim (`linear-gradient(90deg, rgba(14,18,34,0.78) 0%, rgba(14,18,34,0.42) 34%, transparent 58%)`) så Fjelltrollet (rundt ~38–44 % fra venstre) IKKE blir mørklagt av menyen!

---

## 1. Kode-audit av dagens innlasting og meny

Filer gjennomgått: `index.html`, `src/style.css` (linje 1–125), `src/ui/Menus.ts`.

1. **Bar innlastingsskjerm (`index.html:11`, `src/style.css:5, 13-22`):**
   - Mens Three.js, fysikkmotoren (Rapier WASM) og den malte skogen laster inn, ser spilleren kun en flat lyseblå flate (`#cde6f5`) med ustylet hvit tekst `"Loading magic…"`.
   - En nøkkelillustrasjon (`menu-background.jpg`) kombinert med en enkel, varm glødende **rune-spinner / fremdriftslinje** vil umiddelbart sette Studio Ghibli-stemningen fra første millisekund.
2. **Utdatert menystil vs. ny malt skog (`src/style.css:79, 104, 112`):**
   - `.menu` bruker en generisk kald lilla scrim (`rgba(24, 16, 58, 0.82)`) og neon-rosa/gul/blå tittelgradient (`#ffe27a → #ff9fd6 → #9fd8ff`) fra den tidlige lavpoly-fasen.
   - Bør tones over til **varm skogsskymring / håndmalt Ghibli-stemning**: dyp skog-indigo scrim (`rgba(14, 18, 34, 0.78)`), varm gull-krem tittel (`#fff4cc → #f5c96b`) med myk mørkebrun konturskygge, og knapper med varmt tre-/gull-preg som harmonerer med den malte verdenen og de nye ikonene i `ikoner/`.
3. **Liten tekst-bug etter PR #50 (`src/ui/Menus.ts:108`):**
   - Pausemenyen har fortsatt knappen `'Change wizard'` (som kaller `onMainMenu()`), selv om PR #50 erstattet den gamle karaktervelgeren med den nye Trollmannslærlingen. Bør døpes om til `'Main menu'`.
4. **Sømløs overgang (Innlasting → Hovedmeny → Live 3D-verden):**
   - **Under `#loading`:** Vis `menu-background.jpg` fullskjerm (`object-fit: cover`) med en subtil, rolig Ken Burns-zoom (`scale: 1.0 → 1.04` over 12s) + svevende CSS-ildfluer og `"Loading magic…"` med en glødende cyan/gull stav-krystall-indikator.
   - **I hovedmenyen (`.menu-main`):** Bruk samme bakgrunn (så overgangen fra innlasting til meny er 100 % sømløs uten hopp!), og når spilleren trykker **«Start the adventure»**, fader bakgrunnen mykt ut (`opacity 0.6s`) rett inn i den ekte, levende 3D-skogen!

---

## 2. Komposisjonsplan for Nøkkelbildet (`menu-background.jpg`, 16:9 / 1920×1080)

Fordi `.menu-panel` i `src/style.css:73-99` alltid ligger **på venstre side** (`padding: 0 6vw`, bredde `≤ 440 px`), deles bildet bevisst i to soner:

```
┌──────────────────────────┬────────────────────────────────────────┐
│  VENSTRE SONE (0–40 %)   │        HØYRE HERO-SONE (40–100 %)      │
│                          │                                        │
│  Rolig, mørkere skumring │   Gyllen kveldssol & malte Ghibli-skyer│
│  & dyp nordisk furuskog  │   Fjelltrollets mosegrodde rygg i dis  │
│                          │   Tømmerhytte · Foss · Bekk · Liljedam │
│  [ Project Wizard ]      │   Slimkongen ved bredden               │
│  [ Survival / Free play ]│   Lærlingen på mosegrodd stein (forgr.)│
│  [ Start the adventure ] │   (cyan stav + levende ild i v. hånd!) │
│  [ Talents / Settings ]  │   Edderkopp-sopper gløder i mørk skog  │
└──────────────────────────┴────────────────────────────────────────┘
```

### Elementer som kobler bildet 100 % til spillet
1. **Trollmannslærlingen (høyre forgrunn, 3/4 ryggprofil på mosegrodd kampestein):** Grønn tunika med snøring, rufsete mørkebrunt hår (ingen spiss hatt), lærsekk med glødende bryggflasker, krokete stav i høyre hånd med blendende cyan krystall, og en liten levende rød-gul flamme i venstre hånd mens han skuer ut over dalen.
2. **Den malte skogen (sentrum-høyre mellomgrunn):** Spillets faktiske landemerker — den rødtakete tømmerhytta med varmt vinduslys og pipe-røyk, fossen som renner ut i bekken og liljedammen, og høye malte furuer.
3. **Subtile nikk til alle tre sjefer (uten å overfylle bildet):**
   - **Fjelltrollet:** Kolossal, halvt skjult mose- og furukledd fjellrygg-silhuett med to varme glødende rav-øyne langt bak i kveldsdiset.
   - **Slimkongen:** Liten smaragdgrønn gelé-silhuett med glitrende gullkrone ved kanten av liljedammen.
   - **Edderkoppdronningen:** Bioluminescerende turkise sopper og svake rubin-øyne gjemt dypt i den mørke skogbunnen helt til høyre.
4. **Lys & atmosfære:** Gyllen kveldssol som bryter gjennom myke Studio Ghibli-kumulusskyer med skrå solstråler, svevende ildfluer og magiske lysfnugg — som glir gradvis over i dyp, rolig midnattsindigo til venstre bak menytekstene.
