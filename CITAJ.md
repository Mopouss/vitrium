<p align="center"><img src="docs/logo.png" width="180" alt="Vitrium"></p>

# Vitrium – gitarový zosilňovač a efekty (po slovensky)

*English: see [README.md](README.md).*

Vitrium je bezplatný open source gitarový zosilňovač s efektmi v „liquid glass“ vzhľade. Zosilňovače sa počítajú
ako skutočné obvody, reprobox má posúvateľné mikrofóny; nechýbajú ani basové zosilňovače. Aplikácia pre Windows má
aj nahrávacie štúdio (gitara, basa, bicie, klávesy a hlas na jednej časovej osi) a editor gitarových tabov.
Rozhranie je po anglicky, slovensky, česky, nemecky, španielsky, poľsky a portugalsky (prepínač v Nastaveniach;
predvolene anglicky). Češtinu, nemčinu, španielčinu, poľštinu a portugalčinu zatiaľ neskontroloval rodený hovoriaci –
opravy sú vítané. Názvy a popisy predvolieb ostávajú po anglicky.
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
  basa z gitary, oktáva hore, obe oktávy, kvinta, vlastný posun, detune, harmónia v tónine – druhý hlas ide po stupnici:
  v C dur je tercia nad C tón E, nad D tón F; vždy jeden tón, akordy ho pomýlia), drive s 8 typmi (Boost, Overdrive, Transparent OD,
  Distortion, Metal, Fuzz, Sustain fuzz, Octave fuzz). K tomu **swell** na gate pedáli (každý tón nabehne ako husle),
  **whammy** (pozícia pedálu posunie tón až o dve oktávy), **gitarový synth** (synth a synth basa, bez chybných tónov a bez
  oneskorenia) a **akustický simulátor** na drive pedáli (elektrická gitara znie ako akustická)
- **16 gitarových a 5 basových zosilňovačov** počítaných zo súčiastok (elektrónky 12AX7/12AT7/12AY7, tónová korekcia,
  koncový stupeň), od čistých po high-gain: Jazz Clean (tranzistorový), US Clean, Tweed, Brit Chime, Brit Crunch,
  Boutique OD, Citrus, Brit 800, Brit Hot Rod, Super Lead, Cali Mark (s 5-pásmovým EQ), Cali Recto, Solid Metal
  (tranzistorový), Modern, Modern 51, German HG; pre basu Flip Top, Bass 300, Bass Punch (s 5-pásmovým EQ), Bass DI
  a Brit Bass.
  Farba pozadia sa mení podľa zvoleného zosilňovača. Koncové elektrónky sa dajú prepnúť
  (EL34 / 6L6 / EL84 / 6V6 / KT88 / 6550).
- **NAM capture:** načítaš vlastný súbor Neural Amp Modeler (.nam, napr. z TONE3000) ako zosilňovač – pedále, box
  a efekty Vitria zostávajú okolo neho. Nový formát A2 (NAM 0.7, na TONE3000 predvolený od júna 2026; Vitrium hrá jeho
  plnú veľkosť A2-Full), WaveNet A1 (standard, lite, feather, nano, aj „gated“), LSTM a lineárne modely hrajú vo vlastnom
  engine Vitria (WebAssembly SIMD: A2-Full zaberie asi 3,5 % jedného jadra, A1 standard asi 5 %), bez internetu.
  Tlačidlo „Čo je NAM a kde ho zohnať?“ vysvetlí, kde capture nájdeš. Načítané modely zostávajú v knižnici (najviac 30):
  vyberieš ich zo zoznamu, nepotrebné odstrániš a tvoja uložená predvoľba (aj stopa v štúdiu) si pamätá, s ktorým hrala.
  Gain riadi, koľko signálu ide do modelu, Bass / Middle / Treble / Presence sú ekvalizér za ním. Vitrium každý
  model pri načítaní raz premeria, takže čistý capture hrá rovnako nahlas ako skreslený aj ako ostatné zosilňovače.
  Vitrium si pamätá posledný načítaný model.
