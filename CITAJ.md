<p align="center"><img src="docs/logo.png" width="180" alt="Vitrium"></p>

# Vitrium – gitarový zosilňovač a efekty (po slovensky)

*English: see [README.md](README.md).*

Vitrium je bezplatný open source gitarový zosilňovač s efektmi v „liquid glass“ vzhľade. Zosilňovače sa počítajú
ako skutočné obvody, reprobox má posúvateľné mikrofóny; nechýbajú ani basové zosilňovače. Aplikácia pre Windows má
aj nahrávacie štúdio (gitara, basa, bicie, klávesy a hlas na jednej časovej osi) a editor gitarových tabov.
Rozhranie je po slovensky aj po anglicky (prepínač **SK | EN** v Nastaveniach; predvolene anglicky).
Nič sa neposiela na internet.

## Ako stiahnuť a nainštalovať (Windows 10 / 11)
1. Stiahni **`Vitrium-Setup.exe`** zo stránky [Releases](../../releases).
2. Spusti ho. Windows môže ukázať „Systém Windows ochránil váš počítač“ (aplikácia zatiaľ nie je digitálne
   podpísaná): klikni na **Ďalšie informácie → Spustiť aj tak**.
3. Prejdi inštaláciou (licencia, priečinok, inštalácia). Inštaluje sa len pre teba, netreba práva správcu, a na
   plochu aj do ponuky Štart pribudne skratka **Vitrium**. Na konci nechaj zaškrtnuté *Spustiť Vitrium*.
4. Vitrium je predvolene po anglicky – slovenčinu zapneš v **Settings → Language → SK**.

Vitrium je celé zadarmo. Kto chce, môže dobrovoľne podporiť jeho vývoj tlačidlom **Podporiť Vitrium**.

1. Gitaru zapoj do zvukovky (USB interface, vstup „Instrument/Hi-Z“) alebo do mikrofónového vstupu v PC (viac šumu).
2. **Nasaď si slúchadlá.** Ak hráš do reproduktorov a vstup je mikrofón, začne to pískať.
3. V aplikácii hore vyber **Ovládač**, **Vstup** (gitara v zdierke počítača = „Microphone (Realtek(R) Audio)“),
   **Výstup** (kde máš slúchadlá) a **Buffer**, potom **Zapnúť**. Výber si aplikácia zapamätá.
   (V prehliadači klikni na Zapnúť a povoľ prístup k mikrofónu – tak prehliadač volá každý zvukový vstup.)
4. Brnkni naplno: pruh Vstup má ísť do žltej a červená bodka sa nemá rozsvietiť. Zosilňovače sú počítané ako
   skutočné obvody, takže silnejší vstup = viac skreslenia.

## Najmenšie oneskorenie: Vitrium Direct
Hore zvoľ Ovládač **Vitrium Direct (bez ASIO)**, potom Vstup (kde je gitara) a Výstup (kde máš slúchadlá) a klikni na
**Zapnúť**. Vitrium si zvukovky na čas hrania vezme len pre seba v 3 ms blokoch – odozva asi 10 ms, nič netreba
inštalovať ani nastavovať. Iné programy (Spotify, Discord) ich medzitým nepočujú.

Potom klikni na **Nastaviť vstup**: 2 s nehraj, potom 5 s brnkaj naplno. Vitrium nastaví gombík Vstup aj noise gate,
a keď zvukovka orezáva (skreslenie aj na čistom zvuku), samo stíši mikrofón vo Windows.

