// ===================== Vitrium – language (Slovak / English) =====================
// The UI is written in Slovak; EN maps every Slovak text to English. tr(text, vars) returns the text
// in the current language and fills {placeholders}. Language: the saved choice, otherwise English (Slovak is one
// click away in Settings).
const I18N = (() => {
  const EN = {
    // ---- window, top bar, presets, tuner
    'Vitrium – gitarový zosilňovač a efekty': 'Vitrium – guitar amp & effects',
    'gitarový zosilňovač a efekty': 'guitar amp & effects',
    'Zapnúť': 'Power on', 'Vypnúť': 'Power off', 'Zapnúť/vypnúť zvuk': 'Turn the sound on/off',
    'Ovládač': 'Driver', 'Vstup': 'Input', 'Výstup': 'Output', 'Kanál': 'Channel', 'Zariadenie': 'Device', 'Jazyk': 'Language',
    'ASIO má najmenšie oneskorenie (napr. ovládač ASIO4ALL)': 'ASIO has the lowest latency (e.g. the ASIO4ALL driver)',
    '(predvolený)': '(default)', '1 (ľavý)': '1 (left)', '2 (pravý)': '2 (right)',
    'Menší buffer = menšie oneskorenie. Ak zvuk praská, zvoľ väčší.': 'Smaller buffer = lower latency. If the sound crackles, pick a larger one.',
    'Vstup ▸': 'Input ▸',
    'Vstup je príliš silný (skreslenie na zvukovke)': 'The input is too hot (clipping in the sound card)',
    'Odhad z prehliadača – skutočná latencia môže byť vyššia': 'Browser estimate – the real latency can be higher',
    'Ladička': 'Tuner', 'Stlmiť': 'Mute', 'Stlmené': 'Muted',
    'Nasaď si slúchadlá, potom klikni na Zapnúť a povoľ prístup k vstupu (mikrofónu).': 'Put on headphones, then click Power on and allow access to the input (microphone).',
    '— centov': '— cents', '{c} centov': '{c} cents',
    'Štandardné ladenie: E2 A2 D3 G3 B3 E4': 'Standard tuning: E2 A2 D3 G3 B3 E4', 'stlmiť zvuk počas ladenia': 'mute while tuning',
    'Predvoľby': 'Presets', 'Prepísať vybranú vlastnú predvoľbu': 'Overwrite the selected preset of yours',
    'Uložiť': 'Save', 'Uložiť ako…': 'Save as…', 'Zmazať': 'Delete', '● zmenené': '● modified',
    'Metal – štýly kapiel (priblíženia)': 'Metal – band styles (approximations)', 'Ostatné': 'Other', 'Moje': 'Mine',
    'Návod a tipy': 'Help & tips',
    // ---- pedals, amp, master
    'Kompresor': 'Compressor', 'Modulácia': 'Modulation', 'Hlasitosť': 'Volume',
    'Prah': 'Thresh', 'Doznie': 'Release', 'Šírka': 'Width', 'Posun': 'Offset', 'Tempo': 'Rate', 'Hĺbka': 'Depth',
    'Čas': 'Time', 'Opakov.': 'Feedback', 'Dĺžka': 'Decay',
    'Ťukni do rytmu – nastaví čas delayu': 'Tap in time – sets the delay time', 'Zapnúť / vypnúť': 'On / off',
    'Citlivosť vstupu – silnejší vstup = viac skreslenia': 'Input sensitivity – a hotter input = more distortion',
    'Koncové elektrónky ': 'Power tubes ', 'podľa zosilňovača': 'amp default', 'EL34 (britské)': 'EL34 (British)',
    '6L6 (americké)': '6L6 (American)', 'KT88 (veľká rezerva)': 'KT88 (big headroom)', '5-pásmový EQ': '5-band EQ',
    'Svieti, keď ochranný limiter stláča príliš hlasný zvuk': 'Lights up when the safety limiter tames a signal that is too loud',
    'otvorený': 'open', 'zavretý': 'closed', 'stláča −{x} dB': 'reducing −{x} dB',
    'Wah (pedál)': 'Wah (pedal)', 'Pedál': 'Pedal', 'Citliv.': 'Sens', 'Rezon.': 'Reso',
    'Pitch / oktáva': 'Pitch / octave', 'Oktáva dole': 'Octave down', 'Oktáva hore': 'Octave up', 'Obe oktávy': 'Both octaves',
    'Kvinta +7': 'Fifth +7', 'Vlastný posun': 'Custom shift', 'Detune (zdvojenie)': 'Detune (doubling)', ' pt': ' st',
    'Rotačný reproduktor': 'Rotary speaker', 'Nosná': 'Carrier', 'Rýchlosť': 'Speed', 'Killswitch (sekanie)': 'Killswitch (stutter)', 'Otvorené': 'Open',
    'Digitálny': 'Digital', 'Analógový': 'Analog', 'Páskový': 'Tape', 'Reverzný': 'Reverse',
    'Izba': 'Room', 'Sála': 'Hall', 'Pružinový': 'Spring',
    'EL84 (malé britské kombá)': 'EL84 (small British combos)', '6V6 (malé americké kombá)': '6V6 (small American combos)', '6550 (veľká rezerva)': '6550 (big headroom)',
    'Vymazať': 'Clear', '● Nahrávať': '● Record', '▶ Prehrávať': '▶ Play', '● Dohrávať': '● Overdub',
    'Zapni zvuk a nahraj frázu.': 'Turn the sound on and record a phrase.', 'Prázdny – najviac {max} s': 'Empty – up to {max} s',
    'Nahráva… {t} s': 'Recording… {t} s', 'Hrá {t} / {len} s': 'Playing {t} / {len} s', 'Dohráva {t} / {len} s': 'Overdubbing {t} / {len} s',
    'Zastavený ({len} s)': 'Stopped ({len} s)',
    'Tranzistorový čistý zvuk s obrovskou rezervou (v štýle Roland JC-120) – ideálny s chorusom, pri plnom vytočení tvrdo oreže.': 'Solid-state clean tone with huge headroom (in the style of a Roland JC-120) – ideal with chorus, clips hard when fully cranked.',
    'Malé americké kombo 50. rokov (v štýle Fender Tweed Deluxe): vstupná 12AY7, koncové 6V6, skoro sa zahryzne a pekne „dýcha“.': 'A small 1950s American combo (in the style of a Fender Tweed Deluxe): 12AY7 input tube, 6V6 power tubes, breaks up early and “breathes” nicely.',
    'Britské 2x12 kombo s „top boost“ korekciou (v štýle Vox AC30): zvonivé výšky, koncové EL84, ktoré sa skoro prebudia.': 'A British 2x12 combo with a “top boost” tone circuit (in the style of a Vox AC30): chiming highs, EL84 power tubes that wake up early.',
    'Butikový „overdrive special“ (v štýle Dumble ODS): korekcia pred skreslením, hladký, spevavý a dynamický overdrive, 6L6.': 'A boutique “overdrive special” (in the style of a Dumble ODS): tone stack before the distortion, a smooth, singing and dynamic overdrive, 6L6.',
    'Britský „oranžový“ zvuk (v štýle Orange Rockerverb): hutné stredy, chlpaté skreslenie EL34.': 'The British “orange” tone (in the style of an Orange Rockerverb): thick mids, hairy EL34 distortion.',
    'Upravený britský lead (v štýle Friedman BE-100 / „hot-rod“ Marshall): stupeň navyše, tesnejšie basy, EL34.': 'A modded British lead (in the style of a Friedman BE-100 / “hot-rodded” Marshall): an extra gain stage, tighter bass, EL34.',
    'Americký „super lead“ (v štýle Soldano SLO-100): hladký, spevavý kaskádový predzosilňovač, 6L6.': 'An American “super lead” (in the style of a Soldano SLO-100): a smooth, singing cascaded preamp, 6L6.',
    'Moderný americký high-gain (v štýle Peavey 5150): päť kaskádových stupňov, veľmi tesné basy, 6L6.': 'Modern American high-gain (in the style of a Peavey 5150): five cascaded stages, very tight bass, 6L6.',
    'Nemecký high-gain (v štýle Engl / Diezel): tesný, stredový, s veľkým koncovým stupňom 6550.': 'German high-gain (in the style of Engl / Diezel): tight and mid-focused, with a big 6550 power stage.',
    'Čistý americký zvuk s veľkou rezervou (v štýle Fender Blackface), koncové elektrónky 6L6.': 'Clean American tone with lots of headroom (in the style of a Fender Blackface), 6L6 power tubes.',
    'Britský crunch 60. a 70. rokov (v štýle Marshall Plexi), koncové EL34.': 'British crunch of the 60s and 70s (in the style of a Marshall Plexi), EL34 power tubes.',
    'Klasický 80s rock a thrash (v štýle Marshall JCM800 so „studeným“ stupňom), koncové EL34.': 'Classic 80s rock and thrash (in the style of a Marshall JCM800 with a “cold” stage), EL34 power tubes.',
    'Kalifornský lead: tónová korekcia pred skreslením + 5-pásmový EQ (v štýle Mesa/Boogie Mark IIC+), 6L6.': 'Californian lead: tone stack before the distortion + 5-band EQ (in the style of a Mesa/Boogie Mark IIC+), 6L6.',
    'Hutný moderný zvuk, voľnejšie basy a „prepad“ napájania (v štýle Mesa/Boogie Dual Rectifier), 6L6.': 'Thick modern tone, looser bass and power supply “sag” (in the style of a Mesa/Boogie Dual Rectifier), 6L6.',
    'Veľmi vysoký zisk a tesné basy (v štýle moderných high-gain hláv), 6L6.': 'Very high gain and tight bass (in the style of modern high-gain heads), 6L6.',
    // ---- factory presets
    'Metallica – Master of Puppets (štýl)': 'Metallica – Master of Puppets (style)',
    'Predzosilňovač v štýle Mesa/Boogie Mark IIC+ do koncového stupňa s EL34 – viaceré zdroje uvádzajú Mark IIC+ ako predzosilňovač do koncového stupňa Marshall JCM800. V-tvar EQ (hore 80 Hz, dole 750 Hz) je odhad z návodov fanúšikov. Ladenie: E štandard.':
      'A Mesa/Boogie Mark IIC+ style preamp into an EL34 power stage – several sources name the Mark IIC+ as the preamp into a Marshall JCM800 power amp. The V-shaped EQ (80 Hz up, 750 Hz down) is an estimate from fan guides. Tuning: E standard.',
    'Megadeth – 80s thrash (štýl)': 'Megadeth – 80s thrash (style)',
    "Zosilňovač v štýle Marshall JCM800 – JCM800 2203 sa podľa sekundárnych zdrojov spája s prvými albumami, okolo roku 1990 aj koncový zosilňovač VHT. Overdrive pred zosilňovačom tu len sťahuje basy; zdroje ho neuvádzajú.":
      "A Marshall JCM800-style amp – secondary sources link a JCM800 2203 to the first albums, and a VHT power amp around 1990. The overdrive in front of the amp only tightens the lows here; sources don't mention one.",
    'Death – Chuck Schuldiner (štýl)': 'Death – Chuck Schuldiner (style)',
    'Zosilňovač v štýle Marshall JCM800 (na turné v roku 1990 je vidieť JCM800 2210) s overdrive pedálom pred zosilňovačom (pedál je údaj z fanúšikovského zdroja). Ladenie podľa zdrojov E štandard alebo D štandard.':
      'An amp in the style of a Marshall JCM800 (a JCM800 2210 is visible on the 1990 tour) with an overdrive pedal in front of it (the pedal comes from a fan source). Tuning per sources: E standard or D standard.',
    'Death – sólo s chorusom (štýl)': 'Death – solo with chorus (style)',
    'Rovnaký základ ako Death + jemný chorus, delay a reverb na sóla (chorus na sólach uvádzajú fanúšikovské zdroje).': 'The same base as Death + subtle chorus, delay and reverb for solos (fan sources mention chorus on the solos).',
    'Deftones – Around the Fur (štýl)': 'Deftones – Around the Fur (style)',
    'Stephen Carpenter podľa rozhovoru používal predzosilňovač ADA MP-1 a koncový zosilňovač Marshall (EL34). ADA tu nie je presne namodelovaný – je to priblíženie hutného, tmavého zvuku. Neskôr hral na 7- a 8-strunových gitarách v nízkom ladení.':
      'According to an interview, Stephen Carpenter used an ADA MP-1 preamp and a Marshall power amp (EL34). The ADA is not modelled exactly here – it is an approximation of the thick, dark tone. Later he played 7- and 8-string guitars in low tunings.',
    'Deftones – White Pony (štýl)': 'Deftones – White Pony (style)',
    'Zdroje uvádzajú Mesa/Boogie Dual Rectifier, ale priamo od kapely som to potvrdené nenašiel – ber to ako odhad. White Pony je nahratý na 7-strunovej gitare.': 'Sources name a Mesa/Boogie Dual Rectifier, but it is not confirmed directly by the band – treat it as an estimate. White Pony was recorded on a 7-string guitar.',
    'Deftones – čisté s chorusom (štýl)': 'Deftones – clean with chorus (style)',
    'Všeobecný štartovací bod pre atmosférické čisté pasáže: čistý zosilňovač, chorus, delay a priestor.': 'A general starting point for atmospheric clean parts: clean amp, chorus, delay and space.',
    'Moderný metal (tesný)': 'Modern metal (tight)',
    'Všeobecný moderný metal: overdrive ako „tightener“ (drive 0, level hore) pred zosilňovačom s vysokým ziskom.': 'General modern metal: an overdrive as a “tightener” (drive 0, level up) in front of a high-gain amp.',
    'Čistý (Clean)': 'Clean', 'Čistý americký zvuk s jemným kompresorom, chorusom a priestorom.': 'Clean American tone with a gentle compressor, chorus and space.',
    'Britský crunch, overdrive na jemné dotlačenie.': 'British crunch, overdrive for a gentle push.',
    'Britský zosilňovač vytočený do klasického rockového skreslenia.': 'A British amp cranked into classic rock distortion.',
    'Lead sólo': 'Lead solo', 'Spevavé sólo: Mark-štýl s mierne vyzdvihnutými stredmi, delay a reverb.': 'A singing solo: Mark style with slightly boosted mids, delay and reverb.',
    'Čistý zvuk do veľkého priestoru: ping-pong delay a dlhý reverb.': 'Clean tone into a big space: ping-pong delay and a long reverb.',
    'Fuzz pedál do britského zosilňovača a phaser.': 'A fuzz pedal into a British amp and a phaser.',
    'Rock a blues – štýly (priblíženia)': 'Rock & blues – styles (approximations)',
    'Queen – Brian May (štýl)': 'Queen – Brian May (style)',
    'Zosilňovač v štýle Vox AC30 s treble boosterom pred ním – Brian May podľa mnohých zdrojov hrá na AC30 s boosterom v štýle Rangemaster (a s vlastnou gitarou Red Special). Delay je priblíženie.':
      'An amp in the style of a Vox AC30 with a treble booster in front of it – according to many sources Brian May plays AC30s with a Rangemaster-style booster (and his own Red Special guitar). The delay is an approximation.',
    'Hendrix – fuzz a vibe (štýl)': 'Hendrix – fuzz and vibe (style)',
    'Fuzz pedál, „vibe“ efekt a britský zosilňovač – Jimi Hendrix ich podľa zdrojov kombinoval (Fuzz Face, Uni-Vibe, Marshall), napríklad na Band of Gypsys. Nastavenia sú odhad.':
      'A fuzz pedal, a “vibe” effect and a British amp – according to sources Jimi Hendrix combined them (Fuzz Face, Uni-Vibe, Marshall), for example on Band of Gypsys. The settings are an estimate.',
    'Pink Floyd – Gilmour sólo (štýl)': 'Pink Floyd – Gilmour solo (style)',
    'Fuzz so sustainom (v štýle Big Muff) do čistého zosilňovača s veľkou rezervou, delay a sála – David Gilmour podľa zdrojov používal Big Muff a zosilňovače Hiwatt; Hiwatt tu nie je, je to priblíženie.':
      'A sustaining fuzz (in the style of a Big Muff) into a clean amp with lots of headroom, delay and a hall – according to sources David Gilmour used a Big Muff and Hiwatt amps; there is no Hiwatt here, so this is an approximation.',
    'Van Halen – brown sound (štýl)': 'Van Halen – brown sound (style)',
    'Britský zosilňovač vytočený naplno, jemný phaser a páskový delay – Eddie Van Halen podľa zdrojov hral na Marshall Super Lead (napätie stiahnuté variakom), s phaserom MXR a Echoplexom. Priblíženie.':
      'A British amp fully cranked, a subtle phaser and a tape delay – according to sources Eddie Van Halen played a Marshall Super Lead (voltage lowered with a variac) with an MXR phaser and an Echoplex. An approximation.',
    'Malé tweed kombo vytočené do crunchu – hrá podľa sily úderu: jemne čisto, naplno sa zahryzne. Neil Young podľa zdrojov roky hrá na Fender Deluxe z 50. rokov.':
      'A small tweed combo cranked into crunch – it follows your picking: soft is clean, hard makes it bite. According to sources Neil Young has played a 1950s Fender Deluxe for decades.',
    'Moderný high-gain v štýle Peavey 5150 s overdrive pedálom ako „tightenerom“ – bežná zostava v metale od 90. rokov.':
      'Modern high-gain in the style of a Peavey 5150 with an overdrive pedal as a “tightener” – a common metal rig since the 90s.',
    'German HG – rytmus': 'German HG – rhythm',
    'Tesný, stredový nemecký high-gain (v štýle Engl / Diezel) na rytmické riffy.': 'Tight, mid-focused German high-gain (in the style of Engl / Diezel) for rhythm riffs.',
    'Super Lead sólo': 'Super Lead solo', 'Spevavé, hladké sólo v štýle Soldano SLO-100 s delayom a sálou.': 'A singing, smooth solo in the style of a Soldano SLO-100 with delay and a hall.',
    'Boutique OD sólo': 'Boutique OD solo',
    'Hladký, spevavý overdrive v štýle Dumble ODS – dynamický lead, ktorý sa vyčistí ubraním hlasitosti na gitare.':
      'A smooth, singing overdrive in the style of a Dumble ODS – a dynamic lead that cleans up when you roll back the guitar volume.',
    'Jazz čistý (chorus)': 'Jazz clean (chorus)',
    'Tranzistorový čistý zvuk so stereo chorusom – klasická kombinácia na jazz, funk a čisté arpeggiá.': 'Solid-state clean tone with stereo chorus – the classic combination for jazz, funk and clean arpeggios.',
    'Auto-wah, ktorý reaguje na silu úderu, kompresor a čistý zosilňovač – na funkové „čikanie“.': 'An auto-wah that follows your picking, a compressor and a clean amp – for funky “chicken scratch” rhythm.',
    'Surf (pružinový reverb)': 'Surf (spring reverb)',
    'Čistý americký zosilňovač s výrazným pružinovým reverbom a tremolom – surf rock používal Fender zosilňovače a samostatné pružinové reverb jednotky.':
      'A clean American amp with a pronounced spring reverb and tremolo – surf rock used Fender amps and separate spring reverb units.',
    'Rotačný reproduktor – blues': 'Rotary speaker – blues',
    'Crunch cez rotačný reproduktor: tempo (Rate) okolo 0,8 Hz je pomalý chorál, okolo 6 Hz rýchle tremolo.': 'Crunch through a rotary speaker: a rate around 0.8 Hz is the slow “chorale”, around 6 Hz the fast tremolo.',
    'Shoegaze stena (shimmer)': 'Shoegaze wall (shimmer)',
    'Hustá stena zvuku: sustain fuzz, chorus a shimmer reverb, ktorý pridáva oktávu navrchu.': 'A dense wall of sound: sustain fuzz, chorus and a shimmer reverb that adds an octave on top.',
    'Oktávový fuzz – sólo': 'Octave fuzz – solo',
    'Oktávový fuzz pridáva tón o oktávu vyššie – najlepšie znie na vyšších polohách bližšie k telu gitary.': 'An octave fuzz adds a tone an octave higher – it sounds best higher up the neck, closer to the guitar body.',
    'Oktáva dole (basa)': 'Octave down (bass)',
    'Oktáva dole primiešaná k gitare – hrubý zvuk ako gitara s basou naraz.': 'An octave down blended with the guitar – a fat sound, like guitar and bass at once.',
    // ---- cabinet & microphones
    'Reprobox': 'Cabinet', 'Režim': 'Mode', 'Simulácia s mikrofónmi': 'Simulation with microphones',
    'Vlastný IR súbor (.wav)': 'Your own IR file (.wav)', 'Vypnutý (priamy signál)': 'Off (direct signal)',
    'Box': 'Cabinet', 'Reproduktory': 'Speakers', 'Klikni na reproduktor, na ktorý má mieriť vybraný mikrofón.': 'Click the speaker the selected microphone should point at.',
    'Poloha mikrofónu': 'Microphone position', 'Stred': 'Center', 'Okraj capu': 'Cap edge', 'Kužeľ': 'Cone', 'Okraj': 'Edge', 'Mimo': 'Off speaker',
    'Mikrofón A': 'Mic A', 'Mikrofón B': 'Mic B', 'zap.': 'on', 'vyp.': 'off', 'zapnutý': 'on', 'Typ mikrofónu': 'Microphone type',
    'Spredu': 'Front', 'Zozadu': 'Back', 'Odstup': 'Distance', 'Vzdialenosť mikrofónu od mriežky': 'Distance from the grille',
    'Náklon': 'Tilt', 'Náklon mikrofónu smerom do stredu reproduktora': 'Tilt toward the center of the speaker', 'Úroveň': 'Level',
    'otočiť fázu': 'invert phase', 'malá': 'small', 'stredná': 'medium', 'veľká': 'large', 'Veľkosť miestnosti': 'Room size',
    'Mikrofón v miestnosti pridá priestor a „vzduch“.': 'A room mic adds space and “air”.', 'zarovnať fázu mikrofónov A a B': 'align the phase of mics A and B',
    'Frekvenčná odozva': 'Frequency response', 'Odstráni hlboké basy (metal: 80–100 Hz)': 'Removes deep bass (metal: 80–100 Hz)',
    'Odstráni ostré výšky (metal: 8–10 kHz)': 'Removes harsh treble (metal: 8–10 kHz)', 'IR hlas.': 'IR level',
    'Hlasitosť vlastného IR súboru': 'Level of your own IR file', 'Načítať IR súbor…': 'Load IR file…',
    'IR „{name}“ načítaný.': 'IR “{name}” loaded.', 'IR sa nepodarilo načítať: {err}': 'Could not load the IR: {err}',
    'IR súbor: {name}': 'IR file: {name}', 'Najprv načítaj IR súbor (.wav)': 'Load an IR file (.wav) first', 'Vlastný IR súbor nie je načítaný': 'No IR file loaded',
    'Room mikrofón: {d} m od boxu': 'Room mic: {d} m from the cabinet', 'Room mikrofón stojí v miestnosti pred boxom.': 'The room mic stands in the room in front of the cabinet.',
    'Mikrofón je ZA boxom (zozadu)': 'The mic is BEHIND the cabinet', 'Mikrofón je vypnutý': 'The mic is off',
    'stred (dust cap) – najjasnejší': 'center (dust cap) – brightest', 'okraj dust capu – vyvážený': 'dust cap edge – balanced',
    'kužeľ – tmavší, plnší': 'cone – darker, fuller', 'okraj kužeľa – tmavý': 'cone edge – dark', 'mimo reproduktora – veľmi tmavý': 'off the speaker – very dark',
    'hore': 'up', 'dole': 'down', 'vpravo': 'right', 'vľavo': 'left', 'spredu': 'front', 'zozadu': 'back',
    '{spk} reproduktor • {where}{dir} • {x} / {y} cm od stredu • {side} {dist} cm': '{spk} speaker • {where}{dir} • {x} / {y} cm from center • {side} {dist} cm',
    'ľavý horný': 'top left', 'pravý horný': 'top right', 'ľavý dolný': 'bottom left', 'pravý dolný': 'bottom right', 'ľavý': 'left', 'pravý': 'right', 'reproduktor': 'single',
    '4x12 uzavretý': '4x12 closed', '2x12 uzavretý': '2x12 closed', '2x12 otvorený (combo)': '2x12 open (combo)', '1x12 combo otvorený': '1x12 open combo',
    'V30 štýl – agresívne stredy': 'V30 style – aggressive mids', 'Greenback štýl – teplý vintage': 'Greenback style – warm vintage',
    'T75 štýl – vyhĺbené stredy, ostré výšky': 'T75 style – scooped mids, sharp highs', 'Jensen štýl – americký čistý, iskrivý': 'Jensen style – American clean, sparkly',
    'Alnico Blue štýl – zvonivý, jasný': 'Alnico Blue style – chiming, bright', 'Creamback štýl – plný, hladký': 'Creamback style – full, smooth',
    'Dynamický (57)': 'Dynamic (57)', 'Dynamický (421)': 'Dynamic (421)', 'Páskový (ribbon)': 'Ribbon', 'Kondenzátorový': 'Condenser',
    // ---- status messages (browser)
    'Chyba simulácie reproboxu: {err}': 'Cabinet simulation error: {err}', 'Spúšťam…': 'Starting…',
    'Tento prehliadač nepodporuje AudioWorklet. Použi aktuálny Chrome alebo Edge.': 'This browser does not support AudioWorklet. Use a current Chrome or Edge.',
    'Prehliadač nedovolil prístup k vstupu zvuku. Otvor súbor v Chrome alebo Edge.': 'The browser did not allow access to audio input. Open the file in Chrome or Edge.',
    'Uložený IR súbor sa nepodarilo načítať.': 'Could not load the saved IR file.', 'vstup': 'input',
    'Beží • {input} • {rate} Hz. Brnkni a sleduj pruh Vstup.': 'Running • {input} • {rate} Hz. Strum and watch the Input meter.',
    'Prístup k vstupu bol zamietnutý. Klikni na ikonu zámku/kamery vedľa adresy a povoľ mikrofón, potom skús znova.': 'Access to the input was denied. Click the lock/camera icon next to the address, allow the microphone and try again.',
    'Nenašiel som žiadny vstup zvuku. Pripoj zvukovku (alebo mikrofón) a skús znova.': 'No audio input found. Connect a sound card (or microphone) and try again.',
    'Chyba: {msg}': 'Error: {msg}', 'Vypnuté.': 'Off.', 'Vstup zmenený.': 'Input changed.',
    'Vstup sa nepodarilo otvoriť: {err}': 'Could not open the input: {err}', 'Výstup sa nepodarilo zmeniť: {err}': 'Could not change the output: {err}',
    'Predvoľby sa nepodarilo uložiť (prehliadač nepovolil úložisko).': 'Could not save presets (the browser blocked storage).',
    'Názov predvoľby:': 'Preset name:', 'Môj zvuk': 'My sound', 'Uložené do „{name}“.': 'Saved to “{name}”.',
    'Zmazať predvoľbu „{name}“?': 'Delete the preset “{name}”?', 'v súbore nie sú žiadne predvoľby': 'the file contains no presets',
    'Importované predvoľby: {n}.': 'Imported presets: {n}.', 'Import zlyhal: {err}': 'Import failed: {err}',
    // ---- status messages (sound engine: Vitrium app / Vitrium Live)
    'oneskorenie podľa ovládača': 'latency reported by the driver', 'odhad': 'estimate',
    '{name} • {api} • buffer {frames} • {how} vrátane 1 buffra na výpočet': '{name} • {api} • buffer {frames} • {how} incl. 1 buffer for processing',
    ' • procesor {cpu} % • výpadky {x}': ' • CPU {cpu} % • dropouts {x}',
    '{name} je pripravený: vyber ovládač a zvukovku, potom klikni na Zapnúť.': '{name} is ready: pick a driver and sound card, then click Power on.',
    ' Tip: s ovládačom ASIO4ALL (zadarmo) bude oneskorenie ešte menšie – pozri Návod.': ' Tip: with the free ASIO4ALL driver the latency gets even lower – see Help.',
    '{name} nenašiel žiadnu zvukovku.': '{name} found no sound card.', 'Zvuk sa zastavil: {reason}': 'Sound stopped: {reason}',
    'Zvukový engine Vitrium neodpovedá – zatvor Vitrium a otvor ho znova.': 'The Vitrium sound engine does not respond – close Vitrium and open it again.',
    'Nedá sa spojiť s programom Vitrium Live. Beží jeho okno? (spusti „Vitrium Live.cmd“)': 'Cannot connect to Vitrium Live. Is its window running? (start “Vitrium Live.cmd”)',
    'Spojenie so zvukovým enginom sa prerušilo – skúšam sa znova pripojiť…': 'Lost the connection to the sound engine – reconnecting…',
    'Spojenie s Vitrium Live sa prerušilo – beží ešte jeho okno? Skúšam sa znova pripojiť…': 'Lost the connection to Vitrium Live – is its window still running? Reconnecting…',
    'IR súbor sa nepodarilo načítať: {err}': 'Could not load the IR file: {err}',
    '{name} • {api} • {dev} • {rate} Hz • buffer {frames} ({ms} ms). Brnkni a sleduj pruh Vstup.': '{name} • {api} • {dev} • {rate} Hz • buffer {frames} ({ms} ms). Strum and watch the Input meter.',
    'Zvukový engine ešte nie je pripravený – skús to o chvíľu znova.': 'The sound engine is not ready yet – try again in a moment.',
    'Vitrium Live nebeží – spusti „Vitrium Live.cmd“ a otvor stránku, ktorú otvorí.': 'Vitrium Live is not running – start “Vitrium Live.cmd” and use the page it opens.',
    'Spúšťam zvuk…': 'Starting the sound…', 'neznáma chyba': 'unknown error', 'Pripájam sa k zvukovému enginu…': 'Connecting to the sound engine…',
    'Zariadenie „{name}“ teraz nie je pripojené – skontroluj Vstup a Výstup.': 'The device “{name}” is not connected now – check Input and Output.',
    'Zvukovka sa odmlčala{reason} – čakám, kým bude znova k dispozícii, zvuk sa obnoví sám.': 'The sound card went quiet{reason} – waiting for it to come back, the sound will resume by itself.',
    'Vitrium Direct (bez ASIO)': 'Vitrium Direct (no ASIO)', 'najkratší (3 ms)': 'shortest (3 ms)',
    ' Zvukovky má teraz Vitrium len pre seba – iné programy ich počas hrania nepočujú.': ' Vitrium now has the sound cards to itself – other programs cannot hear them while you play.',
    'Nastaviť vstup': 'Set input', 'Zmeria šum a tvoj najsilnejší úder, potom nastaví vstup a noise gate (a ak zvukovka orezáva, stíši mikrofón vo Windows)': 'Measures the noise and your hardest strum, then sets the input level and the noise gate (and turns the Windows microphone level down if the sound card clips)',
    'Najprv zapni zvuk (Zapnúť), potom nastav vstup.': 'Turn the sound on first (Power on), then set the input.',
    '1/2: Nehraj a stlm struny dlaňou – meriam šum…': '1/2: Do not play, mute the strings with your hand – measuring the noise…',
    '2/2: Teraz brnkaj naplno – tak silno, ako najsilnejšie hráš… (5 s)': '2/2: Now strum hard – as hard as you ever play… (5 s)',
    'Zvukovka orezávala – stíšil som mikrofón vo Windows na {db} dB. Ešte raz…': 'The sound card was clipping – I turned the Windows microphone level down to {db} dB. Once more…',
    'Nepočul som gitaru – skontroluj Vstup a Kanál hore a skús znova.': 'I did not hear the guitar – check Input and Channel at the top and try again.',
    'Hotovo: šum {n} dB, najsilnejší úder {p} dB → Vstup {g} dB, noise gate {t} dB.': 'Done: noise {n} dB, hardest strum {p} dB → Input {g} dB, noise gate {t} dB.',
    ' Mikrofón vo Windows som stíšil o {d} dB (platí aj pre iné programy).': ' I turned the Windows microphone level down by {d} dB (this applies to other programs too).',
    ' Zvukovka stále orezáva: vo Windows stíš mikrofón a vypni „zosilnenie mikrofónu“ (Nastavenia → Zvuk → vstup).': ' The sound card still clips: turn the microphone down in Windows and switch off “microphone boost” (Settings → Sound → input).',
    'Nastavenia': 'Settings', 'Hotovo': 'Done', 'Zvuk': 'Sound', 'Gitara': 'Guitar', 'Aplikácia': 'App', 'O programe': 'About',
    'Vitrium Direct má najmenšie oneskorenie a nič netreba inštalovať': 'Vitrium Direct has the lowest latency and needs nothing installed',
    'Zmeria šum a tvoj najsilnejší úder, potom nastaví vstup a noise gate (a ak zvukovka orezáva, stíši mikrofón vo Windows).': 'Measures the noise and your hardest strum, then sets the input level and the noise gate (and turns the Windows microphone level down if the sound card clips).',
    'Úroveň mikrofónu vo Windows': 'Windows microphone level', 'Počas hrania nenechať počítač zaspať': 'Keep the PC awake while playing',
    'Farebné pozadie podľa zosilňovača': 'Background colour follows the amp', 'Veľkosť rozhrania': 'Interface size',
    'Beží: odozva ~{ms} ms • procesor {cpu} % • výpadky {x}': 'Running: latency ~{ms} ms • CPU {cpu} % • dropouts {x}',
    'Vyber, kam máš zapojenú gitaru (Vstup) a slúchadlá (Výstup).': 'Choose where your guitar (Input) and headphones (Output) are plugged in.',
    'V prehliadači sa zvukovka vyberá pri zapnutí zvuku; najmenšie oneskorenie má aplikácia Vitrium.': 'In the browser the sound card is chosen when you turn the sound on; the Vitrium app has the lowest latency.',
    about: 'Vitrium – guitar amp & effects. Runs entirely on your computer, nothing is sent to the internet. Open source (MIT license). Fonts Instrument Serif and Instrument Sans (SIL Open Font License).',
    'Nahrávať': 'Record', 'Zastaviť nahrávanie': 'Stop recording', 'Nahrá to, čo počuješ, do súboru WAV': 'Records what you hear to a WAV file',
    'Nahrávka uložená: {name} ({t})': 'Recording saved: {name} ({t})', 'Ukázať v priečinku': 'Show in folder', 'Nahrávanie': 'Recording',
    'Otvoriť priečinok s nahrávkami': 'Open the recordings folder', 'Nahrávky (WAV, 24 bit) sa ukladajú do: {dir}': 'Recordings (WAV, 24-bit) are saved to: {dir}',
    'V prehliadači sa nahrávka po zastavení stiahne ako súbor WAV.': 'In the browser the recording downloads as a WAV file when you stop it.',
    'Najprv zapni zvuk – nahráva sa to, čo počuješ.': 'Turn the sound on first – it records what you hear.',
    'Premenovať': 'Rename', 'Zrušiť': 'Cancel', 'Uložiť ako novú predvoľbu': 'Save as a new preset',
    'Daj jej vlastný názov – vlastných predvolieb môžeš mať koľko chceš.': 'Give it your own name – you can have as many of your own presets as you like.',
    'Môj zvuk {n}': 'My sound {n}', 'Prepísať predvoľbu?': 'Overwrite the preset?', 'Prepísať': 'Overwrite',
    'Predvoľba „{name}“ už existuje. Prepísať ju týmto zvukom?': 'The preset “{name}” already exists. Overwrite it with this sound?',
    'Premenovať predvoľbu': 'Rename the preset', 'Zmazať predvoľbu?': 'Delete the preset?', '„{name}“ sa natrvalo zmaže.': '“{name}” will be deleted for good.',
    'Základ': 'Basics', 'Heavy a power metal': 'Heavy & power metal', 'Black, death a doom metal': 'Black, death & doom metal',
    'Moderný a nu metal': 'Modern & nu metal', 'Rock a blues': 'Rock & blues', 'Grunge, alternatíva a indie': 'Grunge, alternative & indie',
    'Čisté a ambient': 'Clean & ambient', 'Sóla a špeciálne': 'Leads & special',
    // ---- factory presets added for the public release
    "Prázdny – všetko vypnuté": "Empty – everything off",
    "Čistý štart: všetky pedále a efekty vypnuté, neutrálny čistý zosilňovač a reprobox. Odtiaľto si poskladaj vlastný zvuk a ulož ho cez „Uložiť ako…“.":
      "A clean start: every pedal and effect off, a neutral clean amp and cabinet. Build your own sound from here and keep it with “Save as…”.",
    "Slayer – Reign in Blood (štýl)": "Slayer – Reign in Blood (style)",
    "Slayer nahrali Reign in Blood na zosilňovačoch Marshall JCM800 2203 s reproboxmi Marshall 4x12, bez veľa ďalšej aparatúry (jeden zdroj spomína ekvalizér Boss na stredy). Tu JCM800 vytočený naplno so stredmi posunutými ekvalizérom – rýchle, ostré a suché. Overdrive pedál zdroje nepotvrdzujú, preto tu nie je.":
      "Slayer recorded Reign in Blood on Marshall JCM800 2203 heads into Marshall 4x12 cabinets with little other gear (one source mentions a Boss EQ for the mids). Here a JCM800 turned up full with the mids pushed by an EQ – fast, sharp and dry. Sources don't confirm an overdrive pedal, so there is none.",
    "Metallica – …And Justice for All (štýl)": "Metallica – …And Justice for All (style)",
    "James Hetfield hral na Mesa/Boogie Mark IIC+; zdroje opisujú grafický ekvalizér so stredmi (okolo 750 Hz) stiahnutými takmer na minimum. Suchý, tesný zvuk s vyhĺbenými stredmi.":
      "James Hetfield played a Mesa/Boogie Mark IIC+; sources describe the graphic EQ with the mids (around 750 Hz) pulled almost all the way down. A dry, tight sound with scooped mids.",
    "Metallica – Black Album (štýl)": "Metallica – Black Album (style)",
    "Hetfield v rozhovore z roku 1991 hovorí o tom istom Mesa/Boogie Mark II ako na predošlých albumoch, zmiešanom s upraveným Marshallom; producent Bob Rock pridal stredy a nahral tri gitarové stopy (vľavo, vpravo, v strede). Väčšina skladieb je v E štandard (Sad But True v D).":
      "In a 1991 interview Hetfield talks about the same Mesa/Boogie Mark II as on the previous albums, blended with a modified Marshall; producer Bob Rock added mids and recorded three guitar tracks (left, right, centre). Most songs are in E standard (Sad But True in D).",
    "Megadeth – Rust in Peace (štýl)": "Megadeth – Rust in Peace (style)",
    "Pri Rust in Peace zdroje uvádzajú predzosilňovač Hafler Triple Giant (návrh Reinholda Bognera) s koncovými zosilňovačmi VHT a v štúdiu aj Soldano SLO-100. Tu priblíženie upraveným britským zosilňovačom: spevavý, stredový a presný thrash.":
      "For Rust in Peace sources list a Hafler Triple Giant preamp (designed by Reinhold Bogner) with VHT power amps, plus a Soldano SLO-100 in the studio. Here an approximation with a hot-rodded British amp: singing, mid-heavy and precise thrash.",
    "Anthrax – Among the Living (štýl)": "Anthrax – Among the Living (style)",
    "Scott Ian nahral Among the Living na Marshalli JCM800 z roku 1982 s pedálom TC Electronic Booster ako boostom (gitary so snímačom Seymour Duncan JB). Tu JCM800 s boostom, tesné basy a výrazné stredy.":
      "Scott Ian recorded Among the Living on a 1982 Marshall JCM800 with a TC Electronic Booster pedal as a boost (guitars with a Seymour Duncan JB pickup). Here a JCM800 with a boost, tight lows and strong mids.",
    "Exodus – Bonded by Blood (štýl)": "Exodus – Bonded by Blood (style)",
    "Gary Holt: pred nahrávaním Bonded by Blood sa mu pokazil Marshall, tak hral na hlave Hiwatt s dvoma pedálmi Boss Super Overdrive (level naplno, drive na nule); neskôr v 80. rokoch JCM800 so Super Overdrive. Tu zosilňovač s veľkou rezervou, ktorý tlačí silný overdrive.":
      "Gary Holt: his Marshall broke before the Bonded by Blood sessions, so he used a Hiwatt head with two Boss Super Overdrive pedals (level full, drive at zero); later in the 80s a JCM800 with a Super Overdrive. Here an amp with lots of headroom pushed by a strong overdrive.",
    "Kreator / Sodom – nemecký thrash (štýl)": "Kreator / Sodom – German thrash (style)",
    "Surový, ostrý a rýchly teutónsky thrash. Aparatúra Kreatoru z 80. rokov nie je zdokumentovaná; Mille Petrozza dnes hrá na vlastnom podpisovom zosilňovači ENGL (Extreme Aggression). Tu nemecký high-gain s ostrými výškami – priblíženie.":
      "Raw, sharp and fast Teutonic thrash. Kreator's 80s gear is not documented; today Mille Petrozza plays his own ENGL signature amp (Extreme Aggression). Here a German high-gain amp with sharp highs – an approximation.",
    "Sepultura – Arise (štýl)": "Sepultura – Arise (style)",
    "Hutný, tmavší brazílsky thrash s nádychom death metalu. Arise nahrali v štúdiu Morrisound (Tampa) s producentom Scottom Burnsom; presná aparatúra nie je zdokumentovaná, takže je to priblíženie.":
      "Heavy, darker Brazilian thrash with a touch of death metal. Arise was recorded at Morrisound (Tampa) with producer Scott Burns; the exact gear is not documented, so this is an approximation.",
    "Pantera – Cowboys from Hell (štýl)": "Pantera – Cowboys from Hell (style)",
    "Dimebag Darrell hral na tranzistorových zosilňovačoch Randall. Pred zosilňovač dával ekvalizér MXR nastavený do „oblúka“ so stredmi vyzdvihnutými okolo 800 Hz (nie do „V“) a ekvalizér Furman stredy zas širšie sťahoval. Tu overdrive bez skreslenia ako stredový „oblúk“ pred zosilňovačom so stiahnutými stredmi a tvrdou bránou.":
      "Dimebag Darrell played Randall solid-state amps. In front of the amp he ran an MXR EQ set to a 'hump' with the mids raised around 800 Hz (not a V), while a Furman EQ cut a wider mid band. Here an overdrive with no gain as the mid hump in front of an amp with lowered mids, and a hard gate.",
    "Black Sabbath – Iommi (štýl)": "Black Sabbath – Iommi (style)",
    "Tony Iommi hral na zosilňovačoch Laney Supergroup vytočených naplno s upraveným treble boosterom Dallas Rangemaster, ktorý bol stále zapnutý. Tu britský crunch s boosterom: tmavý, hrubý zvuk zrodu heavy a doom metalu.":
      "Tony Iommi played Laney Supergroup amps turned up full with a modified Dallas Rangemaster treble booster that was always on. Here a British crunch with a booster: the dark, thick sound heavy and doom metal were born from.",
    "Judas Priest – British Steel (štýl)": "Judas Priest – British Steel (style)",
    "Glenn Tipton o British Steel: hral na Gibson SG cez Marshallové stacky postavené v obývačke sídla Tittenhurst Park, kde sa nahrávalo. Stredy vpredu, ostrý attack, dvojité gitary.":
      "Glenn Tipton on British Steel: he played a Gibson SG through Marshall stacks set up in the living room of Tittenhurst Park, where it was recorded. Mids up front, a sharp attack, doubled guitars.",
    "Iron Maiden – NWOBHM (štýl)": "Iron Maiden – NWOBHM (style)",
    "Iron Maiden hrali v 80. rokoch podľa fanúšikovského prieskumu poznámok k albumom na 50-wattových Marshalloch; pedále nie sú isté. Stredný zisk, veľa stredov, dvojité melódie a jemný delay.":
      "According to fan research of the album notes, Iron Maiden played 50-watt Marshalls in the 80s; the pedals are uncertain. Medium gain, plenty of mids, twin melodies and a subtle delay.",
    "Ozzy – Randy Rhoads (štýl)": "Ozzy – Randy Rhoads (style)",
    "Na Blizzard of Ozz hral Randy Rhoads na požičanom, neupravenom Marshalli 1959 Super Lead s miernym skreslením a rovným EQ; skreslenie dotváral takmer stále zapnutý MXR Distortion+ a 10-pásmový ekvalizér MXR so zdvihom okolo 500 Hz. Upravený biely Marshall prišiel až neskôr.":
      "On Blizzard of Ozz Randy Rhoads played a rented, stock Marshall 1959 Super Lead with mild overdrive and a flat EQ; the distortion came from an MXR Distortion+ that was almost always on and an MXR 10-band EQ with a boost around 500 Hz. The modified white Marshall came later.",
    "Dio / Rainbow – klasický heavy (štýl)": "Dio / Rainbow – classic heavy (style)",
    "Ritchie Blackmore hral v Rainbow cez silne upravený Marshall Major (200 W) a od roku 1974 cez magnetofón Aiwa ako predzosilňovač a echo (v Rainbow s ozvenou okolo 2/3 sekundy). Tu britský crunch s boostom, echo a plate reverb.":
      "In Rainbow Ritchie Blackmore played through a heavily modified Marshall Major (200 W) and, from 1974, an Aiwa tape recorder as preamp and echo (in Rainbow with an echo of about 2/3 of a second). Here a British crunch with a boost, echo and a plate reverb.",
    "Motörhead – rock'n'roll (štýl)": "Motörhead – rock'n'roll (style)",
    "Fast Eddie Clarke hral na Stratocasteri cez Marshall (sám opisuje 100-wattový JCM800 s master volume). Surový Marshall vytočený naplno, veľa stredov a žiadne efekty – špinavý, rýchly rock'n'roll.":
      "Fast Eddie Clarke played a Stratocaster through a Marshall (he describes a 100-watt master-volume JCM800). A raw Marshall turned up full, plenty of mids and no effects – dirty, fast rock'n'roll.",
    "Helloween / Blind Guardian – power metal (štýl)": "Helloween / Blind Guardian – power metal (style)",
    "Klasický európsky power metal: plný, stredový high-gain na rýchle riffy aj melódie, dvojité gitary a delay. Aparatúra Helloween na Keeper of the Seven Keys nie je zdokumentovaná; Marcus Siepen z Blind Guardian uvádza na svojej stránke Mesa/Boogie Triple Rectifier.":
      "Classic European power metal: full, mid-heavy high gain for fast riffs and melodies, doubled guitars and delay. Helloween's gear on Keeper of the Seven Keys is not documented; Marcus Siepen of Blind Guardian lists a Mesa/Boogie Triple Rectifier on his website.",
    "Power metal – sólo (štýl)": "Power metal – lead (style)",
    "Spevavé, hladké sólo s dlhým sustainom, stereo delayom a sálou – na rýchle shred pasáže aj melódie.":
      "A singing, smooth lead with long sustain, a stereo delay and a hall – for fast shred passages and melodies.",
    "Sabaton – moderný power metal (štýl)": "Sabaton – modern power metal (style)",
    "Sabaton hrajú na digitálnych modeloch (Kemper, Chris Rörland neskôr Quad Cortex) a 7-strunových gitarách Jackson, takže jeden konkrétny zosilňovač neexistuje. Tesný, mohutný moderný power metal s dvojitými gitarami – priblíženie nemeckým high-gainom.":
      "Sabaton play digital modellers (Kemper, later a Quad Cortex for Chris Rörland) and 7-string Jacksons, so there is no single amp. Tight, massive modern power metal with doubled guitars – approximated with a German high-gain amp.",
    "DragonForce – shred (štýl)": "DragonForce – shred (style)",
    "Rýchle shred sóla: veľa zisku a sustainu, ostrejšie výšky, stereo delay a veľká sála. Aparatúra z obdobia Inhuman Rampage nie je zdokumentovaná – všeobecné priblíženie.":
      "Fast shred solos: lots of gain and sustain, sharper highs, stereo delay and a big hall. The gear from the Inhuman Rampage era is not documented – a general approximation.",
    "Black metal – nórsky 90s (štýl)": "Black metal – 90s Norway (style)",
    "Tenký, bzučivý a ostrý zvuk raného nórskeho black metalu (Darkthrone, Mayhem, Immortal) s veľkou sálou na tremolo picking. Aparatúry kapiel sú málo zdokumentované – je to všeobecné priblíženie.":
      "The thin, buzzing and sharp sound of early Norwegian black metal (Darkthrone, Mayhem, Immortal) with a big hall for tremolo picking. The bands’ gear is poorly documented – a general approximation.",
    "Burzum – Filosofem (štýl)": "Burzum – Filosofem (style)",
    "Podľa často citovaných rozhovorov boli gitary nahraté cez fuzz pedál a zosilňovač z hi-fi zostavy – tu sustain fuzz do čistého tranzistorového zosilňovača: tmavý, bzučivý závoj.":
      "According to often-quoted interviews the guitars were recorded through a fuzz pedal and a hi-fi stereo amp – here a sustain fuzz into a clean solid-state amp: a dark, buzzing veil.",
    "Emperor – symfonický black (štýl)": "Emperor – symphonic black (style)",
    "Hustá, hutnejšia stena high-gainu pre symfonický black metal s dlhou sálou. In the Nightside Eclipse nahrali v roku 1993 v Grieghallen v Bergene s Pyttenom; aparatúra nie je zdokumentovaná – priblíženie.":
      "A dense, heavier wall of high gain for symphonic black metal with a long hall. In the Nightside Eclipse was recorded in 1993 at Grieghallen in Bergen with Pytten; the gear is not documented – an approximation.",
    "Atmosférický black metal (štýl)": "Atmospheric black metal (style)",
    "Zvuk ako „stena hmly“ na dlhé tremolo pasáže: high-gain, delay a veľmi dlhá sála (Wolves in the Throne Room, Agalloch). Všeobecné priblíženie.":
      "A “wall of fog” for long tremolo passages: high gain, delay and a very long hall (Wolves in the Throne Room, Agalloch). A general approximation.",
    "Behemoth – blackened death (štýl)": "Behemoth – blackened death (style)",
    "Nergal hrá naživo na Peavey 6505+ (predtým Mesa/Boogie a Bogner Uberschall; Uberschall použil aj na albume z roku 2018). Tu high-gain v štýle 5150/6505 s boostom, vyhĺbené stredy a tvrdá brána.":
      "Nergal plays a Peavey 6505+ live (before that Mesa/Boogie and a Bogner Uberschall, which he also used on the 2018 album). Here a 5150/6505-style high-gain amp with a boost, scooped mids and a hard gate.",
    "Švédsky death – HM-2 „motorová píla“ (štýl)": "Swedish death – HM-2 “chainsaw” (style)",
    "Entombed nahrali Left Hand Path v štúdiu Sunlight na malom tranzistorovom kombe Peavey Studio Pro 40 s pedálom Boss HM-2, ktorý mal všetky gombíky naplno; gitary ladili do B. Tu distortion pedál s ekvalizérom, ktorý napodobňuje HM-2 (vyzdvihnuté basy a vysoké stredy), do tranzistorového komba.":
      "Entombed recorded Left Hand Path at Sunlight Studio on a small Peavey Studio Pro 40 solid-state combo with a Boss HM-2 with every knob on full; the guitars were tuned down to B. Here a distortion pedal with an EQ that imitates the HM-2 (raised lows and high mids) into a solid-state combo.",
    "Obituary / floridský death metal (štýl)": "Obituary / Florida death metal (style)",
    "Trevor Peres z Obituary hrá na Stratocasteri s humbuckerom cez Marshall JCM800 s pedálom ProCo RAT; Obituary aj Morbid Angel nahrávali v štúdiu Morrisound so Scottom Burnsom. Tu JCM800 s distortion pedálom v štýle RAT – tesný, ťažký a stredový death metal.":
      "Trevor Peres of Obituary plays a humbucker Stratocaster through a Marshall JCM800 with a ProCo RAT; Obituary and Morbid Angel both recorded at Morrisound with Scott Burns. Here a JCM800 with a RAT-style distortion pedal – tight, heavy, mid-heavy death metal.",
    "Cannibal Corpse – brutálny death (štýl)": "Cannibal Corpse – brutal death (style)",
    "Cannibal Corpse hrajú na zosilňovačoch Mesa/Boogie Rectifier (Pat O'Brien na Triple Rectifier s pedálom Boss Metal Zone a snímačmi EMG 81) a podľa gear stránok ladia do A# alebo G# štandard. Veľmi tesný, agresívny a hutný zvuk s tvrdou bránou.":
      "Cannibal Corpse play Mesa/Boogie Rectifier amps (Pat O'Brien a Triple Rectifier with a Boss Metal Zone and EMG 81 pickups) and, according to gear sites, tune to A# or G# standard. A very tight, aggressive and heavy sound with a hard gate.",
    "Doom metal – fuzz (štýl)": "Doom metal – fuzz (style)",
    "Pomalý, tmavý a obrovský doom a stoner. Jus Oborn z Electric Wizard hrá od začiatkov s fuzzom Boss FZ-2 a gitarou Epiphone SG; Matt Pike zo Sleep hral na zelenom Matampe s distortion pedálom MXR, neskôr na Orange. Tu fuzz do „oranžového“ zosilňovača a veľký priestor.":
      "Slow, dark and huge doom and stoner. Jus Oborn of Electric Wizard has used a Boss FZ-2 fuzz and an Epiphone SG since the early days; Matt Pike of Sleep played a green Matamp with an MXR distortion, later Orange. Here a fuzz into an 'orange' amp and a big room.",
    "Korn – nu metal (štýl)": "Korn – nu metal (style)",
    "Munky a Head hrali naživo hlavne na Mesa/Boogie Triple Rectifieroch (v štúdiu aj Diezel, Bogner a Marshall) a na 7-strunových gitarách s najnižšou strunou v A. Vyhĺbené stredy, hutné basy.":
      "Munky and Head mainly played Mesa/Boogie Triple Rectifiers live (Diezel, Bogner and Marshall in the studio too) and 7-string guitars with the lowest string in A. Scooped mids, heavy lows.",
    "System of a Down (štýl)": "System of a Down (style)",
    "Daron Malakian hrá na Gibson SG v drop C; zdroje o zosilňovačoch sa rozchádzajú (Marshall Super Lead a JCM800 podľa jedného, Mesa/Boogie Triple Rectifier podľa iného). Tu hutný, stredovejší Rectifier zvuk na rýchle riffy.":
      "Daron Malakian plays a Gibson SG in drop C; sources disagree on the amps (Marshall Super Lead and JCM800 according to one, a Mesa/Boogie Triple Rectifier according to another). Here a heavy, more mid-forward Rectifier sound for fast riffs.",
    "Slipknot – Iowa (štýl)": "Slipknot – Iowa (style)",
    "Na Iowa hral Mick Thomson cez Rivera Knucklehead a Diezel Herbert, Jim Root cez Rivera Knucklehead Tre; ladenie drop B. Agresívny, tesný a hutný zvuk s boostom.":
      "On Iowa Mick Thomson played through a Rivera Knucklehead and a Diezel Herbert, Jim Root through a Rivera Knucklehead Tre; tuning drop B. An aggressive, tight and heavy sound with a boost.",
    "Tool – Adam Jones (štýl)": "Tool – Adam Jones (style)",
    "Adam Jones hrá na dvoch zosilňovačoch Diezel VH4 a Marshall Super Bass z roku 1976 (zapojenom ako Super Lead) do reproboxov Mesa/Boogie; na Fear Inoculum aj Bogner Uberschall a Rivera. Tu nemecký high-gain so stredmi a miestnosťou.":
      "Adam Jones plays two Diezel VH4 amps and a 1976 Marshall Super Bass (wired like a Super Lead) into Mesa/Boogie cabinets; on Fear Inoculum also a Bogner Uberschall and a Rivera. Here a German high-gain amp with mids and a room.",
    "Rammstein (štýl)": "Rammstein (style)",
    "Rammstein hrajú v drop C. Richard Kruspe hrá na Mesa/Boogie Rectifier (a hlavách Friedman), Paul Landers je podľa vlastných slov „bez zosilňovača“ a hrá priamo do mixu. Tesné, mohutné riffy so širokými dvojitými gitarami.":
      "Rammstein play in drop C. Richard Kruspe uses a Mesa/Boogie Rectifier (and Friedman heads), while Paul Landers calls himself a 'no-amp guy' and plays straight into the mix. Tight, massive riffs with wide doubled guitars.",
    "Gojira (štýl)": "Gojira (style)",
    "Joe Duplantier hrá na hlavách EVH 5150III (verzie EL34 aj 6L6) a pred zosilňovačom nemá žiadny overdrive ani distortion – skreslenie je celé zo zosilňovača. Tesný, perkusívny a stredový moderný metal.":
      "Joe Duplantier plays EVH 5150III heads (both EL34 and 6L6 versions) with no overdrive or distortion in front – all of the distortion comes from the amp. Tight, percussive, mid-heavy modern metal.",
    "Meshuggah / djent (štýl)": "Meshuggah / djent (style)",
    "Meshuggah hrali na prvých albumoch na Mesa/Boogie Dual Rectifier, neskôr na hlavách Fortin a Fractal Axe-Fx; Fredrik Thordendal má podpisový boost Fortin 33. Hrajú na 8-strunových Ibanezoch (snímače Lundgren M8) s najnižšou strunou v F. Extrémne tesný zvuk s boostom, vyrezanými basami a tvrdou bránou.":
      "Meshuggah used Mesa/Boogie Dual Rectifiers on the early albums, later Fortin heads and Fractal Axe-Fx units; Fredrik Thordendal has a Fortin 33 signature boost. They play 8-string Ibanez guitars (Lundgren M8 pickups) with the lowest string in F. An extremely tight sound with a boost, cut lows and a hard gate.",
    "Lamb of God – groove (štýl)": "Lamb of God – groove (style)",
    "Základom zvuku Lamb of God sú podľa Mesa/Boogie zosilňovače Mark IV s reproboxmi 4x12 (pri Sacrament aj Triple Rectifier a Stiletto). Tesný, „chrumkavý“ groove metal so stredmi na rýchle palm-mute riffy.":
      "According to Mesa/Boogie, the core of Lamb of God's sound is Mark IV amps with 4x12 cabinets (on Sacrament also a Triple Rectifier and a Stiletto). Tight, crunchy groove metal with mids for fast palm-muted riffs.",
    "Avenged Sevenfold – sólo (štýl)": "Avenged Sevenfold – lead (style)",
    "V ére City of Evil hral Synyster Gates na Bogner Uberschall s kompresorom Boss CS-3, Zacky Vengeance na Bogner Uberschall a Mesa/Boogie Dual Rectifier. Spevavé, hladké sólo s kompresorom, delayom a sálou.":
      "In the City of Evil era Synyster Gates played a Bogner Uberschall with a Boss CS-3 compressor, Zacky Vengeance a Bogner Uberschall and a Mesa/Boogie Dual Rectifier. A singing, smooth solo with compression, delay and a hall.",
    "Metalcore – rytmus (štýl)": "Metalcore – rhythm (style)",
    "Moderný metalcore, napríklad Killswitch Engage: obaja gitaristi hrali na turné End of Heartache v drop C s boostom Maxon OD808 do zosilňovačov Mesa/Boogie (Roadster, Triple Rectifier) a reproboxov 4x12 s V30. Tesné, jasné riffy s boostom a širokými gitarami.":
      "Modern metalcore, for example Killswitch Engage: on the End of Heartache tour both guitarists played in drop C with a Maxon OD808 boost into Mesa/Boogie amps (Roadster, Triple Rectifier) and 4x12 cabinets with V30s. Tight, bright riffs with a boost and wide guitars.",
    "Linkin Park (štýl)": "Linkin Park (style)",
    "Brad Delson nahrával Hybrid Theory a Meteora na Mesa/Boogie Dual Rectifier s gitarou PRS v drop C# (proti šumu Boss NS-2). Hutné nu-metalové gitary a široké stereo.":
      "Brad Delson recorded Hybrid Theory and Meteora on a Mesa/Boogie Dual Rectifier with a PRS guitar in drop C# (with a Boss NS-2 against noise). Heavy nu-metal guitars and a wide stereo image.",
    "AC/DC – Back in Black (štýl)": "AC/DC – Back in Black (style)",
    "Angus Young hrá na Marshalloch Super Lead (Plexi) s nízkym ziskom vytočených na hlasitosť, takmer bez pedálov; farbu a kompresiu pridával bezdrôtový systém Schaffer-Vega s vlastným predzosilňovačom. Na Back in Black použili viac rôznych Marshallov. Viac skreslenia dá silnejší úder.":
      "Angus Young plays Marshall Super Lead (Plexi) heads with low gain turned up loud, with almost no pedals; colour and compression came from his Schaffer-Vega wireless with its own preamp. Several different Marshalls were used on Back in Black. Pick harder for more distortion.",
    "Led Zeppelin – Page (štýl)": "Led Zeppelin – Page (style)",
    "Na prvom albume hral Jimmy Page na Telecasteri cez kombo Supro Coronado, od Led Zeppelin II na Les Paule cez Marshall (Super Bass); naživo neskôr aj Hiwatt. Tu britský crunch s veľkou miestnosťou.":
      "On the first album Jimmy Page played a Telecaster through a Supro Coronado combo, from Led Zeppelin II a Les Paul through a Marshall (Super Bass); later also Hiwatts live. Here a British crunch with a big room.",
    "Guns N' Roses – Slash (štýl)": "Guns N' Roses – Slash (style)",
    "Slash nahral Appetite for Destruction na požičanom, upravenom Marshalli 1959 Super Lead (100 W, s pridaným ziskom) a kópii Les Paulu z roku 1959 od Krisa Derriga. Tu upravený Super Lead s výraznými stredmi a plate reverbom na sóla.":
      "Slash recorded Appetite for Destruction on a rented, modified Marshall 1959 Super Lead (100 W, with extra gain) and a replica 1959 Les Paul built by Kris Derrig. Here a modified Super Lead with strong mids and a plate reverb for solos.",
    "Deep Purple – Blackmore (štýl)": "Deep Purple – Blackmore (style)",
    "Na Machine Head hral Ritchie Blackmore na Stratocasteri cez 200-wattový Marshall Major s treble boosterom Hornby Skewes pred ním (magnetofón Aiwa prišiel až v roku 1974). Ostrý, spevavý hard rock 70. rokov.":
      "On Machine Head Ritchie Blackmore played a Stratocaster through a 200-watt Marshall Major with a Hornby Skewes treble booster in front (the Aiwa tape deck only came in 1974). Sharp, singing 70s hard rock.",
    "Cream – Clapton „woman tone“ (štýl)": "Cream – Clapton “woman tone” (style)",
    "Eric Clapton hral v Cream na Gibson SG „The Fool“ cez Marshall JTM45/100 – hlasitosť gitary na 10, tónový gombík krku takmer na 0. Tu so stiahnutými výškami: tmavý, spevavý „woman tone“.":
      "In Cream Eric Clapton played his Gibson SG 'The Fool' through a Marshall JTM45/100 – guitar volume on 10, the neck tone knob almost at 0. Here with the highs rolled off: the dark, singing 'woman tone'.",
    "Santana (štýl)": "Santana (style)",
    "Carlos Santana hral na Mesa/Boogie Mark I (Abraxas, Caravanserai), na začiatku aj na Fender Twin a neskôr na Dumble. Hladké, spevavé sólo s veľkým sustainom.":
      "Carlos Santana played a Mesa/Boogie Mark I (Abraxas, Caravanserai), a Fender Twin early on and Dumble amps later. A smooth, singing solo with lots of sustain.",
    "Stevie Ray Vaughan – texaský blues (štýl)": "Stevie Ray Vaughan – Texas blues (style)",
    "Základom živej zostavy SRV v 80. rokoch boli dva Fender Vibroverb z roku 1964 (a Super Reverb), od roku 1984 aj Dumble Steel String Singer; skreslenie pridával Ibanez Tube Screamer (TS808, TS9, TS10). Tu americký zosilňovač na hranici crunchu s overdrivom a pružinovým reverbom.":
      "The core of SRV's live rig in the 80s was a pair of 1964 Fender Vibroverbs (plus Super Reverbs), and from 1984 a Dumble Steel String Singer; an Ibanez Tube Screamer (TS808, TS9, TS10) added the drive. Here an American amp on the edge of crunch with an overdrive and a spring reverb.",
    "ZZ Top – La Grange (štýl)": "ZZ Top – La Grange (style)",
    "Billy Gibbons nahral La Grange na Stratocasteri z roku 1955 cez Marshall Super Lead 100 z roku 1969 – skreslenie je celé zo zosilňovača, bez fuzzu; jeho hlavná gitara je Les Paul „Pearly Gates“ z roku 1959. Tu Marshall Plexi vytočený do hutného crunchu.":
      "Billy Gibbons recorded La Grange with a 1955 Stratocaster through a 1969 Marshall Super Lead 100 – all of the distortion comes from the amp, no fuzz; his main guitar is the 1959 Les Paul 'Pearly Gates'. Here a Marshall Plexi turned up into a thick crunch.",
    "U2 – The Edge (štýl)": "U2 – The Edge (style)",
    "The Edge: Vox AC30 z roku 1964 a delay na bodkovanú osminu (Electro-Harmonix Memory Man, Korg SDD-3000). Čas delayu nastav TAP-om na tri štvrtiny doby (napr. 120 BPM = 375 ms; Where the Streets Have No Name okolo 360 ms).":
      "The Edge: a 1964 Vox AC30 and a dotted-eighth delay (Electro-Harmonix Memory Man, Korg SDD-3000). Set the delay time with TAP to three quarters of a beat (e.g. 120 BPM = 375 ms; Where the Streets Have No Name is about 360 ms).",
    "Dire Straits – Knopfler (štýl)": "Dire Straits – Knopfler (style)",
    "Mark Knopfler nahral Sultans of Swing na Stratocasteri z roku 1961 (poloha mostík + stred) cez Fender Vibrolux a hral prstami. Čistý, mierne „pískavý“ zvuk, ktorý sa pri silnejšom údere začne lámať.":
      "Mark Knopfler recorded Sultans of Swing with a 1961 Stratocaster (bridge + middle position) through a Fender Vibrolux, playing with his fingers. A clean, slightly 'quacky' sound that starts to break up when you pick harder.",
    "Nirvana – Nevermind (štýl)": "Nirvana – Nevermind (style)",
    "Na Nevermind hral Kurt Cobain cez predzosilňovač Mesa/Boogie Studio a koncový zosilňovač do reproboxov Marshall 4x12, na Smells Like Teen Spirit s pedálom Boss DS-1; producent Butch Vig pridal vrstvy aj cez Fender Bassman a Vox AC30. Tu distortion pedál do zosilňovača – surový, hlasný refrén.":
      "On Nevermind Kurt Cobain played through a Mesa/Boogie Studio preamp and a power amp into Marshall 4x12 cabinets, with a Boss DS-1 on Smells Like Teen Spirit; producer Butch Vig also added layers through a Fender Bassman and a Vox AC30. Here a distortion pedal into the amp – a raw, loud chorus.",
    "Nirvana – čistý s chorusom (štýl)": "Nirvana – clean with chorus (style)",
    "Čistá, „vodnatá“ gitara s chorusom do sloky – v štýle Come as You Are (Cobain používal pedál Electro-Harmonix Small Clone; skladba je v D štandard, celý tón nižšie).":
      "A clean, 'watery' guitar with chorus for verses – in the style of Come as You Are (Cobain used an Electro-Harmonix Small Clone; the song is in D standard, a whole step down).",
    "Soundgarden – Badmotorfinger (štýl)": "Soundgarden – Badmotorfinger (style)",
    "Kim Thayil hral na gitare Guild S-100 a na Badmotorfinger podľa zdrojov cez Mesa/Boogie Dual Rectifier, Peavey VTM-120 a Music Man (Dual Rectifier aj na Superunknown); často ladil nižšie a skúšal netradičné ladenia. Tu hutný, tmavý a stredový grunge.":
      "Kim Thayil played a Guild S-100 and, according to sources, a Mesa/Boogie Dual Rectifier, Peavey VTM-120 and Music Man on Badmotorfinger (the Dual Rectifier also on Superunknown); he often tuned down and tried unusual tunings. Here a heavy, dark, mid-heavy grunge sound.",
    "Foo Fighters (štýl)": "Foo Fighters (style)",
    "Na The Colour and the Shape hral Dave Grohl na Mesa/Boogie Dual Rectifier (skreslené gitary) a Vox AC30 (čisté). Hlasný, plný rockový refrén s veľa stredmi a širokými dvojitými gitarami.":
      "On The Colour and the Shape Dave Grohl played a Mesa/Boogie Dual Rectifier (distorted guitars) and a Vox AC30 (cleans). A loud, full rock chorus with plenty of mids and wide doubled guitars.",
    "Green Day – punk rock (štýl)": "Green Day – punk rock (style)",
    "Billie Joe Armstrong nahral Dookie na Marshalli Plexi 1959SLP (100 W, prezývka „Pete“); upravili ho (Custom Audio Electronics, „Dookie mod“) až neskôr, aby zvuk albumu zopakoval naživo. Hutný, stredový punk rock na powerakordy.":
      "Billie Joe Armstrong recorded Dookie on a Marshall Plexi 1959SLP (100 W, nicknamed 'Pete'); it was only modified later (Custom Audio Electronics, the 'Dookie mod') to recreate the album live. Thick, mid-heavy punk rock for power chords.",
    "Radiohead (štýl)": "Radiohead (style)",
    "Na OK Computer hrali Jonny Greenwood (Telecaster Plus) aj Ed O'Brien čisté party cez Vox AC30; Greenwood skreslenie z tranzistorového Fender Eighty-Five a páskové echo Roland Space Echo. Tu zvonivé britské kombo s jemným skreslením a páskovým delayom.":
      "On OK Computer both Jonny Greenwood (Telecaster Plus) and Ed O'Brien played clean parts through a Vox AC30; Greenwood got distortion from a solid-state Fender Eighty-Five and echo from a Roland Space Echo. Here a chiming British combo with light drive and a tape delay.",
    "Muse – fuzz (štýl)": "Muse – fuzz (style)",
    "Matt Bellamy má fuzz Z.Vex Fuzz Factory zabudovaný v gitarách Manson (intro Plug In Baby) a hrá cez Diezel VH4 zmiešaný s Vox AC30. Tu divoký fuzz do nemeckého high-gainu.":
      "Matt Bellamy has a Z.Vex Fuzz Factory built into his Manson guitars (the Plug In Baby intro) and plays through a Diezel VH4 blended with a Vox AC30. Here a wild fuzz into a German high-gain amp.",
    "Red Hot Chili Peppers – Frusciante (štýl)": "Red Hot Chili Peppers – Frusciante (style)",
    "John Frusciante hral na Stratocasteroch cez Marshall Major 200 W (čisté) a Marshall Silver Jubilee (skreslené), skreslenie pridával Boss DS-1 (Under the Bridge, Californication). Tu funky, priezračný crunch na akordy a melódie.":
      "John Frusciante played Stratocasters through a Marshall Major 200 W (cleans) and a Marshall Silver Jubilee (dirt), with a Boss DS-1 for distortion (Under the Bridge, Californication). Here a funky, transparent crunch for chords and melodies.",
    "Arctic Monkeys / indie rock (štýl)": "Arctic Monkeys / indie rock (style)",
    "Alex Turner nahrával debut na bielom Stratocasteri cez Orange AD30 (iný zdroj uvádza Vox AC15), Jamie Cook na Telecasteri cez Hiwatt. Suchý, stredový indie rock crunch z „oranžového“ zosilňovača.":
      "Alex Turner recorded the debut with a white Stratocaster through an Orange AD30 (another source says a Vox AC15), Jamie Cook a Telecaster through a Hiwatt. A dry, mid-heavy indie rock crunch from an 'orange' amp.",
    "Oasis – britpop stena (štýl)": "Oasis – Britpop wall (style)",
    "Noel Gallagher nahral na Definitely Maybe množstvo vrstiev gitár (producent Owen Morris časť z nich odstránil); podľa MusicRadar hral na Les Paule cez kombináciu Marshallu a Vox AC30. Hustá stena gitár s veľa stredmi a širokými dvojitými stopami.":
      "Noel Gallagher stacked many guitar layers on Definitely Maybe (producer Owen Morris removed some of them); according to MusicRadar he played a Les Paul through a combination of a Marshall and a Vox AC30. A dense wall of guitars with plenty of mids and wide doubled tracks.",
    "Post-rock – crescendo (štýl)": "Post-rock – crescendo (style)",
    "Explosions in the Sky hrajú na Fender Twin a Dual Showman s delaymi Line 6 DL4 a Ibanez DE7, Mogwai na Fenderoch a Orange – žáner stavia na čistom zosilňovači s veľkou rezervou. Zvonivé tóny s dlhým delayom a obrovskou sálou na gradácie.":
      "Explosions in the Sky play Fender Twins and Dual Showmans with Line 6 DL4 and Ibanez DE7 delays, Mogwai Fenders and Orange – the genre builds on a clean amp with lots of headroom. Chiming notes with a long delay and a huge hall for crescendos.",
    "Country – chicken pickin' (štýl)": "Country – chicken pickin' (style)",
    "Jasný, kompresovaný Telecaster zvuk s krátkym „slapback“ delayom – klasický country.":
      "A bright, compressed Telecaster sound with a short “slapback” delay – classic country.",
    "Neo-soul / R&B čistý (štýl)": "Neo-soul / R&B clean (style)",
    "Teplý, okrúhly čistý zvuk s pomalým chorusom a plate reverbom na akordy a „licky“.":
      "A warm, round clean sound with a slow chorus and a plate reverb for chords and licks.",
    "John Mayer – čistý (štýl)": "John Mayer – clean (style)",
    "John Mayer hrá na zosilňovačoch Dumble (Steel String Singer, Small Special), podpisových Two-Rock a Fenderoch. Plný, „sklenený“ čistý zvuk na hranici crunchu – priblíženie.":
      "John Mayer plays Dumble amps (Steel String Singer, Small Special), signature Two-Rocks and Fenders. A full, 'glassy' clean sound on the edge of crunch – an approximation.",
    "Indie čistý (Vox)": "Indie clean (Vox)",
    "Zvonivý čistý zvuk britského komba s pružinovým reverbom na indie a pop.":
      "A chiming clean British combo sound with a spring reverb for indie and pop.",
    "Čisté metal arpeggiá (štýl)": "Clean metal arpeggios (style)",
    "Čisté intro a balady v metale (napr. tiché pasáže Metallica, Iron Maiden, Opeth): chorus, delay a sála.":
      "Clean intros and ballads in metal (e.g. the quiet parts of Metallica, Iron Maiden, Opeth): chorus, delay and a hall.",
    "Lo-fi čistý (tremolo)": "Lo-fi clean (tremolo)",
    "Teplý, mierne tmavý čistý zvuk s tremolom a páskovým delayom – lo-fi a dream pop.":
      "A warm, slightly dark clean sound with tremolo and a tape delay – lo-fi and dream pop.",
    'Podporiť Vitrium': 'Support Vitrium',
    'Vitrium je celé zadarmo. Ak ti pomáha a chceš, môžeš dobrovoľne podporiť jeho vývoj.': 'Vitrium is completely free. If it helps you and you want to, you can support its development – entirely optional.',
    // ---- band presets, round 2
    "Machine Head – Burn My Eyes (štýl)": "Machine Head – Burn My Eyes (style)",
    "Robb Flynn o svojom zvuku: neupravený Peavey 5150 (prezývka „Bubba“), ktorý používa odjakživa, spolu s Marshallom; podľa Peavey ho mal už pri nahrávaní Burn My Eyes. Gitara Gibson Explorer s EMG, Davidian je v drop B. Tu 5150 s ostrými výškami a tesnými basmi – dobre na flažolety.":
      "Robb Flynn on his sound: an unmodified Peavey 5150 (nicknamed 'Bubba') that he has used forever, together with a Marshall; Peavey says he had it for the Burn My Eyes sessions. A Gibson Explorer with EMGs, and Davidian is in drop B. Here a 5150 with sharp highs and tight lows – good for pinch harmonics.",
    "Annihilator – Alice in Hell (štýl)": "Annihilator – Alice in Hell (style)",
    "Jeff Waters nahral, zahral a zmixoval Alice in Hell sám; zdroje uvádzajú Marshall JCM800 s reproboxmi Marshall 1960 (Greenback), mikrofón SM57 a takmer žiadne efekty, na „zrno“ pedál Boss OD-1. Tu JCM800 s jemným overdrivom – rýchle, presné a ostré riffy.":
      "Jeff Waters recorded, played and mixed Alice in Hell himself; sources list a Marshall JCM800 with Marshall 1960 (Greenback) cabinets, an SM57 and almost no effects, with a Boss OD-1 for grit. Here a JCM800 with a light overdrive – fast, precise, sharp riffs.",
    "Crowbar – sludge (štýl)": "Crowbar – sludge (style)",
    "Kirk Windstein hral desaťročia na tranzistorových zosilňovačoch Randall s reproboxmi Marshall 1960B a je dlhoročný fanúšik pedála Boss Metal Zone (dnes Quad Cortex a koncový Fryette). Tu Metal Zone do tranzistorového high-gainu: pomalé, hutné a ťažké riffy.":
      "Kirk Windstein played Randall solid-state amps with Marshall 1960B cabinets for decades and is a long-time fan of the Boss Metal Zone (today a Quad Cortex and a Fryette power amp). Here a Metal Zone into a solid-state high-gain amp: slow, thick and heavy riffs.",
    "Acid Bath – When the Kite String Pops (štýl)": "Acid Bath – When the Kite String Pops (style)",
    "Obaja gitaristi hrali s veľkým ziskom v ladení C štandard alebo nižšie (MusicRadar). Sammy Duet na Ibanez s EMG 81 a Marshall JCM900, Mike Sanchez na Randall RG100ES; obaja podľa Equipboard s pedálom Boss Metal Zone. Tu Metal Zone do britského high-gainu – špinavý sludge.":
      "Both guitarists used lots of gain in C standard or lower (MusicRadar). Sammy Duet played an Ibanez with an EMG 81 and a Marshall JCM900, Mike Sanchez a Randall RG100ES; according to Equipboard both used a Boss Metal Zone. Here a Metal Zone into a British high-gain amp – dirty sludge.",
    "Nailbomb – Point Blank (štýl)": "Nailbomb – Point Blank (style)",
    "Max Cavalera chcel „ultra ťažké“ gitary ako na albume Fudge Tunnel a Alex Newport mu ukázal, ako ich hrá; podľa Equipboard hral Max na Gibson SG cez lampový Peavey. Presná zostava nie je zdokumentovaná – priblíženie: surový, tvrdý industriálny groove s tvrdou bránou.":
      "Max Cavalera wanted 'ultra-heavy' guitars like on Fudge Tunnel's album and Alex Newport showed him how he plays them; according to Equipboard Max played a Gibson SG through a Peavey tube head. The exact rig is not documented – an approximation: raw, hard industrial groove with a hard gate.",
    "Type O Negative – gothic doom (štýl)": "Type O Negative – gothic doom (style)",
    "Kenny Hickey mal chorus stále zapnutý (skôr Boss CE-2, neskôr podpisový Jessup) a efekty v racku (TC G-Force, Alesis Quadraverb); hrával na Gibson SG. O zosilňovačoch sa zdroje rozchádzajú (Mesa/Boogie Triaxis s 2:90, Bogner Ecstasy). Tu hutný, pomalý zvuk s chorusom a veľkou sálou.":
      "Kenny Hickey kept a chorus on all the time (a Boss CE-2 earlier, a Jessup signature later) and used rack effects (TC G-Force, Alesis Quadraverb); he played Gibson SGs. Sources disagree on the amps (Mesa/Boogie Triaxis with a 2:90, Bogner Ecstasy). Here a thick, slow sound with chorus and a big hall.",
    "Iron Maiden – Dave Murray sólo (štýl)": "Iron Maiden – Dave Murray solo (style)",
    "Zostava Davea Murraya z turné Piece of Mind (šablóna Line 6): Cry Baby wah, MXR Distortion+, ekvalizér MXR, Phase 90 a analógový delay Yamaha do Marshallu 2204. Tu distortion pedál do Marshallu s jemným phaserom a analógovým delayom na legato sóla.":
      "Dave Murray's rig from the Piece of Mind tour (Line 6 template): Cry Baby wah, MXR Distortion+, an MXR EQ, Phase 90 and a Yamaha analog delay into a Marshall 2204. Here a distortion pedal into a Marshall with a subtle phaser and an analog delay for legato solos.",
    "HIM – love metal (štýl)": "HIM – love metal (style)",
    "Linde Lindström hrá väčšinu kariéry na gitarách Gibson SG; neskôr na dvoch hlavách Laney a na sólo Peavey 5150, s fuzz pedálmi. Zostava z obdobia Razorblade Romance nie je zdokumentovaná – priblíženie: hutný, melodický gothic rock so sálou.":
      "Linde Lindström has played Gibson SGs for most of his career; later two Laney heads plus a Peavey 5150 for leads, with fuzz pedals. The rig from the Razorblade Romance era is not documented – an approximation: thick, melodic gothic rock with a hall.",
    "Limp Bizkit – Wes Borland (štýl)": "Limp Bizkit – Wes Borland (style)",
    "Zostava Wesa Borlanda z turné Significant Other (šablóna Line 6): 7-strunový Ibanez vo vlastnom ladení C#-F#-B-E-G#-C#-C#, Mesa/Boogie Dual Rectifier, MXR Phase 90, Boss CE-300 chorus a Boss RV-5. Tu Rectifier na tvrdé, poskakujúce riffy (chorus a phaser zapni na čisté party).":
      "Wes Borland's Significant Other tour rig (Line 6 template): a 7-string Ibanez in his own C#-F#-B-E-G#-C#-C# tuning, a Mesa/Boogie Dual Rectifier, MXR Phase 90, Boss CE-300 chorus and a Boss RV-5. Here the Rectifier for hard, bouncing riffs (switch on chorus or phaser for clean parts).",
    "Avenged Sevenfold – rytmus (štýl)": "Avenged Sevenfold – rhythm (style)",
    "Rytmus z obdobia City of Evil: šablóna Line 6 pre Beast and the Harlot uvádza oboch gitaristov v drop D s pedálom Boss SD-1 do Bogner Uberschall a reproboxu 4x12 s V30. Tu overdrive ako boost do nemeckého high-gainu.":
      "Rhythm from the City of Evil era: the Line 6 template for Beast and the Harlot lists both guitarists in drop D with a Boss SD-1 into a Bogner Uberschall and a 4x12 with V30s. Here an overdrive as a boost into a German high-gain amp.",
    "Alice in Chains – Dirt (štýl)": "Alice in Chains – Dirt (style)",
    "Jerry Cantrell hral na Facelift a Dirt cez Marshall JCM800 upravený Reinholdom Bognerom; na Dirt podľa zdrojov miešali Bogner Fish (basy), Bogner Ecstasy (stredy) a Rockman (výšky) cez koncový VHT do reproboxu Marshall. Tu upravený Marshall: hutný, tmavý a spevavý grunge.":
      "Jerry Cantrell played a Marshall JCM800 modified by Reinhold Bogner on Facelift and Dirt; on Dirt, sources say a Bogner Fish (lows), Bogner Ecstasy (mids) and a Rockman (highs) were blended through a VHT power amp into a Marshall cabinet. Here a modified Marshall: heavy, dark and singing grunge.",
    "Creed – Mark Tremonti (štýl)": "Creed – Mark Tremonti (style)",
    "V ére Creed hral Mark Tremonti na Mesa/Boogie Dual Rectifier (pridával aj basový reprobox pre viac spodku) a na podpisovej gitare PRS; presná zostava z Human Clay nie je zdokumentovaná. Tu Rectifier s plnými basmi a širokými gitarami.":
      "In the Creed era Mark Tremonti played a Mesa/Boogie Dual Rectifier (adding a bass cabinet for extra low end) and his signature PRS; the exact Human Clay rig is not documented. Here a Rectifier with full lows and wide guitars.",
    "Seether (štýl)": "Seether (style)",
    "Shaun Morgan hral skreslené party na Mesa/Boogie Triple Rectifier a čisté na rackovej verzii Mesa/Boogie Lone Star (rozbor Premier Guitar); hlavná gitara Schecter v drop C, Tonight v drop B. Tu Triple Rectifier na hutný post-grunge.":
      "Shaun Morgan played the distorted parts on a Mesa/Boogie Triple Rectifier and the cleans on a rack Mesa/Boogie Lone Star (Premier Guitar rig rundown); his main Schecter is in drop C, Tonight in drop B. Here a Triple Rectifier for thick post-grunge.",
    "Staind – Break the Cycle (štýl)": "Staind – Break the Cycle (style)",
    "Mike Mushok používa veľa znížených ladení – napríklad drop G# s dvoma najvyššími strunami o poltón vyššie (Ultimate Guitar), od roku 2008 barytónové PRS. Zosilňovače z Break the Cycle nie sú zdokumentované – priblíženie: tmavý, hutný a pomalší zvuk s basmi.":
      "Mike Mushok uses many low tunings – for example drop G# with the top two strings a semitone higher (Ultimate Guitar), and baritone PRS guitars since 2008. The amps on Break the Cycle are not documented – an approximation: a dark, thick, slower sound with lows.",
    "Thirty Seconds to Mars (štýl)": "Thirty Seconds to Mars (style)",
    "Zostava z A Beautiful Lie nie je zdokumentovaná; Tomo Miličević podľa Equipboard hrá na Les Paul Custom a v jednom videu je vidieť Mesa/Boogie Dual Rectifier. Priblíženie: hutné, „arénové“ gitary s delayom a veľkou sálou.":
      "The A Beautiful Lie rig is not documented; according to Equipboard Tomo Milicevic plays a Les Paul Custom, and a Mesa/Boogie Dual Rectifier is visible in one video. An approximation: thick, arena-sized guitars with delay and a big hall.",
    "The Offspring – Smash (štýl)": "The Offspring – Smash (style)",
    "Dexter Holland: kapela si zložila na jeden zosilňovač a jeden reprobox, ktoré zdieľali, a Smash nahrali na Mesa/Boogie Mark IV; Noodles označuje Mark IV za „poznávací znak“ ich zvuku. Gitary Ibanez. Tu Mark IV na rýchly, jasný punk rock.":
      "Dexter Holland: the band pooled their money for one amp and one cabinet to share, and Smash was recorded on a Mesa/Boogie Mark IV; Noodles calls the Mark IV a trademark of their sound. Ibanez guitars. Here a Mark IV for fast, bright punk rock.",
    "Audioslave – Cochise (štýl)": "Audioslave – Cochise (style)",
    "Tom Morello hrá roky na 50-wattovom Marshall JCM800 2205 (len skreslený kanál) do reproboxu Peavey 4x12, s pedálmi Boss DD-3, DigiTech Whammy, Cry Baby, MXR Phase 90 a Boss TR-2. Na Cochise nastavuje delay na rýchly slapback s vysokou spätnou väzbou – zvuk „helikoptéry“. Tu presne to.":
      "Tom Morello has played a 50-watt Marshall JCM800 2205 (overdrive channel only) into a Peavey 4x12 for years, with a Boss DD-3, DigiTech Whammy, Cry Baby, MXR Phase 90 and Boss TR-2. On Cochise he sets the delay to a fast slapback with high feedback – the 'helicopter' sound. That is what this does.",
    "Tom Morello – Whammy sólo (štýl)": "Tom Morello – Whammy solo (style)",
    "Morello používa DigiTech Whammy naplno (napríklad sólo v Like a Stone) do Marshallu JCM800 2205. Tu Pitch o oktávu vyššie bez pôvodného signálu, krátky delay a JCM800. Na sekanie zvuku ako killswitch zapni Moduláciu v režime Killswitch.":
      "Morello uses the DigiTech Whammy all the way (for example the Like a Stone solo) into a Marshall JCM800 2205. Here Pitch an octave up with no dry signal, a short delay and a JCM800. For killswitch-style chopping, switch on Modulation in Killswitch mode.",
    "Scorpions – Rudolf Schenker (štýl)": "Scorpions – Rudolf Schenker (style)",
    "Rudolf Schenker o zvuku skladieb ako Rock You Like a Hurricane: „tón je Flying V a zosilňovač Marshall“ (od 70. rokov 50-wattový Marshall); Matthias Jabs hral na Explorer. Tu Marshall so stredmi, dve gitary a plate reverb.":
      "Rudolf Schenker on the sound of songs like Rock You Like a Hurricane: 'the tone is the Flying V and a Marshall amplifier' (a 50-watt Marshall since the 70s); Matthias Jabs played an Explorer. Here a Marshall with mids, two guitars and a plate reverb.",
    "Skid Row – 80s hard rock (štýl)": "Skid Row – 80s hard rock (style)",
    "Zdroje sa rozchádzajú: na debute podľa fór Marshall JCM800 (prípadne predzosilňovač ADA MP-1) a gitary s EMG či JB, na Slave to the Grind hlavy Rivera alebo podľa iného zdroja JCM800 a Mesa/Boogie Dual Rectifier. Tu hutný hard rock 80. rokov na Marshalli s dvoma gitarami.":
      "Sources disagree: on the debut, according to forums, a Marshall JCM800 (or an ADA MP-1 preamp) and guitars with EMGs or JBs; on Slave to the Grind Rivera heads or, per another source, a JCM800 and a Mesa/Boogie Dual Rectifier. Here thick 80s hard rock on a Marshall with two guitars.",
    "Guns N' Roses – Sweet Child O' Mine (štýl)": "Guns N' Roses – Sweet Child O' Mine (style)",
    "Rovnaký prenajatý Marshall Super Lead ako na celom Appetite, hraný na krkovom snímači Les Paulu s mierne ubraným tónom; zisk je stredný. Na sólo zapni wah (Slash hrá na Cry Baby) a nechaj ho stáť zhruba v polovici.":
      "The same rented Marshall Super Lead as on all of Appetite, played on the Les Paul's neck pickup with the tone rolled back a little; the gain is moderate. For the solo switch on the wah (Slash uses a Cry Baby) and leave it parked around halfway.",
    "Gary Moore – Still Got the Blues (štýl)": "Gary Moore – Still Got the Blues (style)",
    "Podľa jeho dlhoročného technika Grahama Lilleyho: Les Paul z roku 1959, reedícia Marshall JTM45 (1989) a pedál Marshall Guv'nor; sólo je prvý záber. Tu Guv'nor do Marshallu JTM, jemný delay a sála na spevavé, dlhé tóny.":
      "According to his long-time tech Graham Lilley: a 1959 Les Paul, a reissue Marshall JTM45 (1989) and a Marshall Guv'nor pedal; the solo is a first take. Here a Guv'nor into a Marshall JTM, a light delay and a hall for singing, long notes.",
    "Buckethead – killswitch (štýl)": "Buckethead – killswitch (style)",
    "Buckethead hrá na podpisovom Gibson Les Paul s killswitchmi (okrúhle tlačidlá z hracích automatov) cez hlavy Mesa/Boogie Triple Rectifier a používa DigiTech Whammy. Tu Rectifier a Modulácia v režime Killswitch, ktorá zvuk rytmicky seká – Tempo nastav podľa skladby, na bežné sólo Moduláciu vypni.":
      "Buckethead plays his signature Gibson Les Paul with killswitches (round arcade buttons) through Mesa/Boogie Triple Rectifier heads and uses a DigiTech Whammy. Here a Rectifier and Modulation in Killswitch mode, which chops the sound in rhythm – set the Rate to the song, and switch Modulation off for normal soloing.",
    "Jeff Buckley – Hallelujah (štýl)": "Jeff Buckley – Hallelujah (style)",
    "Jeff Buckley hral na Telecasteri cez čistý Fender a reverb do Hallelujah je z racku Alesis Quadraverb – upravená predvoľba „Taj Mahal“; na skreslenie mal Mesa/Boogie Dual Rectifier Trem-O-Verb a na sóla Big Muff. Tu čistý Fender a dlhá, priestorná sála.":
      "Jeff Buckley played a Telecaster through a clean Fender, and the Hallelujah reverb comes from an Alesis Quadraverb rack – a modified 'Taj Mahal' preset; for drive he had a Mesa/Boogie Dual Rectifier Trem-O-Verb and a Big Muff for solos. Here a clean Fender and a long, spacious hall.",
    "Chris Isaak – Wicked Game (štýl)": "Chris Isaak – Wicked Game (style)",
    "James Calvin Wilsey nahral Wicked Game na bielom Stratocasteri (reedícia z roku 1962) cez Fender Deluxe z roku 1964; podľa neho hral pomerne „nasucho“ a delay s reverbom pridali až v mixe. Vlnenie tónov robí páka tremola na gitare. Tu čistý Fender, delay a reverb.":
      "James Calvin Wilsey recorded Wicked Game on a white Stratocaster (1962 reissue) through a 1964 Fender Deluxe; he says he played it fairly dry and the delay and reverb were added in the mix. The wobble in the notes comes from the guitar's vibrato arm. Here a clean Fender, delay and reverb.",
    "Cigarettes After Sex (štýl)": "Cigarettes After Sex (style)",
    "Zdroje sa rozchádzajú: podľa jedného rozboru Greg Gonzalez hrá na gitarách Parker Fly do zosilňovačov Ampeg SVT s reverbom Neunaber Wet a delayom Boss DD-3, podľa iných na Stratocasteri do Fender Twin. Zhodujú sa na čistom zvuku s veľkým reverbom a delayom – tu presne to, tmavšie a mäkko.":
      "Sources disagree: one rundown says Greg Gonzalez plays Parker Fly guitars into Ampeg SVT amps with a Neunaber Wet reverb and a Boss DD-3 delay, others say a Stratocaster into a Fender Twin. They agree on a clean sound with lots of reverb and delay – that is what this is, darker and soft.",
    "The Neighbourhood (štýl)": "The Neighbourhood (style)",
    "Zach Abels hrá na Fender Jazzmaster z roku 1978 (MusicRadar) cez Fender Hot Rod DeVille; kapela na stránke Boss hovorí, že „kompresor a reverb sú v podstate jadro zvuku“ (Boss CS-3, RV-5, DD-7). Tu kompresor, čistý Fender a veľký reverb.":
      "Zach Abels plays a 1978 Fender Jazzmaster (MusicRadar) through a Fender Hot Rod DeVille; on Boss's artist page the band says 'the compressor and reverb are pretty much the core' of the sound (Boss CS-3, RV-5, DD-7). Here a compressor, a clean Fender and a big reverb.",
    "Chase Atlantic (štýl)": "Chase Atlantic (style)",
    "Gitarová zostava Chase Atlantic takmer nie je zdokumentovaná (podľa Equipboard biela gitara Supro a možno kombo Vox AC15) a v ich hudbe prevládajú produkcia a elektronika. Priblíženie: čistý, temný alt-R&B zvuk s chorusom, ping-pong delayom a sálou.":
      "Chase Atlantic's guitar rig is barely documented (according to Equipboard a white Supro guitar and maybe a Vox AC15 combo), and production and electronics dominate their music. An approximation: a clean, dark alt-R&B sound with chorus, ping-pong delay and a hall.",
    "Coldplay – Jonny Buckland (štýl)": "Coldplay – Jonny Buckland (style)",
    "Jonny Buckland hrá hlavne na Telecaster Thinline z roku 1972 cez Vox AC30; ich gitarový technik o jednom zvuku: „vintage RAT, potom trochu delayu do refrénov“ (na doske mal aj Line 6 DL4). Tu jemný RAT do AC30 s delayom a sálou.":
      "Jonny Buckland mainly plays a 1972 Telecaster Thinline through a Vox AC30; their guitar tech on one of the sounds: 'a vintage Rat pedal, then some delay on the choruses' (his board also had a Line 6 DL4). Here a light RAT into an AC30 with delay and a hall.",
    "The Smiths – Johnny Marr (štýl)": "The Smiths – Johnny Marr (style)",
    "Zvonivý zvuk Johnnyho Marra: Rickenbacker 330 z roku 1983 a Fender Twin Reverb; na This Charming Man podľa neho kompresovaný Telecaster cez veľmi hlasný Twin, zdvojený s Rickenbackerom. Tu kompresor, čistý Twin a pružinový reverb.":
      "Johnny Marr's jangle: a 1983 Rickenbacker 330 and a Fender Twin Reverb; on This Charming Man, in his words, a compressed Telecaster through a very loud Twin, doubled with the Rickenbacker. Here a compressor, a clean Twin and a spring reverb.",
    "The Smiths – How Soon Is Now (tremolo)": "The Smiths – How Soon Is Now (tremolo)",
    "Rytmickú gitaru pustili cez štyri Fender Twin so zapnutým tremolom nastaveným na tempo (125 a 375 úderov za minútu) a reverb zosilňovačov pridal pulzu dĺžku. Tu Twin s tremolom 6,25 Hz (375 za minútu) a pružinovým reverbom – na skladbu nastav Tempo podľa hrania.":
      "The rhythm guitar was sent through four Fender Twins with their tremolo set to the tempo (125 and 375 beats per minute), and the amps' reverb gave the pulse sustain. Here a Twin with a 6.25 Hz tremolo (375 per minute) and a spring reverb – set the Rate to the song as you play.",
    "Fontaines D.C. – post-punk (štýl)": "Fontaines D.C. – post-punk (style)",
    "Conor Curley a Carlos O'Connell hrajú na Fender Twin Reverb s rovným EQ ako čistom základe pre pedále; O'Connell má na skreslenie predzosilňovač Soundgas 636p (zlom ako mikrofónny predzosilňovač Grampian) a pružinový reverb, Curley na hlučné party Echo Degrader. Tu surový zlom do čistého Twinu, pružina a špinavý delay.":
      "Conor Curley and Carlos O'Connell play Fender Twin Reverbs with a flat EQ as a clean base for pedals; O'Connell gets his drive from a Soundgas 636p preamp (breakup like a Grampian mic preamp) and a spring reverb, Curley uses an Echo Degrader for the noisy parts. Here a raw breakup into a clean Twin, a spring and a dirty delay.",
    "Superheaven – Jar (štýl)": "Superheaven – Jar (style)",
    "Taylor Madison vo videu Run For Cover: Jar nahrali cez hlavu Hiwatt Custom 100, obaja gitaristi s fuzzom Way Huge Swollen Pickle a Big Muff (na Jar „Op-Amp“ Big Muff), na rytmy Keeley RAT; gitary Jazzmaster. Tu Big Muff do britského zosilňovača s rezervou – hutný fuzz grunge.":
      "Taylor Madison in a Run For Cover video: Jar was recorded through a Hiwatt Custom 100 head, both guitarists used a Way Huge Swollen Pickle fuzz and a Big Muff (an 'Op-Amp' Big Muff on Jar), with a Keeley RAT for rhythm; Jazzmaster guitars. Here a Big Muff into a British amp with headroom – thick fuzz grunge.",
    "Have a Nice Life – Deathconsciousness (štýl)": "Have a Nice Life – Deathconsciousness (style)",
    "Album stál menej ako 1000 dolárov a veľa z neho Dan Barrett nahral cez malý vstavaný mikrofón notebooku – odtiaľ jeho povestný lo-fi zvuk (gitary podľa Tima Macugu vo vani). Tu fuzz, chorus, „notebookový“ zúžený zvuk a veľká, tmavá sála.":
      "The album cost under $1,000 and Dan Barrett recorded much of it through his laptop's small built-in mic – hence its notorious lo-fi sound (the guitars, per Tim Macuga, in a bathtub). Here fuzz, chorus, a narrow 'laptop' sound and a big, dark hall.",
    "Modern Baseball – emo (štýl)": "Modern Baseball – emo (style)",
    "Jake Ewald hrá na Telecasteroch a jeho stránka uvádza Fender Bandmaster Reverb z roku 1968, Brendan Lukens hral na Fender Twin Reverb (zdroje sú komunitné). Tu Fender na hranici zlomu – chrumkavý, priezračný emo a indie crunch.":
      "Jake Ewald plays Telecasters and his website lists a 1968 Fender Bandmaster Reverb; Brendan Lukens played a Fender Twin Reverb (community sources). Here a Fender on the edge of breakup – a crisp, transparent emo and indie crunch.",
    'DSBM (depresívny black metal)': 'DSBM (depressive black metal)',
    "Blade and Bath – Rotten in Loneliness (štýl)": "Blade and Bath – Rotten in Loneliness (style)",
    "Výbavu Denis Nidzelskiy nikde nezverejnil, preto je to zostavené podľa recenzií: od Rotten in Loneliness je tón namiesto „štrkového“ skreslenia hladší, čistejšie nahratý a menej skomprimovaný, piesne stoja na pomalých až stredných tremolo riffoch a gitary sú vrstvené. Ladenie E štandard (podľa tabulatúr). Tu hladký high-gain bez ostrých výšok, široko zdvojený, so sálou.":
      "Denis Nidzelskiy hasn't published his gear, so this is built from reviews: from Rotten in Loneliness the tone is smoother instead of the earlier 'gravelly' distortion, more cleanly recorded and less compressed, the songs rest on slow to mid-tempo tremolo riffs, and the guitars are layered. Tuning E standard (according to tabs). Here a smooth high-gain sound without harsh highs, widely doubled, with a hall.",
    "Blade and Bath – čisté intro (štýl)": "Blade and Bath – clean intro (style)",
    "Takmer každá skladba na Chains of Depression začína dlhým čistým alebo akustickým introm a Shot otvára „bezútešné“ brnkanie na čistú gitaru; na Brutal Fantasies sú čisté gitary primiešané aj pod skreslené. Efekty nie sú zdokumentované – tu čistý zosilňovač s mäkkými výškami, jemným delayom a veľkou sálou.":
      "Almost every track on Chains of Depression opens with a long clean or acoustic intro, and Shot opens with bleak clean strumming; on Brutal Fantasies clean guitars are also mixed in under the distorted ones. The effects are not documented – here a clean amp with soft highs, a light delay and a big hall.",
    "Blade and Bath – sólo (štýl)": "Blade and Bath – solo (style)",
    "Recenzie Brutal Fantasies chvália „snové“ vedúce melódie a emotívne sóla, fanúšikovia ich prirovnávajú ku Gilmourovi. Tu spevavé, hladké sólo s dlhým sustainom, delayom okolo 480 ms a sálou – zostavené podľa opisov, nie podľa známej výbavy.":
      "Reviews of Brutal Fantasies praise the dreamlike lead melodies and emotive solos, and fans compare them to Gilmour. Here a singing, smooth solo with long sustain, a delay of about 480 ms and a hall – built from these descriptions, not from known gear.",
    "Blade and Bath – Chains of Depression (štýl)": "Blade and Bath – Chains of Depression (style)",
    "Staršie albumy podľa recenzií: lo-fi produkcia, „takmer štrkové“ skreslenie, gitary nahlas a s obaľujúcim, až dusivým tónom, ktorý zakrýva detaily, a blackgaze atmosféra. Tu hrubšie skreslenie z pedála, zúžený lo-fi zvuk a hustá sála.":
      "The earlier albums according to reviews: lo-fi production, an 'almost gravelly' distortion, loud guitars with an enveloping, almost smothering tone that hides details, and a blackgaze atmosphere. Here a rougher pedal distortion, a narrowed lo-fi sound and a dense hall.",
    "Decalius – Dehumanizing Loneliness (štýl)": "Decalius – Dehumanizing Loneliness (style)",
    "Braulio Avelar Rodriguez nahráva všetko sám a výbavu nezverejnil. Recenzie: pomalé až stredné tempo s jednou opakovanou melódiou, „takmer heavy metalový“ gitarový tón v „zaprášenom“ lo-fi mixe, ktorý znie čisto nahratý a potom silno skomprimovaný. Ladenie E štandard (oficiálna tabulatúra Loneliness). Tu stredový Marshall, silný kompresor a zúžený zvuk so sálou.":
      "Braulio Avelar Rodriguez records everything himself and hasn't published his gear. Reviews: slow to mid tempo with one repeated melody, an 'almost heavy metal' guitar tone in a 'dusty' lo-fi mix that sounds cleanly recorded and then heavily compressed. Tuning E standard (official Loneliness tab). Here a mid-heavy Marshall, a strong compressor and a narrowed sound with a hall.",
    "Decalius – sólo (štýl)": "Decalius – solo (style)",
    "Sólo v štýle Decalius: spevavý, saturovaný tón s dlhým sustainom, delayom a sálou. Hodnoty zosilňovača vychádzajú z odhadu ToneAdapt pre sólo Hated by Life Itself (gain 8, výšky 7, mierne vyhĺbené stredy), ktorý sám uvádza, že presná výbava nie je známa.":
      "A Decalius-style solo: a singing, saturated tone with long sustain, delay and a hall. The amp values follow ToneAdapt's estimate for the Hated by Life Itself solo (gain 8, treble 7, slightly scooped mids), which itself says the exact gear is unknown.",
    // ---- automatic input
    'Automaticky prispôsobiť vstup a noise gate': 'Adjust input and noise gate automatically',
    'Vitrium si pre každú zvukovku zapamätá šum a silu tvojho hrania a podľa toho nastaví noise gate v každej predvoľbe. Keď sa šum zmení alebo zvukovka orezáva, upraví to sám.': 'For each sound card Vitrium remembers the noise and how hard you play, and sets the noise gate of every preset from that. When the noise changes or the sound card clips, it adjusts by itself.',
    'Strážiť úroveň mikrofónu vo Windows': 'Guard the Windows microphone level',
    'Keď ju zmení iný program (napríklad Discord), Vitrium ju vráti späť.': 'When another program (Discord, for example) changes it, Vitrium sets it back.',
    'Zvukovka orezávala – stíšil som mikrofón vo Windows na {db} dB a Vstup zosilnil, zvuk ostáva rovnaký.': 'The sound card was clipping – I turned the Windows microphone down to {db} dB and raised Input, so the sound stays the same.',
    'Vstup som nastavil sám podľa tvojho hrania: Vstup {g} dB, noise gate {t} dB. Presnejšie to urobí Nastavenia → Nastaviť vstup.': 'I set the input from your playing: Input {g} dB, noise gate {t} dB. Settings → Set up input does it more precisely.',
    'Šum na vstupe sa zmenil (teraz {n} dB) – noise gate som posunul na {t} dB.': 'The input noise changed (now {n} dB) – I moved the noise gate to {t} dB.',
    'Úroveň mikrofónu vo Windows zmenil iný program ({b} dB) – vrátil som ju na {a} dB. Ak sa to opakuje, vypni automatické nastavovanie mikrofónu v Discorde, Teams alebo Zoome.': 'Another program changed the Windows microphone level ({b} dB) – I set it back to {a} dB. If it keeps happening, turn off automatic microphone adjustment in Discord, Teams or Zoom.',
    // ---- tone match
    'Zladiť tón podľa nahrávky': 'Match tone to a recording',
    'Zladiť podľa nahrávky': 'Match to a recording',
    'Nastaví EQ tak, aby tvoj zvuk sedel na nahrávku': 'Sets the EQ so your sound matches a recording',
    'Vitrium porovná zvuk nahrávky s tvojím a nastaví EQ za zosilňovačom. Najlepšie funguje úsek, kde je gitara najviac počuť – riff alebo sólo bez spevu. Súbor zostáva v tvojom počítači.': 'Vitrium compares the recording with your sound and sets the EQ after the amp. It works best on a part where the guitar is loudest – a riff or a solo without vocals. The file stays on your computer.',
    'Nahrávka': 'Recording', 'Vybrať súbor…': 'Choose file…', 'Od': 'From', 'Dĺžka': 'Length', 'Prehrať úsek': 'Play section', 'Zastaviť': 'Stop',
    'Tvoj zvuk': 'Your sound',
    'Zapni zvuk, vyber predvoľbu, ktorá je nahrávke najbližšie, a zahraj to isté asi 10 sekúnd.': 'Turn the sound on, pick the preset closest to the recording and play the same part for about 10 seconds.',
    'Nahrať 10 s': 'Record 10 s', 'Výsledok': 'Result', 'nahrávka': 'recording', 'tvoj zvuk': 'your sound', 'tvoj zvuk s EQ': 'your sound with EQ',
    'Sila': 'Strength', 'Zavrieť': 'Close', 'Použiť na EQ': 'Apply to EQ',
    'Načítaj skladbu, zahraj to isté a Vitrium nastaví EQ tak, aby tvoj zvuk sedel na nahrávku.': 'Load a song, play the same part and Vitrium sets the EQ so your sound matches the recording.',
    'Načítavam…': 'Loading…', 'Tento súbor sa nedá prečítať (skús WAV, MP3 alebo FLAC).': 'This file cannot be read (try WAV, MP3 or FLAC).',
    'Hraj… zostáva {s} s': 'Play… {s} s left', 'Nahraté ({s} s).': 'Recorded ({s} s).',
    'Nepočul som skoro nič – zapni zvuk a hraj počas nahrávania.': 'I heard almost nothing – turn the sound on and play while it records.',
    'Nahrávanie pre zladenie už beží.': 'A tone match recording is already running.',
    'Počas nahrávania to nejde – najprv ho zastav.': 'This does not work while recording – stop the recording first.',
    'Teraz nahraj svoj zvuk (krok 2).': 'Now record your sound (step 2).', 'Vyber nahrávku (krok 1).': 'Choose a recording (step 1).',
    'Rozdiel od nahrávky: {a} dB → {b} dB. EQ: {eq}': 'Difference from the recording: {a} dB → {b} dB. EQ: {eq}',
    'EQ nastavený podľa nahrávky – ulož si to ako vlastnú predvoľbu.': 'EQ set from the recording – save it as your own preset.',
    'Test (bez zvukovky)': 'Test (no sound card)', 'Testovací vstup – umelá gitara': 'Test input – synthetic guitar',
    // ---- help (HTML)
    help1: '<b>Wiring:</b> guitar → sound card (USB interface with a “Hi-Z”/“Instrument” input) → PC. The microphone input of the PC works too, but with more noise.',
    help2: '<b>Headphones!</b> If your input is a laptop microphone and you play through speakers, it will start to howl (feedback).',
    help3: '<b>Input level:</b> strum hard – the Input meter should reach yellow and the red dot must not light up. The amps are computed like real circuits, so the input level matters: a weak input = less distortion. Adjust it with the <i>Input</i> knob.',
    help4: '<b>Miking the cabinet:</b> in the CABINET section drag the letter <b>A</b> (or <b>B</b>) across the speaker. The center gives the brightest, sharpest tone; toward the edge it gets darker and softer. Distance takes away bass, tilt takes away treble, “back” (on an open cabinet) is a dark, bassy tone with inverted phase. On a 4x12, click another speaker in the cabinet view.',
    help5: '<b>Two microphones:</b> turn on mic B and blend it with A (e.g. dynamic + ribbon). “Align phase” lines them up in time; switch it off to hear the real phase difference. The “Room” mic adds the room.',
    help6: '<b>Band presets</b> are approximations based on public information about their gear – not exact copies. A lot also comes from the guitar, pickups, tuning and above all your hands.',
    help7: '<b>Latency:</b> on Windows the browser adds 60 ms or more – no page code can fix that. On a PC use the <b>Vitrium</b> app (Vitrium.exe): the sound goes straight through the sound card driver.',
    help8: '<b>Lowest latency:</b> pick Driver <i>Vitrium Direct</i> at the top, then Input (where your guitar is) and Output (where your headphones are). While you play, Vitrium takes the sound cards for itself in 3 ms blocks (about 10 ms in total) – nothing to install or set up. Other programs (Spotify, Discord) cannot use them meanwhile. ASIO (e.g. ASIO4ALL) and WASAPI (about 30–40 ms) remain available.',
    help9: '<b>Knobs:</b> drag up/down with the mouse (finer with Shift), mouse wheel, double-click = default value.',
    help11: '<b>Effects:</b> WAH works as a pedal (the Pedal knob), as an auto-wah that follows your picking, or as an auto filter. PITCH adds an octave down or up, a fifth or doubling. For DRIVE, MODULATION, DELAY and REVERB pick the type in the drop-down – knobs that do nothing in that type are dimmed.',
    help12: '<b>Looper:</b> click <i>● Record</i>, play a phrase and click <i>▶ Play</i> – the phrase repeats and you can play over it. <i>● Overdub</i> adds another layer, <i>Stop</i> stops it, <i>Clear</i> starts over (up to 60 s). The looper sits after the effects, so changing your tone does not change the recorded loop.',
    help10: '<b>Your own IR:</b> in CABINET choose “Your own IR file” and load a .wav (e.g. a free IR pack).',
    foot: 'Vitrium runs entirely on your computer – nothing is sent to the internet. Brand names only describe a style; Vitrium is not affiliated with them and does not copy their products. Open source (MIT license).',
  };
  const KEY = 'vitrium.lang';
  let lang = 'en';
  try { const s = localStorage.getItem(KEY); lang = s === 'sk' ? 'sk' : 'en'; } catch (e) { lang = 'en'; }
  function tr(s, vars) {
    let r = lang === 'en' && typeof s === 'string' && Object.prototype.hasOwnProperty.call(EN, s) ? EN[s] : s;
    if (vars && typeof r === 'string') r = r.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m));
    return r;
  }
  // static texts of the page: [data-t] = plain text, [data-th="key"] = HTML by key, titles
  function translateDom(root) {
    document.documentElement.lang = lang;
    if (lang === 'sk') return;
    root.querySelectorAll('[data-t]').forEach((e) => { e.textContent = tr(e.textContent.trim()); });
    root.querySelectorAll('[data-th]').forEach((e) => { const h = EN[e.getAttribute('data-th')]; if (h) e.innerHTML = h; });
    root.querySelectorAll('[title]').forEach((e) => { e.title = tr(e.title); });
  }
  function setLang(l) { try { localStorage.setItem(KEY, l); } catch (e) { /* ignore */ } location.reload(); }
  return { get lang() { return lang; }, tr, translateDom, setLang, EN };
})();