- **Reprobox s mikrofónmi:** 8 boxov (4 gitarové; 8x10, 4x10, 1x15 a 4x15 pre basu), 8 typov reproduktorov,
  4 typy mikrofónov, **mikrofón ťaháš myšou po reproduktore**, vzdialenosť, náklon, spredu/zozadu, druhý mikrofón B,
  „Room“ mikrofón, zarovnanie fázy, graf frekvenčnej odozvy, Low cut / High cut. Alebo vlastný IR súbor (.wav).
  Keď zvolíš basový zosilňovač, box aj mikrofón sa samé prepnú na basové (pri gitarovom späť).
- **Efekty za zosilňovačom:** 7-pásmový EQ, Doubler, Modulácia s 10 typmi (chorus, flanger, phaser, tremolo, vibrato,
  vibe, rotačný reproduktor, auto-pan, ring mod, killswitch – rytmické sekanie), Delay s 5 typmi (digitálny, ping-pong, analógový, páskový,
  reverzný) a TAP, Reverb s 5 typmi (izba, sála, plate, pružinový, shimmer), **Freeze** (podrží akord, ktorý si práve
  zahral, ako podklad, do ktorého hráš) a **štúdiový kompresor** v štýle FET v racku za reverbom
- **Looper** do 60 s: nahrávanie, prehrávanie, dohrávanie ďalších vrstiev, stop, vymazanie.
- **149 predvolieb** v skupinách: thrash, heavy a power metal, black/death/doom, DSBM, moderný a nu metal, rock a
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
  pesničky do WAV alebo FLAC (24 bit; FLAC je bezstratový a asi o tretinu menší) alebo MP3 (320 alebo 192 kb/s,
  kóduje LAME). Projekty sú priečinky v Hudba\Vitrium\Studio a všetky zvuky bicích, kláves a efektov si Vitrium
  vyrába samo.
- **Zmeniť zvuk po nahratí (re-amp):** pri každej nahrávke cez zosilňovač sa uloží aj čistý signál gitary (DI),
  vzorka po vzorke. Stopu prepneš na „Počúvať cez aktuálny zosilňovač“ a nahrávky hrajú cez zosilňovač tak, ako je
  nastavený teraz – počas prehrávania meníš predvoľbu, gombíky, box aj NAM. „Použiť tento zvuk“ z toho urobí nové takey
  (pôvodné ostanú na výber, funguje späť); jeden klip sa dá prerobiť aj z panela Klip. Export stopu, ktorá ešte hrá cez
  zosilňovač, prerobí sám.
- **Sprievodná kapela:** Knižnica → Sprievodná kapela napíše bicie, basu a klávesy podľa tvojich akordov („Am F C G“
  alebo s taktami „| Am | F C | G7 | % |“; aj akordy s basom za lomkou, sus, septimy, nóny, zmenšené a power akordy)
  alebo navrhne typický sled akordov pre tóninu a štýl (rock, metal, punk, pop, funk, disco, blues, reggae, hip-hop, jazz,
  balada). Bicie majú prechody, činel na začiatku časti aj záver; basa začne každý akord jeho basovým tónom; klávesy
  prechádzajú z akordu do akordu plynulo. Kapela pribudne ako bežné stopy (jeden krok Späť), všetko syntetizované.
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
- **Scény:** až štyri verzie jednej predvoľby (A–D, ako „snapshoty“ hardvérových procesorov) – napríklad rytmika, sólo
  a čistý zvuk. Každá si pamätá zapnuté pedále, všetky gombíky a či hrá zosilňovač B; modely zosilňovačov, NAM capture a
  reprobox ostávajú. Prepnutie
  je bez výpadku a delay s reverbom pritom dozneje (spillover – aj pri vypnutí pedálu či zmene predvoľby; dá sa vypnúť
  v Nastavenia → Zvuk). Dvojklik na scénu ju premenuje; uložená predvoľba si scény pamätá.
