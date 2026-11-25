# GitAmp – gitarový multiefekt v prehliadači (verzia 2)

Jeden súbor: **`GitAmp.html`**. Nič sa neinštaluje a nič sa neposiela na internet.

## Ako spustiť
1. Gitaru zapoj do zvukovky (USB interface, vstup „Instrument/Hi-Z“). Ide to aj cez mikrofónny vstup v PC, ale bude viac šumu.
2. **Nasaď si slúchadlá.** Ak hráš do reproduktorov a vstup je mikrofón, začne to pískať.
3. Otvor `GitAmp.html` v **Chrome** alebo **Edge** (pravý klik → Otvoriť v programe).
4. Klikni na **ZAPNÚŤ** a povoľ prístup k mikrofónu (takto prehliadač volá každý zvukový vstup).
5. Hore vyber **Vstup** (tvoju zvukovku) a **Kanál** (gitara v 1. vstupe = „1 (ľavý)“).
6. Brnkni naplno: pruh VSTUP má ísť do žltej a červená bodka sa nemá rozsvietiť.
   Zosilňovače sú počítané ako skutočné obvody, takže silnejší vstup = viac skreslenia (ako pri skutočnom aparáte).

## GitAmp.exe – aplikácia pre PC (Windows) s malým oneskorením
Prehliadač má na Windows oneskorenie 60 ms a viac (Edge s USB zvukovkou hlási 62 ms) a kódom stránky sa to
zmenšiť nedá. **GitAmp.exe** je samostatná aplikácia s vlastným oknom: zvuk ide priamo cez ovládač zvukovky
(ASIO alebo WASAPI). Gombíky, predvoľby, reprobox a ladička sú rovnaké ako na stránke. Nič sa neinštaluje.

1. Dvojklik na **`GitAmp.exe`**. Prvé otvorenie trvá asi 8 sekúnd (aplikácia sa rozbaľuje).
   Windows môže ukázať „Systém Windows ochránil váš počítač“ (aplikácia nie je digitálne podpísaná):
   klikni na **Ďalšie informácie → Spustiť aj tak**.
2. Hore vyber **Ovládač**, **Vstup** (gitara v zdierke počítača = „Microphone (Realtek(R) Audio)“),
   **Výstup** (kde máš slúchadlá) a **Buffer**, potom **ZAPNÚŤ**. Výber si aplikácia zapamätá.
3. Zavretím okna sa GitAmp celý vypne.

