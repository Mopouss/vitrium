# GitAmp – gitarový multiefekt v prehliadači

Jeden súbor: **`GitAmp.html`**. Nič sa neinštaluje a nič sa neposiela na internet.

## Ako spustiť
1. Gitaru zapoj do zvukovky (USB interface, vstup „Instrument/Hi-Z“). Ide to aj cez mikrofónny vstup v PC, ale bude viac šumu.
2. **Nasaď si slúchadlá.** Ak hráš do reproduktorov a vstup je mikrofón, začne to pískať.
3. Otvor `GitAmp.html` v **Chrome** alebo **Edge** (pravý klik → Otvoriť v programe).
4. Klikni na **ZAPNÚŤ** a povoľ prístup k mikrofónu (takto prehliadač volá každý zvukový vstup).
5. Hore vyber **Vstup** (tvoju zvukovku) a **Kanál** (gitara v 1. vstupe = „1 (ľavý)“).
6. Brnkni naplno: pruh VSTUP má ísť do žltej a červená bodka sa nemá rozsvietiť.

## Čo obsahuje
- Noise gate, kompresor, drive (Boost / Overdrive / Distortion / Fuzz)
- Zosilňovač so 4 modelmi: Clean, Crunch, Lead, Modern (Gain, Bass, Middle, Treble, Presence, Master, Level)
- Reprobox: 4x12, 2x12, 1x12 alebo vlastný IR súbor (.wav)
- 7-pásmový EQ, modulácia (Chorus / Flanger / Phaser / Tremolo), delay (stereo / ping-pong, TAP), reverb
- Ladička, predvoľby (uloženie, export/import do súboru), ochranný limiter na výstupe

## Ovládanie gombíkov
Ťahaj myšou hore/dole (so Shiftom jemnejšie), koliesko myši, **dvojklik = pôvodná hodnota**.
Gombík pod pedálom ho zapne/vypne.

## Obmedzenia (úprimne)
- **Oneskorenie:** prehliadač na Windows má väčšie oneskorenie ako programy s ovládačom ASIO
  (zvyčajne desiatky milisekúnd). Číslo hore pri meradlách je len odhad prehliadača.
- Zvuk zosilňovača je počítaný (filtre a skreslenie), nie nahratý z reálneho zosilňovača,
  takže znie inak ako drahé programy. Vlastný IR reproboxu zvuk dosť zlepší.

## Testy (pre vývoj)
`node tests/test_dsp.mjs <priečinok_na_screenshot>` – prehrá umelú gitaru cez všetky efekty
v Chromiu, skontroluje, že nevznikajú chyby (NaN), hlasitosti, gate, ladičku a spustí appku
s falošným vstupom.