- **Setlisty a režim na pódium:** pesničky v poradí, v akom ich hráš, každá s predvoľbou, scénou, tempom delayu
  (štvrťová, bodkovaná osminová, osminová alebo trioly) a poznámkami. Pohľad **Na pódium** ukáže pesničku veľkým písmom aj čo
  ide ďalej; prepínaš šípkami, PageUp / PageDown alebo medzerníkom (to posielajú Bluetooth otáčače strán aj nožné spínače),
  alebo MIDI spínačom (Ďalšia / Predošlá pesnička). Predvoľby sa pamätajú podľa názvu; setlist sa dá exportovať do súboru aj
  s vlastnými predvoľbami, ktoré používa.
- **Prehliadač predvolieb, obľúbené, späť:** lupa (alebo Ctrl+F) otvorí prehliadač, ktorý hľadá v názvoch, popisoch
  a skupinách (s diakritikou aj bez), s filtrami ★ obľúbené, naposledy použité, moje a podľa skupín; šípkami si predvoľby
  vypočuješ jednu po druhej. Každá zmena zvuku je krok: Ctrl+Z / Ctrl+Y alebo ↶ ↷ (aj späť cez zmenu predvoľby). **A/B**
  porovná tvoje úpravy s uloženou predvoľbou – tam a späť, úpravy sa nestratia.
- **MIDI ovládanie:** MIDI pedalboard, footswitch alebo ovládač (cez USB) ovláda Vitrium. Klikni pravým tlačidlom na
  gombík, vypínač pedálu, šípky predvolieb alebo tlačidlo loopera a stlač tlačidlo alebo pohni pedálom na ovládači.
  Ide zapínanie pedálov, každý gombík (CC prejde celý jeho rozsah), expression pedál ako volume pedál alebo ako wah,
  ktorý sa sám zapne (a pri päte vypne), ďalšia/predošlá predvoľba, Program Change (tvoje predvoľby alebo celý zoznam),
  looper, ladička, stlmenie, tap tempo a nahrávanie. Tlačidlo od prepínača Vitrium rozozná samo a jedno tlačidlo môže
  ovládať viac vecí naraz. Zoznam priradení je v Nastavenia → MIDI ovládanie.
- **Vlastné poradie pedálov:** chyť pedál za názov a presuň ho (alebo Alt + ← / →) – fuzz pred wah, drive pred
  kompresor, reverb pred delay, modulácia za echo. Noise gate ostáva prvý a poradie sa uloží s predvoľbou.
- **Dva zosilňovače:** „Dva zosilňovače“ pod gombíkmi pridá zosilňovač B popri A, ako dve hlavy za ABY boxom. Oba
  dostanú tie isté pedále a idú cez ten istý reprobox; A | B vyberá, ktorý upravuješ, Mix A–B ich mieša (aj expression
  pedálom cez MIDI). Fázu B Vitrium zladí s A sám, aby sa zvuky navzájom nevyrušili; Ø ju otočí. B môže hrať v jednej
  scéne a v inej nie.
- **Prehrávač na cvičenie:** tlačidlo s notou v hlavičke otvorí lištu pri spodnom okraji okna. Otvor alebo pretiahni
  skladbu (MP3, WAV, FLAC, OGG, M4A…) a hraj s ňou: rýchlosť 40–125 % bez zmeny ladenia, tónina ±12 poltónov bez zmeny
  rýchlosti, slučka A–B ťahaním po vlne (klik = skok, dvojklik = celá skladba). Skladba hrá do toho istého výstupu ako
  gitara, ale do nahrávky gitary sa nedostane. Hrať / pauza ide dať aj na MIDI pedál.
  Tlačidlo **Akordy** ukáže akord, ktorý práve znie, aj nasledujúci, mená akordov aj po vlne, a odhadne tóninu a o koľko
  centov je nahrávka mimo ladenia; mená sa posúvajú s gombíkom Tónina. Je to len odhad, ráta sa v tvojom počítači: pri
  čistej gitare alebo klavíri s basou väčšinou sedí, v hustom mixe so skreslenými gitarami základný tón zvyčajne sedí,
  ale dur a mol sa často pomýlia. Pozná iba durové a molové akordy.
  **Stupnice** ukážu hmatník so stupnicou v tónine skladby (alebo vo vybranej) a rozsvietia tón, ktorý hráš;
  **tréner rýchlosti** hrá slučku každých pár opakovaní o kúsok rýchlejšie, až kým nedosiahne tvoj cieľ.
  **Nástroje (aplikácia)** rozdelia skladbu na bicie, basu, gitaru, spev, klavír a ostatné, takže gitaru (alebo
  čokoľvek) stlmíš a zahráš ju sám – zmena je počuť hneď a začiatok je hotový dávno pred koncom. Beží na tom Demucs
  (htdemucs_6s od Meta) v tvojom počítači na vlastnom engine Vitria, samotný model však vo Vitriu nie je: jeho váhy
  majú licenciu len na výskum, preto si 55 MB súbor raz stiahneš a načítaš (obe tlačidlá sú v okienku). Na 6-jadrovom
  počítači trvá 4-minútová skladba asi dve minúty. Rozdelená skladba sa zapamätá (bezstratovo, posledných 40 skladieb
  alebo 2 GB v `%LOCALAPPDATA%\Vitrium\stems`), takže keď ju otvoríš znova, je späť za pár sekúnd; **Uložiť stopy**
  zapíše každý nástroj – aj mix, ako ho práve počuješ, napríklad bez gitary – ako FLAC alebo WAV do
  `Hudba\Vitrium\Nástroje\<skladba>`.
