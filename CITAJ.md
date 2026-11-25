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

## GitAmp Live – malé oneskorenie na PC (Windows)
Prehliadač má na Windows oneskorenie 60 ms a viac (Edge s USB zvukovkou hlási 62 ms) a kódom stránky
sa to zmenšiť nedá. **GitAmp Live** je malý program, ktorý pustí ten istý zvuk GitAmpu priamo cez ovládač
zvukovky. Stránka GitAmp je potom len ovládací panel (všetky gombíky, predvoľby, reprobox a ladička fungujú rovnako).

1. Potrebuješ **Node.js** (https://nodejs.org, verzia LTS).
2. Dvojklik na **`GitAmp Live.cmd`**. Pri prvom spustení si stiahne knižnicu `audify` (treba internet).
3. Otvorí sa prehliadač so stránkou GitAmp (http://127.0.0.1:8737/?live, hore svieti **LIVE**).
   Vyber **Ovládač**, zvukovku a **Buffer**, potom klikni na **ZAPNÚŤ**.
4. Čierne okno „GitAmp Live“ nechaj otvorené, kým hráš. Zavretím ho ukončíš.

**Najmenšie oneskorenie: ovládač ASIO4ALL** (zadarmo, https://asio4all.org). Nainštaluj ho, spusti GitAmp Live
znova a hore zvoľ Ovládač **ASIO** a buffer **128** (ak zvuk praská, daj 256). V paneli ASIO4ALL (ikona pri hodinách,
keď zvuk beží) nechaj zapnutú len svoju zvukovku.

| Ako hráš | Oneskorenie |
|---|---|
| Stránka v prehliadači | 62 ms a viac (hlási Edge) |
| GitAmp Live + WASAPI (bez inštalácie) | asi 40 ms (odhad) |
| GitAmp Live + ASIO4ALL, buffer 128 | asi 10–15 ms (odhad, závisí od zvukovky) |

Tip: **Doubler** posúva pravý kanál o 18–21 ms (tak vzniká dojem dvoch nahratých gitár). Pri hraní so slúchadlami
ho môžeš vnímať ako oneskorenie – ak ti vadí, vypni ho.

GitAmp Live počúva len na tomto počítači (127.0.0.1) a nič neposiela na internet.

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
