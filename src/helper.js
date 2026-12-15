// ---------------- helper: "S čím ti pomôžem?" ----------------
// A side panel on the right (the ? button in the header or F1) that understands plain sentences such as "chcem hrať sólo s podkladom"
// and answers with short steps; "Ukáž mi" goes to the right place (view, settings, player, studio dock) and lights it up.
// Offline and instant: no model, only a word index. Each topic has Slovak and English keywords; its title and steps are
// indexed in the current language too (tr), so every language finds it. Words match exactly, by a shared beginning
// (Slovak endings: nahrať / nahrávanie) or with one typo; diacritics do not matter. Spliced into app.js at //@HELPER@.
// Actions: v = view (amp / studio / tabs), s = element to light up, set = element inside Settings, player = open the
// practice player first, tuner = open the tuner first, dock = studio dock tab [, library tab].
const HELP = [
  { id: 'start', t: 'Ako začať – zapnúť zvuk', k: 'zacat zapnut zapnem zvuk nejde nehra nic nepocujem ticho ziaden ziadny start spustit prve spustenie zvukovka vstup vystup sluchadla reproduktory repraky monitor hdmi pripojit gitaru nefunguje',
    ke: 'start begin turn on sound no sound silent hear nothing first audio interface input output speakers monitor hdmi connect guitar headphones not working', steps: [
      ['Pripoj gitaru do zvukovky (alebo do vstupu počítača) a nasaď si slúchadlá.'],
      ['Klikni na Zapnúť hore v hlavičke.', { s: '#powerBtn' }],
      ['V Nastaveniach vyber zvukovku a vstup, na ktorom je gitara.', { set: '#inSel' }],
      ['Nič nepočuješ? Skontroluj Výstup – musia to byť tvoje slúchadlá alebo reproduktory, nie monitor (HDMI).', { set: '#outSel' }],
      ['Tlačidlo Nastaviť vstup ti pomôže nastaviť správnu hlasitosť gitary.', { set: '#calBtn' }]] },
  { id: 'words', t: 'Meniť zvuk slovami', k: 'zmenit upravit zvuk slovami povedat aky zvuk chcem asistent nastavit zvuk lepsie',
    ke: 'change tone sound words describe tone assistant', steps: [
      ['Napíš sem, aký zvuk chceš – napríklad „teplejšie“, „menej basov“, „viac skreslenia“ alebo „znie to plechovo“.'],
      ['Pomocník ukáže, ktoré gombíky posunie; tlačidlom Použiť to zapneš, Vrátiť späť to zruší.'],
      ['„Ešte trochu“ zopakuje poslednú zmenu jemnejšie.']] },
  { id: 'tuner', t: 'Naladiť gitaru (ladička)', k: 'ladicka naladit ladenie ladit struny rozladena tuner drop stroboskop', ke: 'tune tuner tuning strings drop strobe', steps: [
      ['Klikni na Ladička v hlavičke.', { s: '#tunerBtn' }],
      ['Brnkni jednu strunu – ladička ukáže, či je nízko alebo vysoko.', { tuner: 1, s: '#tuner' }],
      ['V ladičke vyberieš režim (Ručička, Strobo, Všetky struny) aj iné ladenie, napríklad Drop D.', { tuner: 1, s: '#tModes' }]] },
  { id: 'solo', t: 'Hrať sólo s podkladom (pesničkou)', k: 'solo podklad pozadie pesnicka skladba hrat k pesnicke spolu jam improvizovat backing track mp3 youtube cvicit',
    ke: 'solo backing track song play along jam practice improvise mp3', steps: [
      ['Otvor prehrávač tlačidlom s nôtou v hlavičke.', { s: '#playerBtn' }],
      ['Klikni na Otvoriť skladbu… a vyber pesničku z počítača (MP3, WAV…).', { player: 1, s: '#plOpen' }],
      ['Tlačidlo Akordy zistí tóninu a akordy – podľa tóniny vieš, v akej stupnici hrať sólo.', { player: 1, s: '#plChords' }],
      ['Tlačidlo Stupnice ukáže na hmatníku, kde sú tóny tóniny; Podľa skladby nastaví tóninu z akordov.', { player: 1, s: '#plScales' }],
      ['Na sólo vyber zvuk s väčším skreslením a delayom – v prehliadači predvolieb hľadaj napríklad „sólo“.', { s: '#pFind' }]] },
  { id: 'scales', t: 'Stupnice na hmatníku', k: 'stupnica stupnice hmatnik krk pentatonika blues mol dur kde su tony modus dorska mixolydicka pražce prazce pozicia',
    ke: 'scale scales fretboard neck pentatonic blues minor major mode notes key where frets', steps: [
      ['Otvor prehrávač a klikni na Stupnice – nad ním sa ukáže hmatník.', { player: 1, s: '#plScales' }],
      ['Vyber tóninu, stupnicu a ladenie; zlaté body sú základný tón, Noty / Intervaly prepína popisy.', { player: 1, fb: 1, s: '#fbScale' }],
      ['Podľa skladby vezme tóninu z akordov pesničky v prehrávači.', { player: 1, fb: 1, s: '#fbSong' }],
      ['Keď je zvuk zapnutý, tón, ktorý zahráš, sa rozsvieti na hmatníku a povie, či je v stupnici.', { player: 1, fb: 1, s: '#fbNeck' }]] },
  { id: 'slow', t: 'Spomaliť pesničku alebo zmeniť tóninu', k: 'spomalit pomalsie rychlost tempo tonina transponovat slucka opakovat cast naucit riff zrychlit',
    ke: 'slow down slower speed tempo key transpose loop repeat part learn riff faster', steps: [
      ['Otvor prehrávač a načítaj pesničku.', { player: 1, s: '#plOpen' }],
      ['Rýchlosť spomalí pesničku bez zmeny ladenia, Tónina ju posunie o poltóny.', { player: 1, s: '#player' }],
      ['Ťahaním po vlne označíš úsek a Slučka ho bude opakovať dookola.', { player: 1, s: '#plLoop' }]] },
  { id: 'jam', t: 'Jam – hrať do slučky a hľadať nápady', k: 'jam jamovat jammovat slucka akord dookola hrat do toho improvizacia inspiracia napad vlastna sprievod drone sloha refren break prechod cast piesne shoegaze dsbm nu metal classic rock',
    ke: 'jam loop chord play along improvise inspiration idea own song backing drone verse chorus break fill song part shoegaze dsbm nu metal classic rock', steps: [
      ['Otvor prehrávač a klikni na Jam na vlnovke.', { player: 1, s: '#plJam' }],
      ['Vyber štýl, tóninu a tempo a daj Hrať – Vitrium zahrá celú pieseň s bicími, basou, gitarami a klávesmi.', { player: 1, jam: 1, s: '#jamGo' }],
      ['Tlačidlá Sloha, Refrén a Break prepnú časť piesne na konci taktu a opakujú ju, Prechod zahrá prechod na bicie, Celá pieseň hrá všetko dokola.', { player: 1, jam: 1, s: '#jamParts' }],
      ['Iný nápad dá nové akordy a rytmus, Prekvap ma vyberie náhodný štýl; hmatník ukáže stupnicu, ktorá sedí.', { player: 1, jam: 1, s: '#jamIdea' }],
      ['Do Štúdia pošle akordy do Sprievodnej kapely, kde z nich spravíš pesničku.', { player: 1, jam: 1, s: '#jamPop' }]] },
  { id: 'stems', t: 'Skladba bez gitary (stlmiť nástroj)', k: 'bez gitary odstranit gitaru stlmit gitaru vypnut gitaru zrusit gitaru nastroje oddelit rozdelit stopy stem spev vokal karaoke bicie basa klavir hrat namiesto gitaristu sam zahrat demucs ulozit stopy subory wav flac exportovat nastroje zvlast',
    ke: 'without guitar no guitar remove guitar mute guitar instruments separate split stems vocals karaoke drums bass piano play instead of the guitarist backing demucs save stems export parts files wav flac', steps: [
      ['Otvor prehrávač a načítaj pesničku.', { player: 1, s: '#plOpen' }],
      ['Klikni na Nástroje na vlnovke. Prvýkrát načítaj model Demucs – Stiahnuť model ho stiahne v prehliadači.', { player: 1, s: '#plStm' }],
      ['Rozdeliť skladbu ju rozloží na bicie, basu, gitaru, spev, klavír a ostatné; začiatok je hotový skôr.', { player: 1, stm: 1, s: '#stmPop' }],
      ['Bez gitary stlmí gitaru; klik na nástroj ho stlmí alebo zapne, dvojklik nechá hrať len ten jeden.', { player: 1, stm: 1, s: '#stmPop' }],
      ['Rozdelená skladba sa zapamätá – keď ju otvoríš znova, nástroje sa načítajú za pár sekúnd. Uložiť stopy zapíše každý nástroj (a mix, ako práve hrá) ako FLAC alebo WAV do Hudba\\Vitrium\\Nástroje.', { player: 1, stm: 1, s: '#stmPop' }]] },
  { id: 'trainer', t: 'Tréner rýchlosti (postupne zrýchľovať)', k: 'trener rychlosti postupne zrychlovat zrychluje rychlejsie dostat do tempa nacvicit cvicit rychly riff solo rychlost budovat stupnovat',
    ke: 'speed trainer gradually faster build up speed tempo practice fast riff ramp', steps: [
      ['Otvor prehrávač, načítaj pesničku a ťahaním po vlne označ ťažký úsek.', { player: 1, s: '#plWave' }],
      ['Klikni na schodíky vedľa Rýchlosti – otvorí sa Tréner rýchlosti.', { player: 1, s: '#plTrain' }],
      ['Nastav začiatok (napríklad 70 %), krok, po koľkých kolách zrýchliť a cieľ, potom Štart.', { player: 1, s: '#plTrain' }],
      ['Slučka sa opakuje a sama sa zrýchľuje, kým nedosiahne cieľ; Stop ju zastaví.', { player: 1, s: '#plSpeed' }]] },
  { id: 'chords', t: 'Zistiť akordy a tóninu pesničky', k: 'akordy tonina pesnicky zistit rozpoznat akord stupnica aka tonina', ke: 'chords key detect recognize song scale which key', steps: [
      ['Otvor prehrávač a načítaj pesničku.', { player: 1, s: '#plOpen' }],
      ['Klikni na Akordy – názvy akordov sa ukážu nad vlnou a pri nich aj tónina.', { player: 1, s: '#plChords' }]] },
  { id: 'rec', t: 'Nahrať, čo hrám (do súboru)', k: 'nahrat nahravat nahravka zaznam wav subor ulozit hranie zaznamenat', ke: 'record recording save wav file my playing', steps: [
      ['Klikni na Nahrávať v hlavičke a hraj; druhým kliknutím nahrávanie zastavíš.', { s: '#recBtn' }],
      ['Nahrávka sa uloží ako WAV; priečinok otvoríš v Nastaveniach.', { set: '#recDirBtn' }],
      ['Na pesničku z viacerých stôp (bicie, basa, hlas…) použi Štúdio.', { v: 'studio' }]] },
  { id: 'studio', t: 'Nahrať pesničku v Štúdiu (viac stôp)', k: 'studio pesnicka nahrat stopy stopa viac stop skladat vlastnu pesnicku multitrack daw hlas spev klavesy autotune metronom',
    ke: 'studio song multitrack tracks compose own song daw record vocals keys', steps: [
      ['Prepni hore na Štúdio.', { v: 'studio' }],
      ['Tlačidlom + Stopa pridáš gitaru, basu, hlas, klávesy alebo bicie.', { v: 'studio', s: '#stAddTrack' }],
      ['Vyber stopu a stlač nahrávanie; metronóm a odpočítanie sú hneď vedľa.', { v: 'studio', s: '#stRec' }],
      ['Hotovú pesničku uložíš ako MP3, WAV alebo FLAC tlačidlom exportu.', { v: 'studio', s: '#stExport' }]] },
  { id: 'drums', t: 'Bicie a bubeník', k: 'bicie bubenik bubny rytmus beat bicak automat metronom groove', ke: 'drums drummer beat rhythm drum machine groove', steps: [
      ['V Štúdiu pridaj cez + Stopa stopu Bicie.', { v: 'studio', s: '#stAddTrack' }],
      ['V Knižnici vyber hotový rytmus podľa žánru, alebo dvojklikom na stopu naklikaj vlastný.', { v: 'studio', dock: ['lib'] }]] },
  { id: 'band', t: 'Sprievodná kapela podľa akordov', k: 'kapela sprievod sprievodna akordy basa klavesy bicie automaticky podklad vytvorit',
    ke: 'backing band chords accompaniment bass keys drums auto generate', steps: [
      ['V Štúdiu otvor Knižnicu a v nej Sprievodnú kapelu.', { v: 'studio', dock: ['lib', 'band'] }],
      ['Napíš akordy (napríklad Am F C G), vyber štýl a tempo – Vitrium vytvorí bicie, basu a klávesy.', { v: 'studio', dock: ['lib', 'band'] }]] },
  { id: 'tabs', t: 'Písať taby', k: 'taby tabulatura noty zapisat pisat riff tab prepisat', ke: 'tabs tablature notation write riff tab transcribe', steps: [
      ['Prepni hore na Taby.', { v: 'tabs' }],
      ['Taby napíšeš, prehráš a uložíš ako TXT alebo PDF; zo stopy v Štúdiu ich Vitrium vie aj prepísať.', { v: 'tabs' }]] },
  { id: 'export', t: 'Uložiť pesničku ako MP3', k: 'mp3 export exportovat ulozit pesnicku wav flac poslat zdielat hotovu', ke: 'mp3 export save song wav flac share send', steps: [
      ['V Štúdiu klikni na tlačidlo exportu – zmieša všetky stopy do jedného súboru.', { v: 'studio', s: '#stExport' }],
      ['Formát vyberieš v paneli Mix – MP3 na posielanie, WAV alebo FLAC v plnej kvalite.', { v: 'studio', s: '#stExport' }]] },
  { id: 'find', t: 'Nájsť zvuk (kapela, žáner)', k: 'zvuk preset predvolba predvolby najst hladat kapela zaner metal rock jazz blues ton skupina',
    ke: 'find sound preset tone band genre search metal rock jazz blues', steps: [
      ['Klikni na lupu pri názve predvoľby – otvorí sa prehliadač s hľadaním a skupinami.', { s: '#pFind' }],
      ['Hviezdičkou si zvuk pridáš medzi obľúbené.', { s: '#pFav' }],
      ['Šípkami ‹ › prejdeš na predchádzajúcu alebo ďalšiu predvoľbu.', { s: '#pNext' }]] },
  { id: 'save', t: 'Uložiť vlastný zvuk', k: 'ulozit vlastny zvuk preset predvolbu zalohovat zaloha export import zdielat nastavenie', ke: 'save own sound preset backup export import share', steps: [
      ['Uložiť prepíše tvoju predvoľbu, Uložiť ako… vytvorí novú.', { s: '#pSaveAs' }],
      ['Export a Import uložia alebo načítajú predvoľby zo súboru – na zálohu alebo pre kamaráta.', { s: '#pExport' }]] },
  { id: 'undo', t: 'Vrátiť zmenu alebo porovnať A/B', k: 'spat vratit zmenu undo porovnat povodny predtym pokazil', ke: 'undo redo back compare ab original before', steps: [
      ['Šípka ↶ vráti poslednú zmenu, ↷ ju vráti späť.', { s: '#pUndo' }],
      ['A/B prepína medzi tvojimi úpravami a uloženou predvoľbou.', { s: '#pCmp' }]] },
  { id: 'scenes', t: 'Scény A–D (prepínanie počas pesničky)', k: 'sceny scena prepinat sloha refren solo zmenit zvuk pocas pesnicky prepnut', ke: 'scenes scene switch verse chorus solo change sound during song', steps: [
      ['Scény A–D sú pri predvoľbe – každá si pamätá, ktoré pedále sú zapnuté a ako sú nastavené.', { s: '#pScenes' }],
      ['Prepínaš ich kliknutím alebo MIDI pedálom.', { s: '#pScenes' }]] },
  { id: 'gig', t: 'Setlist a hranie na koncerte', k: 'setlist koncert podium live vystupenie playlist pesnicky poradie hrat nazivo', ke: 'setlist gig stage live concert show songs order', steps: [
      ['V Setliste zoradíš pesničky a každej priradíš zvuk, scénu, tempo a poznámky.', { s: '#pSetlist' }],
      ['Na pódium otvorí veľký prehľadný režim na koncert.', { s: '#pGig' }]] },
  { id: 'midi', t: 'Ovládať Vitrium MIDI pedálom', k: 'midi pedal pedalboard footswitch ovladat nohou kontroler expression program change prepinac',
    ke: 'midi pedal pedalboard footswitch controller expression program change', steps: [
      ['Pripoj MIDI pedál a v Nastaveniach zapni MIDI.', { set: '#midiSec' }],
      ['Pravým klikom na gombík alebo pedál ho priradíš – potom stlač tlačidlo na MIDI pedáli.', { s: '#rowPre' }],
      ['Zoznam priradení nájdeš tiež v Nastaveniach.', { set: '#midiMaps' }]] },
  { id: 'order', t: 'Zmeniť poradie pedálov', k: 'poradie pedalov presunut zoradit retazec zapojenie pedal pred za', ke: 'order pedals move reorder chain signal', steps: [
      ['V páse so zapojením hore potiahni pedál na iné miesto (alebo Alt + šípka).', { s: '#flow' }],
      ['Bodkou v páse pedál zapneš alebo vypneš; klik na názov k nemu poskočí.', { s: '#flow' }]] },
  { id: 'amp', t: 'Vybrať zosilňovač (aj dva naraz)', k: 'zosilnovac zosilovac amp hlava model fender marshall mesa vox dva zosilnovace skreslenie gain cisty',
    ke: 'amp amplifier head model dual two amps gain distortion clean', steps: [
      ['Zosilňovač vyberieš v hlave zosilňovača – od čistých po metalové.', { s: '#rowAmp' }],
      ['Tlačidlo Dva zosilňovače zapne druhý zosilňovač, ktorý hrá popri prvom.', { s: '#rowAmp' }]] },
  { id: 'cab', t: 'Reprobox, mikrofóny a IR', k: 'reprobox box repro reproduktor mikrofon ir impulz kabinet poloha mikrofonu', ke: 'cab cabinet speaker mic microphone ir impulse response', steps: [
      ['Pod zosilňovačom vyberieš box, reproduktory a polohu mikrofónov.', { s: '.cabpanel' }],
      ['Vlastný IR súbor načítaš v režime Vlastný IR súbor (.wav).', { s: '.cabpanel' }]] },
  { id: 'nam', t: 'NAM capture a nahrať môj zosilňovač', k: 'nam capture tone3000 model profil nahrat moj zosilnovac skutocny realny', ke: 'nam capture tone3000 model profile capture my real amp', steps: [
      ['V hlave zosilňovača vyber NAM capture a načítaj súbor .nam.', { s: '#rowAmp' }],
      ['Tlačidlo Čo je NAM a kde ho zohnať? vysvetlí, kde nájdeš captury zadarmo.', { s: '#rowAmp' }],
      ['Nahrať môj zosilňovač… naučí Vitrium tvoj skutočný zosilňovač cez zvukovku.', { s: '#rowAmp' }]] },
  { id: 'match', t: 'Znieť ako nahrávka (zladiť tón)', k: 'zladit ton nahravka znie ako pesnicka zvuk z pesnicky skopirovat ekvalizer eq', ke: 'tone match sound like recording song copy tone eq', steps: [
      ['V Nastaveniach klikni na Zladiť tón podľa nahrávky.', { set: '#tmOpen' }],
      ['Načítaj nahrávku a nahraj 10 s svojho hrania – Vitrium nastaví EQ, aby si znel podobne.', { set: '#tmOpen' }]] },
  { id: 'noise', t: 'Bzučanie a šum', k: 'bzucanie sum hukot brum noise gate brana odstranit vrcanie piskanie', ke: 'hum noise buzz hiss noise gate remove', steps: [
      ['Zapni pedál Noise gate a nastav Prah tak, aby šum zmizol, keď nehráš.', { s: '.pedal.p-gate' }],
      ['V Nastaveniach je aj potlačenie šumu vstupu.', { set: '#nrLvl' }]] },
  { id: 'latency', t: 'Oneskorenie (latencia) a praskanie', k: 'oneskorenie latencia meska zvukovka asio buffer sekanie praskanie vypadky lag', ke: 'latency lag audio interface asio buffer crackle dropouts', steps: [
      ['V Nastaveniach vyber zvukovku – ASIO má najmenšie oneskorenie.', { set: '#apiSel' }],
      ['Menší buffer = menšie oneskorenie; ak zvuk praská, daj väčší.', { set: '#bufSel' }]] },
  { id: 'fx', t: 'Delay, reverb a ďalšie efekty', k: 'efekty efekt delay echo reverb ozvena chorus flanger phaser tremolo modulacia priestor wah kvakadlo filter', ke: 'effects delay echo reverb chorus flanger phaser tremolo modulation space wah filter', steps: [
      ['Efekty za reproboxom sú v riadku pod ním: EQ, doubler, modulácia, delay, reverb a freeze.', { s: '#rowPost' }],
      ['Pedál zapneš jeho nožným spínačom; delay má aj tlačidlo Tap na tempo.', { s: '.pedal.p-delay' }]] },
  { id: 'freeze', t: 'Freeze – podržať akord', k: 'freeze podrzat akord drzat ton ambient pad nekonecny sustain', ke: 'freeze hold chord sustain ambient pad infinite', steps: [
      ['Zahraj akord a zapni pedál Freeze – akord ostane znieť a ty nad ním hráš.', { s: '.pedal.p-frz' }],
      ['Nábeh a Doznenie nastavia, ako pomaly sa zvuk objaví a zmizne.', { s: '.pedal.p-frz' }]] },
  { id: 'swell', t: 'Swell – nábeh hlasitosti (ako husle)', k: 'swell nabeh hlasitosti hlasitost postupne narastanie zosilnovanie husle slow gear ambient plynulo pomaly volume pedal bez uderu',
    ke: 'swell volume swell fade in violin slow gear ambient no attack', steps: [
      ['Na pedáli Gate / swell vyber režim Swell (nábeh) a zapni ho.', { s: '.pedal.p-gate' }],
      ['Každý tón začne potichu a zosilnie – Nábeh nastaví, ako dlho to trvá, Prah, ako citlivo spozná nový úder.', { s: '.pedal.p-gate' }],
      ['S delayom a reverbom za ním vzniknú ambientné plochy.', { s: '.pedal.p-delay' }]] },
  { id: 'pitch', t: 'Oktáva, harmonizér, whammy, basa z gitary', k: 'oktava harmonizer harmonia whammy pitch basa gitary nizsie vyssie detune kvinta',
    ke: 'octave harmonizer harmony whammy pitch shift bass from guitar detune', steps: [
      ['Pedál Pitch / oktáva má režimy: oktávy, basa z gitary, harmónia v tónine, detune aj whammy.', { s: '.pedal.p-pitch' }],
      ['Režim vyberieš v zozname na pedáli.', { s: '.pedal.p-pitch' }]] },
  { id: 'synth', t: 'Synth – gitara ako syntezátor', k: 'synth syntezator syntak elektronicky zvuk stvorcova vlna osemdesiatky retro synthwave',
    ke: 'synth synthesizer guitar synth square wave 80s retro synthwave', steps: [
      ['Na pedáli Pitch / oktáva vyber režim Synth (lead) alebo Synth (basa).', { s: '.pedal.p-pitch' }],
      ['Filter nastaví, či je zvuk tmavý alebo jasný, Sweep, ako veľmi sa filter otvorí pri každom údere.', { s: '.pedal.p-pitch' }],
      ['Synth hrá najlepšie po jednom tóne; akordy znejú skôr ako fuzz.', { s: '.pedal.p-pitch' }]] },
  { id: 'acoustic', t: 'Akustická gitara z elektrickej', k: 'akusticka gitara akustik akustika elektricka znie ako akusticka simulator', ke: 'acoustic guitar simulator electric sound like acoustic', steps: [
      ['Na pedáli Drive vyber režim Akustická gitara.', { s: '.pedal.p-drive' }],
      ['Zosilňovač daj čistý (napríklad Jazz Clean); Telo a Výšky dolaď podľa sluchu.', { s: '#rowAmp' }]] },
  { id: 'comp', t: 'Kompresor (vyrovnať hlasitosť)', k: 'kompresor kompresia vyrovnat hlasitost sustain stlacit fet', ke: 'compressor compression even out volume sustain fet', steps: [
      ['Pedál Kompresor pred zosilňovačom pridá sustain a vyrovná údery.', { s: '.pedal.p-comp' }],
      ['Štúdiový FET kompresor na konci vyrovná celý zvuk ako v štúdiu.', { s: '#rack' }]] },
  { id: 'looper', t: 'Looper (nahrať slučku a hrať k nej)', k: 'looper slucka smycka opakovat nahrat slucku vrstvy vrstvit', ke: 'looper loop overdub layer repeat', steps: [
      ['Looper je v spodnom riadku: nahraj slučku a potom k nej hraj alebo pridávaj ďalšie vrstvy.', { s: '.pedal.looper' }]] },
  { id: 'look', t: 'Jazyk, vzhľad a veľkosť', k: 'jazyk anglictina slovencina tema vzhlad farba velkost zvacsit zmensit pismo tmava', ke: 'language english theme look color size zoom bigger smaller dark', steps: [
      ['V Nastaveniach zmeníš jazyk.', { set: '#langSw' }],
      ['Vyberieš tam aj tému vzhľadu a veľkosť celého okna.', { set: '#themeSel' }]] },
  { id: 'update', t: 'Aktualizácie', k: 'aktualizacia aktualizacie nova verzia aktualizovat stiahnut', ke: 'update updates new version upgrade download', steps: [
      ['V Nastaveniach klikni na Skontrolovať aktualizácie – Vitrium ide na internet len vtedy, keď to stlačíš.', { set: '#updBtn' }]] },
  { id: 'vst', t: 'Vitrium v DAW (VST3 plugin)', k: 'vst vst3 plugin daw reaper ableton fl cubase', ke: 'vst vst3 plugin daw reaper ableton fl cubase', steps: [
      ['V Nastaveniach klikni na Nainštalovať VST3 plugin.', { set: '#vstSec' }],
      ['V DAW potom nájdeš plugin Vitrium; aplikácia Vitrium pri tom musí bežať.'] ] },
];
const HELP_POPULAR = ['solo', 'jam', 'words', 'start', 'tuner', 'studio', 'find'];
const HELP_STOP = new Set(('a aj ako alebo by bol co chcem chces chcel chcela ci da dat do ho ich je jej k ke ked kde ktory ku ma mam mi moj moja moje mozem na nie o od po pre pri sa si so som su ta tak to tu v vo z za ze zo pocas uz este len ' +
  'the an and or to how do does i want where can my me is are of in on with for please what which it into ' +
  'jak chci kde muzu mit ich wie wo ich mochte kann mein ein eine und der die das como quiero donde puedo mi el la los las un una y de en para jak gdzie chce moge moj jest e um uma onde posso meu o os').split(' '));