- **Jam:** tlačidlo Jam v hlavičke vytvorí slučku na mieste – bicie, basa a klávesy v 7 štýloch (rock, blues, metal,
  funk, pop, pokojné, drone na jednom akorde), v tónine a tempe, ktoré si vyberieš – a ty do nej hráš. „Iný nápad“
  vytvorí novú, „Do Štúdia“ pošle jej akordy sprievodnej kapele. Všetko syntetizuje Vitrium samo.
- **Pomocník:** tlačidlo Pomocník (alebo F1) otvorí panel, kam napíšeš vlastnými slovami, čo chceš („hrať sólo
  s pesničkou“, „naladiť gitaru“, „zvuk ako Nirvana“), a ukáže ti, kde to vo Vitriu je; „teplejšie“, „menej basov“
  alebo „znie to plechovo“ rovno upraví zvuk, s tlačidlom Vrátiť späť. Funguje bez internetu, bez AI modelu.
- **Nahraj svoj zosilňovač (aplikácia):** pri zosilňovači NAM tlačidlo „Nahrať môj zosilňovač…“ nahrá tvoj skutočný
  zosilňovač, pedál alebo predzosilňovač cez zvukovku a naučí sa z neho model NAM priamo v tvojom počítači – bez
  internetu a bez účtu. Vitrium pustí do zosilňovača vlastný 2,5-minútový testovací signál (synchronizačné chirpy,
  sweepy, šum, brnkanie strún), nahrá odpoveď na tú istú vzorku, z dvoch chirpov nájde oneskorenie a prípadný rozbeh
  hodín a natrénuje WaveNet vo veľkostiach NAM (standard, lite, feather) na všetkých jadrách (vlastný WebAssembly SIMD;
  standard asi 13 min na 6 jadrách). Výsledok je bežný súbor .nam: pribudne do knižnice NAM, hneď hrá a dá sa uložiť
  aj pre iné programy s NAM. Test úrovne pomôže nastaviť výstup a vstup; výstup na reproduktor nikdy nepripájaj do
  zvukovky (load box, DI výstup alebo mikrofón). Najstabilnejšie časovanie nahrávky dá ASIO.
- **VST3 plugin (aplikácia, Windows):** Vitrium ako efekt na stope v DAW (Reaper, Cubase, Studio One, Bitwig,
  Ableton…). Nastavenia → „VST3 plugin“ ho nainštalujú pre tvojho používateľa (bez práv správcu). Plugin je tenký most:
  priamo v zvukovom volaní DAW pošle každý blok do bežiaceho Vitria, ktoré ho prehrá cez ten istý reťazec ako jeho okno,
  a vráti ho – znie presne ako Vitrium a nastavuješ ho v okne Vitria (predvoľby, gombíky, box, NAM). Žiadne pridané
  oneskorenie, funguje aj offline export, každá inštancia má vlastný reťazec na vzorkovačke DAW. Keď Vitrium nebeží,
  gitara prejde bez zmeny; parameter „Vitrium“ ukazuje, či je plugin pripojený.