## Ovládač ASIO4ALL (ak ho chceš)
ASIO4ALL je zadarmo (https://asio4all.org).
1. Vo Vitriu zvoľ Ovládač **ASIO**, buffer **128** a klikni na **Zapnúť**.
2. Pri hodinách sa objaví zelená ikona ASIO4ALL – klikni na ňu a v okne dole vpravo na **kľúč** (rozšírené nastavenie).
3. Zapni len zariadenia, ktoré používaš: napr. **Realtek** (rozbaľ a nechaj zapnutý len mikrofónový vstup, kde je
   gitara) a zvukovku so slúchadlami (pri nej len výstup). Ostatné (NVIDIA HDMI…) vypni. Buffer 128 (ak praská, 256).
4. Vo Vitriu klikni na **Vypnúť** a znova **Zapnúť**.
Ak Vitrium hlási, že ASIO4ALL posiela zo vstupu úplné ticho, v kroku 3 nie je zapnutý vstup s gitarou.
Cez WASAPI posiela vstup Realtek zvuk po 10 ms blokoch, takže odozva neklesne pod ~30 ms – menej dá len ASIO.

Kým hráš, počítač nezaspí. Keď zvukovka zmizne (spánok, odpojené USB), Vitrium ju sám znova otvorí, a novo
pripojené zariadenia sa v zozname objavia bez reštartu.
Najstabilnejšie je, keď sú gitara aj slúchadlá v tej istej zvukovke – dve rôzne zvukovky naraz môžu cez ASIO4ALL
občas lupnúť. ASIO4ALL naraz používa len jeden program.

| Ako hráš | Oneskorenie |
|---|---|
| Stránka v prehliadači | 62 ms a viac (hlási Edge) |
| Vitrium.exe + Vitrium Direct (bez ďalšej inštalácie) | asi 10 ms (namerané) |
| Vitrium.exe + WASAPI (bez ďalšej inštalácie) | asi 40 ms (odhad) |
| Vitrium.exe + ASIO4ALL, buffer 128 | asi 11 ms (hlási ovládač) |
| Vitrium.exe + ASIO4ALL, buffer 256 | asi 19 ms (hlási ovládač) |

Tip: **Doubler** posúva pravý kanál o 18–21 ms (tak vzniká dojem dvoch nahratých gitár). Pri hraní so slúchadlami
ho môžeš vnímať ako oneskorenie – ak ti vadí, vypni ho.

## Čo obsahuje
- **Pedále pred zosilňovačom:** noise gate, kompresor, wah (pedál / auto-wah / auto filter), pitch (oktáva dole,
  basa z gitary, oktáva hore, obe oktávy, kvinta, vlastný posun, detune), drive s 8 typmi (Boost, Overdrive, Transparent OD,
  Distortion, Metal, Fuzz, Sustain fuzz, Octave fuzz)
- **16 gitarových a 5 basových zosilňovačov** počítaných zo súčiastok (elektrónky 12AX7/12AT7/12AY7, tónová korekcia,
  koncový stupeň), od čistých po high-gain: Jazz Clean (tranzistorový), US Clean, Tweed, Brit Chime, Brit Crunch,
  Boutique OD, Citrus, Brit 800, Brit Hot Rod, Super Lead, Cali Mark (s 5-pásmovým EQ), Cali Recto, Solid Metal
  (tranzistorový), Modern, Modern 51, German HG; pre basu Flip Top, Bass 300, Bass Punch (s 5-pásmovým EQ), Bass DI
  a Brit Bass.
  Farba pozadia sa mení podľa zvoleného zosilňovača. Koncové elektrónky sa dajú prepnúť
  (EL34 / 6L6 / EL84 / 6V6 / KT88 / 6550).
- **Reprobox s mikrofónmi:** 8 boxov (4 gitarové; 8x10, 4x10, 1x15 a 4x15 pre basu), 8 typov reproduktorov,
  4 typy mikrofónov, **mikrofón ťaháš myšou po reproduktore**, vzdialenosť, náklon, spredu/zozadu, druhý mikrofón B,
  „Room“ mikrofón, zarovnanie fázy, graf frekvenčnej odozvy, Low cut / High cut. Alebo vlastný IR súbor (.wav).
  Keď zvolíš basový zosilňovač, box aj mikrofón sa samé prepnú na basové (pri gitarovom späť).
- **Efekty za zosilňovačom:** 7-pásmový EQ, Doubler, Modulácia s 10 typmi (chorus, flanger, phaser, tremolo, vibrato,
  vibe, rotačný reproduktor, auto-pan, ring mod, killswitch – rytmické sekanie), Delay s 5 typmi (digitálny, ping-pong, analógový, páskový,
  reverzný) a TAP, Reverb s 5 typmi (izba, sála, plate, pružinový, shimmer)
- **Looper** do 60 s: nahrávanie, prehrávanie, dohrávanie ďalších vrstiev, stop, vymazanie.
- **147 predvolieb** v skupinách: thrash, heavy a power metal, black/death/doom, DSBM, moderný a nu metal, rock a
  blues, grunge a indie, čisté a ambient, basa, sóla – plus *Prázdny* (všetko vypnuté). Nemáš basu? *Basa z gitary*
  zahrá tvoju gitaru o oktávu nižšie cez basový zosilňovač. Štýly kapiel sú priblíženia podľa verejne dostupných
  informácií (rozhovory, rozbory aparatúr), popis pri každej hovorí, čo je overené a čo odhad. Zdroje ku každej
  predvoľbe s kapelou sú v [docs/preset-sources.md](docs/preset-sources.md).
- **Vlastné predvoľby:** ukladaj koľko chceš s vlastným názvom, premenuj, zmaž, exportuj a importuj.
- **Štúdio** (v aplikácii pre Windows): nahráš pesničku stopu po stope – nahrávky idú cez zosilňovač a oneskorenie
  zvukovky sa z nich odráta samo. Až 16 stôp (gitara, basa, hlas, klávesy, bicie, zvukové efekty, zvukové súbory) s
  hlasitosťou, panorámou, mute, solo a efektmi; metronóm a odpočítavanie, slučka, značky sekcií, viac nahrávok jednej
  časti na výber, fade, strih, kopírovanie, opakovanie, otočenie a Späť. Bicie z krokového sekvencera alebo z knižnice
  rytmov a prechodov (rock, metal, punk, funk, pop, disco, blues, reggae, hip-hop, jazz) s 5 súpravami; klávesy v
  piano rolle, z klávesnice PC alebo MIDI klávesov s 11 zvukmi; hlas s EQ, kompresorom, chorusom, dozvukom, delayom a
  autotune (počuješ ho aj naživo pri nahrávaní); 12 jednorazových efektov (riser, crash, whoosh…); mix; export
  pesničky do WAV. Projekty sú priečinky v Hudba\Vitrium\Studio a všetky zvuky bicích, kláves a efektov si Vitrium
  vyrába samo.
- **Taby** (v aplikácii pre Windows): editor gitarových tabov, ktorý píšeš z klávesnice – pražce, dĺžky nôt, techniky
  (bend, slide, hammer-on, palm mute…), akordy, ladenia, capo – prehrávanie cez zosilňovač alebo akustickú gitaru s
  metronómom a spomalením, uloženie do TXT alebo PDF. Vitrium vie tab zapísať aj z nahrávky v štúdiu (jednotlivé
  tóny).
- **Vzhľad:** Sklo, Tmavý a Gotický metal (Nastavenia → Aplikácia).
- **Nahrávanie** toho, čo hráš, do WAV (Hudba\Vitrium).
- **Odšumenie vstupu:** stlmí šum a syčanie zvukovky po troch pásmach ešte pred skreslením, medzi tónmi aj počas
  hrania (Nastavenia → Gitara, 0 = vypnuté).
- **Automatický vstup:** nastavenie vstupu si Vitrium pamätá pre každú zvukovku, noise gate v každej predvoľbe zdvihne
  nad tvoj šum, samo sleduje zmeny šumu aj orezávanie a úroveň mikrofónu vo Windows vráti späť, keď ju zmení iný
  program (Discord, Teams…). Bez nastavenia vstupu ho nastaví podľa tvojho hrania.
- **Zladenie tónu podľa nahrávky:** načítaj skladbu, zahraj ten istý úsek 10 sekúnd a Vitrium nastaví 7-pásmový EQ
  tak, aby tvoj zvuk sedel na nahrávku (tlačidlo v paneli EQ alebo Nastavenia → Gitara). Súbor sa nikam neposiela.
- Ladička, vlastné predvoľby (export/import), ochranný limiter.

## Ovládanie gombíkov
Ťahaj myšou hore/dole (so Shiftom jemnejšie), koliesko myši, **dvojklik = pôvodná hodnota**.
Gombík pod pedálom ho zapne/vypne. V aplikácii F11 = celá obrazovka.

## Obmedzenia (úprimne)
- Zosilňovače a reprobox sú **počítané modely** (fyzika obvodov a reproduktora), nie nahrávky skutočných
  aparátov. Hodnoty súčiastok sú typické/odhadnuté, nie z konkrétnych schém.
- Názvy značiek a kapiel len popisujú štýl; Vitrium s nimi nemá nič spoločné a nekopíruje ich produkty.

## Pre vývojára
- Zdrojáky sú v `src/` (texty po slovensky, preklady v `src/i18n.js`), `python build.py` z nich poskladá `Vitrium.html`.
- Zvukový engine pre Windows: `live/engine.mjs` (server + zvuk cez audify/RtAudio), `live/dsp_host.mjs` (spustí kód
  zvuku vytiahnutý priamo z `Vitrium.html` + konvolúcia reproboxu bez oneskorenia). `Vitrium Live.cmd` ho spustí
  s ovládaním v prehliadači; `node live/engine.mjs --fake-audio` = testovací režim bez zvukovky.
- Aplikácia (Electron): `app/main.mjs`. Zostavenie: `python build.py`, potom v priečinku `app`: `npm install` a
  `npm run dist` → `app/dist/Vitrium.exe` (jeden súbor). Ikona: `python make_icon.py`.
- Testy: `node tests/test_amp.mjs`, `node tests/test_cab.mjs`, `node tests/test_live.mjs`,
  `node tests/test_dsp.mjs <priečinok>`, `node tests/test_live_page.mjs <priečinok>`, `node tests/test_app.mjs <priečinok>`.
- Licencia: [GNU GPL v3](LICENSE) alebo novšia. Vitrium môže ktokoľvek používať, upravovať a šíriť (aj za peniaze),
  ale každá kópia a každá upravená verzia musí ostať pod GPL aj so zdrojovým kódom – nikto z neho nespraví
  uzavretý program. Meno **Vitrium** a logo V do licencie nepatria: upravené verzie musia mať iné meno a logo.
