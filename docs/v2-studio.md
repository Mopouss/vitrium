# Vitrium V2 – nahrávacie štúdio (koncept)

Podľa náčrtu v zošite (2. 12. 2026). Cieľ: štýl BandLabu, ale jednoduchý a ľahko pochopiteľný, a pri tom
veľa na výber. Všetko beží offline v tom istom programe (bez účtu a bez cloudu), licencia ostáva GPL v3.

## Ako to bude vyzerať
- Nová záložka **Štúdio** vedľa terajšieho ampu. Amp ostáva ako je a stáva sa „vstupom“ pre gitarovú a basovú stopu.
- Hore: ▶/⏸, nahrávanie, tempo (BPM), metronóm, takt, značky sekcií (sloha, refrén…).
- Pod tým časová os a stopy pod sebou, každá ako pás blokov (klipov):

| Stopa | Čo v nej je | Ako sa robí |
|---|---|---|
| Gitara | zvuk (waveform) | nahrávka cez terajší amp a preset |
| Bicie | bloky vzorov | krokový sekvencer, viac súprav bicích, vlastné vzory |
| Basa | zvuk | basové ampy (netreba nový program, iba basové modely a presety) |
| Hlas | zvuk | mikrofón + efekty: EQ, kompresor, reverb, delay, autotune |
| Keyboard | noty (piano roll) | MIDI klávesy alebo klávesnica PC, veľa zvukov a efektov |
| Efekty | jednorazové zvuky | crash, whoosh, riser, fade in/out, reverse… |

- Každá stopa: hlasitosť, panoráma, mute, solo, nahrávanie zapnúť/vypnúť.
- Klip sa dá posúvať, strihať, kopírovať, opakovať (loop) a stlmiť do stratena (fade).
- Viac nahrávok jednej časti (takes) – vyberieš najlepšiu.
- Export celej skladby do WAV (neskôr MP3) a projekt sa ukladá ako priečinok (WAV súbory + `projekt.json`).

## Taby na gitaru
- Editor tabov: 6 strún, prsty na pražcoch, dĺžky nôt, techniky (bend, slide, hammer-on, palm mute).
- Prehrávanie tabu zvukom gitary v tempe štúdia, s metronómom a spomalením na cvičenie.
- Export do textu a PDF na tlač.
- Neskôr: **z nahrávky do tabu** (rozpoznanie tónov z gitarovej stopy). Jednotlivé tóny ide spoľahlivo, akordy sú
  výrazne ťažšie – preto až v neskoršej fáze.

## Fázy (každá je samostatný release, ktorý sa dá vydať)
1. **Základ štúdia** ✅ hotové 2. 12. 2026 – časová os, viac zvukových stôp, nahrávanie cez amp, tempo + metronóm, mute/solo/hlasitosť,
   uloženie projektu, export WAV, vyrovnanie oneskorenia nahrávky (latency).
2. **Bicie** ✅ – krokový sekvencer, hotové vzory podľa žánrov (rock, metal, funk…), 3–5 súprav.
3. **Basa** ✅ – basové ampy a presety; voliteľne „basa z gitary“ (oktáva dole) pre tých, čo basu nemajú.
4. **Hlas** ✅ – mikrofónová stopa, hlasové efekty, autotune (najprv na hotový klip, potom aj naživo).
5. **Keyboard** ✅ – MIDI vstup, piano roll, zvuky (piano, organ, syntáky, pady) s efektmi.
6. **Efekty** ✅ – knižnica jednorazových zvukov + fade a reverse na klipoch.
7. **Taby** ✅ – editor, prehrávanie, export; potom prevod nahrávky na tab.

Fázy 2–7 sú hotové do 5. 12. 2026 (zatiaľ necommitnuté) – čo presne v nich je, píše časť „Fázy 2–7 – čo je hotové“ nižšie.

## Technické poznámky
- Kód štúdia v nových súboroch `src/studio_*.js`, aby `app.js` nerástol.
- Prehrávanie viacerých stôp a mix musí bežať v engine (`live/`), aby nahrávanie zostalo s nízkym oneskorením.
- Zvuky bicích, kláves a efektov: iba vlastné, syntetizované alebo CC0 (kvôli GPL a predaju nikoho tretieho).
- Nahrávanie už existuje (tlačidlo Rec → WAV), štúdio na ňom stavia.