- Ladička s tromi pohľadmi: ručička, strobo (pásy stoja = naladené, spodný beží dvakrát rýchlejšie pre posledný cent) a
  všetky struny naraz – brnkni prázdne struny a každá ukáže, o koľko je mimo. Ladenia: štandardné, Drop D, o pol / celý
  tón nižšie, Drop C, DADGAD, Open G, basa 4 a 5 strún; referenčné A4 415–466 Hz. Všetky struny naraz je odhad:
  alikvóty hrubších strún padnú presne na strunu B (H) a vysoké E (v Drop D aj na D), takú hodnotu označí ≈ – tie struny
  dolaď po jednej.
- Vlastné predvoľby (export/import), ochranný limiter.

## Ovládanie gombíkov
Ťahaj myšou hore/dole (so Shiftom jemnejšie), koliesko myši, **dvojklik = pôvodná hodnota**.
Gombík pod pedálom ho zapne/vypne. **Pravý klik = priradiť MIDI ovládač.** V aplikácii F11 = celá obrazovka.

## Obmedzenia (úprimne)
- Zosilňovače a reprobox sú **počítané modely** (fyzika obvodov a reproduktora), nie nahrávky skutočných
  aparátov. Hodnoty súčiastok sú typické/odhadnuté, nie z konkrétnych schém. Nahrávkou („capture“) je len NAM súbor,
  ktorý si načítaš sám.
- NAM: nový formát A2 ide (hrá jeho plnú veľkosť A2-Full). Zatiaľ nejdú voľby nad rámec štandardného A2 (FiLM, bottleneck,
  head1x1, skupinové či „slimmable“ vrstvy) a starý ConvNet (Vitrium to povie, nezahrá ich zle). Model nahraný pri inej
  vzorkovacej frekvencii, než na akej beží zvukovka (napr. 48 kHz model a zvukovka na 44,1 kHz), Vitrium prevzorkuje:
  znie rovnako, pribudne asi 0,8 ms oneskorenia a trochu práce pre procesor.
- Názvy značiek a kapiel len popisujú štýl; Vitrium s nimi nemá nič spoločné a nekopíruje ich produkty.

## Pre vývojára
- Zdrojáky sú v `src/` (texty po slovensky, anglické preklady v `src/i18n.js`, ostatné jazyky v `src/lang/*.tsv`),
  `python build.py` z nich poskladá `Vitrium.html`.
- Ďalšie jazyky prekladajú anglické texty: `node tools/i18n.mjs export` vypíše všetky anglické texty očíslované do
  `tools/i18n/en.txt`, `node tools/i18n.mjs import <kód> <súbory>` načíta preklady (riadky `N|text`) a skontroluje
  `{premenné}` aj značky, `node tools/i18n.mjs check` ukáže, koľko je preložené. Slovo opravíš priamo v `src/lang/<kód>.tsv`.
- Zvukový engine pre Windows: `live/engine.mjs` (server + zvuk cez audify/RtAudio), `live/dsp_host.mjs` (spustí kód
  zvuku vytiahnutý priamo z `Vitrium.html` + konvolúcia reproboxu bez oneskorenia). `Vitrium Live.cmd` ho spustí
  s ovládaním v prehliadači; `node live/engine.mjs --fake-audio` = testovací režim bez zvukovky.
- Aplikácia (Electron): `app/main.mjs`. Zostavenie: `python build.py`, potom v priečinku `app`: `npm install` a
  `npm run dist` → `app/dist/Vitrium.exe` (jeden súbor). Ikona: `python make_icon.py`.
- VST3 plugin (`vst/`): pred `npm run dist` spusti `vst\build.cmd` (potrebuje Visual Studio 2022 Build Tools s C++,
  CMake 3.25+ a VST3 SDK od Steinbergu, licencia MIT; cesty cez `VST3_SDK` / `CMAKE`). Plugin príde len s inštalátorom,
  aktualizácia v aplikácii ho neprinesie.