const helpNorm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const helpWords = (s) => helpNorm(s).split(' ').filter((w) => w.length > 1 && !HELP_STOP.has(w));
function helpLev1(a, b) { // true if a and b differ by at most one edit
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
function helpSim(q, w) { // 1 = same word, less for a shared beginning or one typo, 0 = different
  if (q === w) return 1;
  const n = Math.min(q.length, w.length);
  let p = 0; while (p < n && q[p] === w[p]) p++;
  if (p >= 4 && p >= 0.7 * n) return 0.85;
  if (n >= 3 && p === n) return 0.7; // one is the beginning of the other (sol / solo)
  if (n >= 5 && helpLev1(q, w)) return 0.75;
  return 0;
}
let helpIdx = null;
function helpIndex() { // per topic: [word, weight] (keywords 3, title 2.5, steps 1), in Slovak + English + the current language
  if (helpIdx) return helpIdx;
  helpIdx = HELP.map((h) => {
    const m = new Map(), add = (txt, wt) => helpWords(txt).forEach((w) => { if ((m.get(w) || 0) < wt) m.set(w, wt); });
    h.steps.forEach((s) => { add(s[0], 1); add(tr(s[0]), 1); });
    add(h.t, 2.5); add(tr(h.t), 2.5); add(h.k, 3); add(h.ke, 3);
    return { h, words: [...m] };
  });
  return helpIdx;
}
function helpFind(q) { // best topics for a sentence: [{ id, score }]
  const qs = [...new Set(helpWords(q))];
  if (!qs.length) return [];
  const idx = helpIndex(), N = idx.length;
  const best = idx.map(({ words }) => qs.map((qw) => { let b = 0; for (const [w, wt] of words) { const v = helpSim(qw, w) * wt; if (v > b) b = v; } return b; }));
  // a word found in few topics says more than one found in many (change, sound): weight log(1 + N / topics)
  const rare = qs.map((_, i) => { const df = best.filter((b) => b[i] >= 2).length; return df ? Math.log(1 + N / df) / Math.log(1 + N) : 1; });
  const res = idx.map(({ h }, t) => ({ id: h.id, score: best[t].reduce((a, b, i) => a + b * rare[i], 0) / Math.sqrt(qs.length) }))
    .filter((r) => r.score >= 1.5).sort((a, b) => b.score - a.score);
  return res.slice(0, 4);
}
// ---- the side panel: a chat-like column on the right (does not cover the page with a backdrop, nothing else resizes);
// it folds into a tab on the edge when Settings open or when the place it shows lies under it ----
let helpEl = null;
function helpSpot(sel) { // scroll to an element and light it up (the nearest visible one if it is hidden)
  let e = typeof sel === 'string' ? $(sel) : sel;
  while (e && e !== document.body && !e.offsetParent && getComputedStyle(e).position !== 'fixed') e = e.parentElement;
  if (!e || e === document.body) return null;
  e.scrollIntoView({ block: 'center', behavior: 'smooth' });
  e.classList.remove('help-spot'); void e.offsetWidth; e.classList.add('help-spot');
  clearTimeout(e.helpT); e.helpT = setTimeout(() => e.classList.remove('help-spot'), 3800);
  return e;
}
function helpFold(on) { if (helpEl) helpEl.classList.toggle('min', !!on); }
async function helpDo(a) {
  const views = $('#views'), canViews = views && !views.hidden && typeof stShowView === 'function';
  const view = a.v || 'amp';
  if (view !== 'amp' && !canViews) { helpSay(el('div', 'hp-note', 'Táto časť je len v aplikácii Vitrium (nie v prehliadači).')); return; }
  if (canViews) stShowView(view);
  if (a.dock && typeof dkOpen === 'function') dkOpen(a.dock[0], a.dock[1]);
  if (a.player && $('#playerBtn').getAttribute('aria-expanded') !== 'true') $('#playerBtn').click();
  if (a.tuner && $('#tuner').hidden) $('#tunerBtn').click();
  if (a.fb && !FB.open) fbShow(true);
  if (a.jam && $('#jamPop').hidden) jamShow(true);
  if (a.stm) { if (!$('#stmPop')) { helpSay(el('div', 'hp-note', 'Táto časť je len v aplikácii Vitrium (nie v prehliadači).')); return; } if ($('#stmPop').hidden) stmShow(true); }
  if (a.set) { openSettings(true); helpFold(true); }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const sel = a.set || a.s, e = sel && helpSpot(sel);
  if (sel && !e) { helpSay(el('div', 'hp-note', 'Toto sa teraz nedá ukázať – skús to po zapnutí zvuku.')); return; }
  if (e && !a.set) { // fold the panel if the place lies under it (after the smooth scroll has moved it)
    setTimeout(() => { const r = e.getBoundingClientRect(), p = helpEl.getBoundingClientRect(); if (r.right > p.left && r.left < p.right && r.bottom > p.top && r.top < p.bottom) helpFold(true); }, 450);
  }
}
function helpCard(h, open) {
  const c = el('div', 'hp-card' + (open ? ' open' : ''));
  c.dataset.id = h.id;
  const head = el('button', 'hp-head', h.t); head.type = 'button'; head.setAttribute('aria-expanded', String(!!open));
  head.addEventListener('click', () => { const o = !c.classList.contains('open'); c.classList.toggle('open', o); head.setAttribute('aria-expanded', String(o)); });
  const ol = el('ol', 'hp-steps');
  h.steps.forEach(([txt, a]) => {
    const li = el('li'); li.append(el('span', 'hp-txt', txt));
    if (a) { const b = el('button', 'small-btn hp-show', 'Ukáž mi'); b.type = 'button'; b.addEventListener('click', () => helpDo(a)); li.append(b); }
    ol.append(li);
  });
  c.append(head, ol);
  return c;
}
const helpById = (id) => HELP.find((h) => h.id === id);
function helpSay(node, me) { // one message in the log; the newest scrolls into view
  const log = helpEl.querySelector('.hp-log'), hello = log.querySelector('.hp-hello');
  if (hello) hello.remove();
  const m = el('div', 'hp-msg' + (me ? ' me' : ''));
  m.append(node); log.append(m);
  log.scrollTop = log.scrollHeight;
  return m;
}
function helpChips(ids) {
  const chips = el('div', 'hp-chips');
  ids.forEach((id) => { const h = helpById(id), b = el('button', 'hp-chip', h.t); b.type = 'button'; b.addEventListener('click', () => helpAsk(tr(h.t), id)); chips.append(b); });
  return chips;
}
// a band in the question ("zvuk ako Nirvana"): its factory presets, one click loads them (FACTORY is in the page only)
function helpBands(q) {
  if (typeof FACTORY === 'undefined') return [];
  const nq = ' ' + helpNorm(q) + ' ', generic = helpBands.generic || (helpBands.generic = new Set(HELP.flatMap((h) => helpWords(h.k))));
  const out = [];
  FACTORY.forEach((p, i) => {
    const band = helpNorm(String(p.name).split(' – ')[0]);
    const hit = nq.includes(' ' + band + ' ') || (band.includes(' ') && band.replace(/ /g, '').length >= 4 && nq.replace(/ /g, '').includes(band.replace(/ /g, ''))); // AC/DC as "acdc"
    if (band.length < 3 || generic.has(band) || !hit) return;
    out.push({ band: String(p.name).split(' – ')[0], i, name: p.name });
  });
  return out.slice(0, 6);
}
function helpBandCard(list) {
  const c = el('div', 'hp-card open hp-bands');
  c.append(el('div', 'hp-head', tr('Zvuky v štýle {band} – klikni a hneď hrá:', { band: [...new Set(list.map((x) => x.band))].join(', ') })));
  const chips = el('div', 'hp-chips hp-bchips');
  list.forEach((x) => { const b = el('button', 'hp-chip', tr(x.name)); b.type = 'button'; b.addEventListener('click', () => { selectPreset('f:' + x.i); chips.querySelectorAll('.hp-chip').forEach((y) => y.classList.toggle('on', y === b)); }); chips.append(b); });
  c.append(chips);
  return c;
}
function helpAsk(q, id) { // a question from the box (or a chip = a topic id); answers with the best topics
  q = q.trim(); if (!q) return;
  helpSay(document.createTextNode(q), true);
  const tp = id ? [] : toneParse(q);
  if (tp.length) { helpSay(helpTone(tp)).classList.add('last'); helpLast(); return; }
  const bands = id ? [] : helpBands(q);
  let r = id ? [{ id }] : helpFind(q); const ans = el('div', 'hp-ans');
  if (bands.length) { ans.append(helpBandCard(bands)); r = r.filter((x) => x.id !== 'find'); if (!r.length) r = [{ id: 'find' }]; ans.append(el('div', 'hp-note', 'Možno hľadáš aj:')); r.slice(0, 2).forEach((x) => ans.append(helpCard(helpById(x.id), false))); }
  else if (!r.length) {
    ans.append(el('div', 'hp-note', 'Tomu som nerozumel. Skús to povedať inak, alebo vyber z týchto tém:'), helpChips(HELP.map((h) => h.id)));
  } else {
    ans.append(helpCard(helpById(r[0].id), true));
    if (r.length > 1) { ans.append(el('div', 'hp-note', 'Možno hľadáš aj:')); r.slice(1).forEach((x) => ans.append(helpCard(helpById(x.id), false))); }
  }
  helpSay(ans).classList.add('last');
  helpLast();
}
function helpLast() { helpEl.querySelectorAll('.hp-msg.last').forEach((m, i, all) => { if (i < all.length - 1) m.classList.remove('last'); }); }
function helpTone(tp) { // the answer to "teplejšie": what moves, Použiť / Vrátiť späť
  const ch = tonePlan(tp), ans = el('div', 'hp-ans'), c = el('div', 'hp-card open hp-tone');
  c.append(el('div', 'hp-head', 'Upravím zvuk'));
  if (tp.missed && tp.missed.length) { // a part of the sentence it did not know: say so, do not skip it silently
    const n = el('div', 'hp-note hp-tmiss'); n.textContent = tr('Túto časť nepoznám: {w} – skús to povedať inak.', { w: tp.missed.map((x) => '„' + x + '“').join(', ') }); c.append(n);
  }
  if (!ch.length) { c.append(el('div', 'hp-note hp-tnote', 'Tieto gombíky sú už na doraze – skús to opísať inak.')); ans.append(c); return ans; }
  const ul = el('ul', 'hp-steps hp-tlist'); ch.forEach((x) => ul.append(el('li', null, toneLine(x)))); c.append(ul);
  const row = el('div', 'hp-trow'), b = el('button', 'small-btn hp-apply', 'Použiť'); b.type = 'button';
  let done = false;
  b.addEventListener('click', () => { toneApply(ch, done); done = !done; b.textContent = tr(done ? 'Vrátiť späť' : 'Použiť'); b.classList.toggle('done', done); });
  row.append(b, el('span', 'hp-note', 'Napíš „ešte trochu“, ak chceš viac.')); c.append(row);
  ans.append(c);
  return ans;
}
function helpHello() {
  const log = helpEl.querySelector('.hp-log'); log.innerHTML = '';
  const h = el('div', 'hp-hello');
  h.append(el('div', 'hp-hi', 'Ahoj! Napíš vlastnými slovami, čo chceš urobiť, a ukážem ti, kde to vo Vitriu nájdeš.'), el('div', 'hp-hi', 'Zvuk vieš meniť aj slovami – napríklad „teplejšie“ alebo „menej basov“.'), el('div', 'hp-note', 'Časté otázky'), helpChips(HELP_POPULAR));
  log.append(h);
}
function helpBuild() {
  helpEl = el('aside', 'hp-side'); helpEl.id = 'helpPanel'; helpEl.hidden = true; helpEl.setAttribute('aria-labelledby', 'helpTitle');
  const head = el('div', 'hp-top');
  const t = el('h3', null, 'Pomocník'); t.id = 'helpTitle';
  const clear = el('button', 'hp-ib', '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg>');
  clear.type = 'button'; clear.title = tr('Začať odznova'); clear.setAttribute('aria-label', tr('Začať odznova'));
  clear.addEventListener('click', () => { helpHello(); helpEl.querySelector('.hp-q').focus(); });
  const x = el('button', 'hp-ib', '×'); x.type = 'button'; x.title = tr('Zavrieť'); x.setAttribute('aria-label', tr('Zavrieť'));
  x.addEventListener('click', () => helpShow(false));
  head.append(t, clear, x);
  const log = el('div', 'hp-log'); log.setAttribute('aria-live', 'polite');
  const form = el('form', 'hp-form');
  const q = el('textarea', 'hp-q'); q.rows = 2; q.placeholder = tr('S čím ti pomôžem?');
  q.setAttribute('aria-label', tr('Otázka pre pomocníka')); q.autocomplete = 'off';
  const send = el('button', 'hp-send', '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z"/></svg>');
  send.type = 'submit'; send.title = tr('Opýtať sa'); send.setAttribute('aria-label', tr('Opýtať sa'));
  const hint = el('div', 'hp-hint', 'Napríklad „chcem hrať sólo s podkladom“ · funguje bez internetu');
  form.addEventListener('submit', (e) => { e.preventDefault(); helpAsk(q.value); q.value = ''; });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  form.append(q, send);
  const tab = el('button', 'hp-tab', '?'); tab.type = 'button'; tab.title = tr('Pomocník'); tab.setAttribute('aria-label', tr('Rozbaliť pomocníka'));
  tab.addEventListener('click', () => { helpFold(false); q.focus(); });
  helpEl.append(head, log, form, hint, tab);
  helpEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); helpShow(false); } });
  document.body.append(helpEl);
  helpHello();
}
function helpShow(on) {
  if (!helpEl) helpBuild();
  if (on === undefined) on = helpEl.hidden || helpEl.classList.contains('min');
  helpEl.hidden = !on; helpFold(false);
  $('#helpBtn').setAttribute('aria-expanded', String(on));
  if (on) helpEl.querySelector('.hp-q').focus(); else $('#helpBtn').focus();
}
function setupHelper() {
  const b = el('button', 'small-btn hp-btn'); b.id = 'helpBtn'; b.type = 'button'; // a speech bubble with ? + the word, so it reads as help at first sight
  b.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.8 7.9a2.3 2.3 0 0 1 4.4.9c0 1.5-2.2 1.8-2.2 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="13.9" r="1.1" fill="currentColor"/></svg><span></span>';
  b.querySelector('span').textContent = tr('Pomocník');
  b.title = tr('Pomocník – kde čo nájdeš (F1)'); b.setAttribute('aria-label', tr('Pomocník')); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'helpPanel');
  b.addEventListener('click', () => helpShow());
  $('#setBtn').before(b);
  document.addEventListener('keydown', (e) => { if (e.key === 'F1') { e.preventDefault(); helpShow(); } });
}