**Najmenšie oneskorenie: ovládač ASIO4ALL** (zadarmo, https://asio4all.org).
1. V GitAmpe zvoľ Ovládač **ASIO**, buffer **128** a klikni na **ZAPNÚŤ**.
2. Pri hodinách sa objaví zelená ikona ASIO4ALL – klikni na ňu a v okne dole vpravo na **kľúč** (rozšírené nastavenie).
3. Zapni len zariadenia, ktoré používaš: **Realtek** (rozbaľ a nechaj zapnutý len mikrofónový vstup, kde je gitara)
   a zvukovku so slúchadlami (pri nej len výstup). Ostatné (NVIDIA HDMI…) vypni. Buffer 128 (ak praská, 256).
4. V GitAmpe klikni na **VYPNÚŤ** a znova **ZAPNÚŤ**.
Najstabilnejšie je, keď sú gitara aj slúchadlá v tej istej zvukovke (napr. slúchadlá v zdierke počítača) – dve
rôzne zvukovky naraz môžu cez ASIO4ALL občas lupnúť. ASIO4ALL naraz používa len jeden program.

| Ako hráš | Oneskorenie |
|---|---|
| Stránka v prehliadači | 62 ms a viac (hlási Edge) |
| GitAmp.exe + WASAPI (bez ďalšej inštalácie) | asi 40 ms (odhad) |
| GitAmp.exe + ASIO4ALL, buffer 128 | asi 11 ms (hlási ovládač) |
| GitAmp.exe + ASIO4ALL, buffer 256 | asi 19 ms (hlási ovládač) |

Tip: **Doubler** posúva pravý kanál o 18–21 ms (tak vzniká dojem dvoch nahratých gitár). Pri hraní so slúchadlami
ho môžeš vnímať ako oneskorenie – ak ti vadí, vypni ho.

GitAmp.exe komunikuje len sám so sebou na tomto počítači (127.0.0.1) a nič neposiela na internet.
Bez aplikácie to ide aj cez **`GitAmp Live.cmd`** (potrebuje Node.js): spustí ten istý zvukový engine
a ovládanie otvorí v prehliadači.

## Čo obsahuje
- **Pedále:** noise gate, kompresor, drive (Boost / Overdrive / Distortion / Fuzz)
- **6 zosilňovačov** počítaných zo súčiastok (elektrónky 12AX7, tónová korekcia, koncový stupeň):
  US Clean, Brit Crunch, Brit 800, Cali Mark (s 5-pásmovým EQ), Cali Recto, Modern.
  Koncové elektrónky sa dajú prepnúť (EL34 / 6L6 / KT88). Gombíky: Gain, Bass, Middle, Treble, Presence, Depth, Master, Level.
- **Reprobox s mikrofónmi:** 4 boxy (4x12, 2x12 uzavretý/otvorený, 1x12), 4 typy reproduktorov,
  4 typy mikrofónov, **mikrofón ťaháš myšou po reproduktore** (stred, okraj, hore, dole, vľavo, vpravo,
  mimo reproduktora), vzdialenosť, náklon, **spredu/zozadu**, druhý mikrofón B, „Room“ mikrofón
  v miestnosti, zarovnanie fázy, graf frekvenčnej odozvy, Low cut / High cut. Alebo vlastný IR súbor (.wav).
- **Efekty:** 7-pásmový EQ, Doubler (zdvojenie gitary do stereo), Chorus/Flanger/Phaser/Tremolo, Delay (TAP), Reverb
- **Predvoľby štýlov kapiel** (Metallica, Megadeth, Death, Deftones + ďalšie) – sú to priblíženia podľa
  verejne dostupných informácií o ich aparatúre, nie presné kópie. Popis pri každej hovorí, čo je overené a čo odhad.
- Ladička, vlastné predvoľby (export/import), ochranný limiter.

## Ovládanie gombíkov
Ťahaj myšou hore/dole (so Shiftom jemnejšie), koliesko myši, **dvojklik = pôvodná hodnota**.
Gombík pod pedálom ho zapne/vypne.

## Obmedzenia (úprimne)
- **Oneskorenie:** prehliadač na Windows má väčšie oneskorenie ako programy s ovládačom ASIO.
- Zosilňovače a reprobox sú **počítané modely** (fyzika obvodov a reproduktora), nie nahrávky skutočných
  aparátov. Hodnoty súčiastok sú typické/odhadnuté, nie z konkrétnych schém.
- Veľkosť súboru nemá vplyv na kvalitu: platené programy sú veľké hlavne kvôli nahrávkam (IR, „capture“).
  Tu sa reprobox počíta. Ak chceš nahrávky skutočných boxov, načítaj si IR súbor (režim „Vlastný IR“).

## Pre vývojára
- Zdrojáky sú v `src/`, `python3 build.py` z nich poskladá `GitAmp.html`.
- Testy: `node tests/test_cab.mjs` (fyzika reproboxu), `node tests/test_dsp.mjs <priečinok>` (celý reťazec v Chromiu).
- GitAmp Live: `live/engine.mjs` (server + zvuk cez audify/RtAudio), `live/dsp_host.mjs` (spustí kód zvuku
  vytiahnutý priamo z `GitAmp.html` + konvolúcia reproboxu bez oneskorenia). `node live/engine.mjs --fake-audio`
  = testovací režim bez zvukovky. Testy: `node tests/test_live.mjs` (konvolúcia, rovnaký zvuk pri každom bufferi,
  rýchlosť), `node tests/test_live_page.mjs <priečinok>` (stránka + program v Chromiu).
- GitAmp.exe (Electron): `app/main.mjs` spustí engine a okno. Zostavenie: `python build.py`, potom v priečinku
  `app`: `npm install` a `npm run dist` → `app/dist/GitAmp.exe` (jeden súbor). Ikona: `python make_icon.py`.
  Test aplikácie: `node tests/test_app.mjs <priečinok>` (zo zdrojákov) alebo `--exe app/dist/win-unpacked/GitAmp.exe`.