- Testy: `node tests/test_amp.mjs`, `node tests/test_cab.mjs`, `node tests/test_live.mjs`, `node tests/test_nam.mjs`, `node tests/test_midi.mjs`, `node tests/test_scenes.mjs`, `node tests/test_setlist.mjs`, `node tests/test_browse.mjs`, `node tests/test_chain.mjs`, `node tests/test_player.mjs`,
  `node tests/test_player_page.mjs <priečinok>`, `node tests/test_chords.mjs <priečinok>`, `node tests/test_harmony.mjs`, `node tests/test_tuner.mjs <priečinok>`, `node tests/test_nam_train.mjs`, `node tests/test_reamp.mjs`, `node tests/test_capture_app.mjs <priečinok>`,
  `node tests/test_bridge.mjs`, `node tests/test_vst.mjs [priečinok]`, `node tests/test_export.mjs`, `node tests/test_studio_reamp.mjs`, `node tests/test_band.mjs`,
  `node tests/test_dsp.mjs <priečinok>`, `node tests/test_live_page.mjs <priečinok>`, `node tests/test_app.mjs <priečinok>`.
- Licencia: [GNU GPL v3](LICENSE) alebo novšia. Vitrium môže ktokoľvek používať, upravovať a šíriť (aj za peniaze),
  ale každá kópia a každá upravená verzia musí ostať pod GPL aj so zdrojovým kódom – nikto z neho nespraví
  uzavretý program. Meno **Vitrium** a logo V do licencie nepatria: upravené verzie musia mať iné meno a logo.
  Podpora NAM (`src/dsp_nam.js`) je vlastný kód Vitria napísaný podľa NeuralAmpModelerCore od Stevena Atkinsona
  (licencia MIT; rovnaké poradie váh aj výpočty). Export do MP3 používa LAME (https://lame.sourceforge.net) cez
  lamejs 1.2.1 od Alexa Zhukova (https://github.com/zhuker/lamejs), licencia GNU LGPL 3.0, nezmenený v
  `live/lame_mp3.mjs`. Kóder FLAC (`live/flac.mjs`) je vlastný kód Vitria.
  Oddeľovanie nástrojov (`live/demucs.mjs`) je vlastný kód Vitria napísaný podľa Demucs od Meta (licencia MIT; Hybrid
  Transformer Demucs, rovnaké váhy aj výpočty); váhy modelu Demucs do Vitria nepatria (licencia len na výskum) – každý
  si ich stiahne od Meta sám.
  Nahraté nástroje Jamu (`src/jam_bank.js`, robí ho `tools/jam_bank.mjs`) majú všetky licenciu CC0 1.0: bicie z Big Rusty
  Drums od Karoryfer Samples, basa z Bass Guitar YR od Andreu Biasiora (FreePats), gitara z Power Chords Std DI od
  Carbonthiefa (zahraná cez zosilňovač a reprobox Vitria), klávesy z Upright Piano KW, Rock Organ Emulation a FM Piano 1
  (FreePats).
  Nahraté nástroje štúdia a tabov (`sounds/`, robí ich `tools/studio_bank.mjs`, číta ich vlastný dekóder
  `live/flac_dec.mjs`) majú tiež všetky licenciu CC0 1.0: klavír, elektrické piano, oba organy, tenor saxofón, nylonová
  gitara (Spanish Classical Guitar) a čistá elektrická gitara (EGuitar FSBS) z FreePats; sláčiky, trúbka, pozauna
  a zvonkohra z Versilian Studios Chamber Orchestra 2 Community Edition (VSCO 2 CE); basgitara z Fashionbass a súpravy
  bicích z Big Rusty Drums od Karoryfer Samples; tlieskanie z World Percussion (FreePats).
- Mac a Linux: aplikácia (engine s nízkym oneskorením, štúdio, taby, nahrávanie zosilňovača, VST3) je zatiaľ len pre
  Windows – engine používa zvuk Windows (WASAPI, ASIO) a systémové volania Windows a na Macu nebol nikdy zostavený ani
  otestovaný. Na Macu beží len samotná stránka `Vitrium.html` v aktuálnom Chrome alebo Edge (s dlhším oneskorením
  prehliadača).