## Fáza 1 – ako je urobená
- Záložka **Štúdio** (prepínač Zosilňovač/Štúdio v hlavičke, iba v appke). UI: `src/studio.js`.
- Mix stôp a metronóm bežia priamo v zvukovom vlákne (`live/studio_mix.mjs`), hneď za ampom, takže nepridávajú oneskorenie.
- Take sa nahráva z výstupu ampu (bez ostatných stôp) a posunie sa späť o oneskorenie zvukovky. Ručný posun je v políčku „Posun nahrávok“.
- Nový take na stope prepíše len tú časť starých klipov, ktorú prekrýva. Súbory sa nemažú, Späť ich vráti.
- Projekt: `Hudba\Vitrium\Studio\<názov>\projekt.json` + `takes\*.wav` (24 bit). Časy sú v sekundách, takže projekt funguje pri hocijakej vzorkovacej frekvencii.
- Pridať zvuk (MP3/WAV…) dekóduje stránka, engine ho uloží ako WAV do projektu. Export zmieša všetko do `<názov> – mix.wav` (keby mix prebil −0,3 dB, celý ho o toľko stíši – nikdy neskreslí).
- Pôvodne chýbalo, už je hotové: viac take-ov jednej časti (výber najlepšieho v karte Klip), fade, slučka (loop),
  presúvanie stôp myšou aj v menu stopy.

## Fázy 2–7 – čo je hotové
- **Štúdio celkovo:** prepínač Zosilňovač / Štúdio / Taby v hlavičke. Pod časovou osou panel s kartami Klip, Stopa,
  Knižnica a Mix (`src/studio_dock.js`); nad stopami značky sekcií, slučka a čísla taktov. Až 16 stôp: Gitara, Basa,
  Hlas, Klávesy, Bicie, Efekty a Zvuk (súbor). Vzhľady Sklo, Tmavý a Gotický metal platia aj tu.
- **Bicie:** krokový sekvencer (kopák, malý bubon, tlesk, hi-hat zatvorený aj otvorený, 3 tomy, crash, ride), knižnica
  rytmov a prechodov podľa žánrov (Rock, Metal, Punk, Funk, Pop, Disco, Blues, Reggae, Hip-hop, Jazz, Iné), 5 súprav
  (rock, metal, funk, jazz, electro). Všetky zvuky sú syntetizované priamo v programe (`live/studio_sounds.mjs`).
- **Basa:** 5 basových zosilňovačov (Flip Top, Bass 300, Bass Punch, Bass DI, Brit Bass), 4 basové boxy (8x10, 4x10,
  1x15, 4x15) a 9 presetov v skupine Basa – 4 všeobecné vrátane „Basa z gitary“ (oktávový delič, `OctaveDivider`
  v `src/dsp_common.js`) a 5 v štýle basákov so zdrojmi v `docs/preset-sources.md`. Pri prepnutí na basový amp sa
  box aj mikrofón (421 pár cm od reproduktora) prepnú samé, pri návrate na gitarový amp späť.
- **Hlas:** stopa pre mikrofón s efektmi stopy (EQ, kompresor, chorus, dozvuk, delay) a autotune (tónina, stupnica,
  rýchlosť). Autotune funguje na hotovom klipe aj naživo – pri nahrávaní sa počuješ cez efekty.
- **Klávesy:** piano roll, hranie myšou, klávesnicou PC aj MIDI klávesami; 11 zvukov (piano, e-piano, organ, rockový
  organ, lead, syntákový bas, pad, sláčiky, zvončeky, gitara, elektrická gitara) s efektmi stopy.
- **Efekty:** knižnica 12 jednorazových zvukov (crash, otočený crash, whoosh hore a dole, riser, downlifter, impact,
  sub drop, vírenie, laser, zvonkohra, gong) zarovnaných na takt; fade in/out, otočenie a opakovanie na klipoch.
- **Taby:** samostatná záložka (`src/studio_tabs.js`, ukladanie `live/studio_tabs.mjs` do `Hudba\Vitrium\Taby`):
  6 strún, ladenia, capo, dĺžky nôt, techniky, akordy, takty; prehrávanie cez zosilňovač alebo akustickú gitaru
  s metronómom a spomalením; export TXT a PDF; „Z nahrávky v štúdiu“ zapíše jednotlivé tóny gitarovej nahrávky ako tab.
- **Re-amp:** každý take cez zosilňovač má aj `take N (DI).wav` (čistý vstup, vzorka po vzorke); stopa „Počúvať cez
  aktuálny zosilňovač“ púšťa DI do vstupu zosilňovača, „Použiť tento zvuk“ urobí nové takey (`tests/test_studio_reamp.mjs`).
- **Sprievodná kapela:** Knižnica → Sprievodná kapela – bicie, basa a klávesy z akordov alebo z tóniny a štýlu (`src/studio_band.js`,
  op `band`, `tests/test_band.mjs`).
- **Export:** WAV 24 bit, FLAC 24 bit (vlastný kóder `live/flac.mjs`), MP3 320 / 192 kb/s (LAME cez lamejs,
  `live/lame_mp3.mjs`); formát v paneli Mix, kódovanie beží vo vlastnom vlákne (`tests/test_export.mjs`).
- **Testy:** `node tests/test_studio.mjs` (engine, mix, zvuky, taby) a `node tests/test_studio_app.mjs` (Electron
  v angličtine: nahrávanie, strih, panel, menu, taby, tri vzhľady a kontrola, že v anglickom rozhraní nezostala slovenčina).
