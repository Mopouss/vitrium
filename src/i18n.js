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
    'Rotačný reproduktor': 'Rotary speaker', 'Nosná': 'Carrier', 'Rýchlosť': 'Speed',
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
    'Zosilňovač v štýle Marshall JCM800 s overdrive pedálom ako „boostom“ – JCM800 sa spája s prvými albumami. Pri Rust in Peace zdroje uvádzajú inú zostavu (predzosilňovač od Bognera/Haflera + koncový VHT), takže to je len priblíženie.':
      'An amp in the style of a Marshall JCM800 with an overdrive pedal as a “boost” – the JCM800 is linked with the early albums. For Rust in Peace sources name a different rig (Bogner/Hafler preamp + VHT power amp), so this is only an approximation.',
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
    "Zosilňovač v štýle Marshall JCM800 vytočený naplno s overdrive pedálom ako „boostom“ – Slayer v 80. rokoch hrali na JCM800. Rýchle, ostré a suché. Ladenie: E♭ štandard.":
      "A Marshall JCM800 style amp cranked, with an overdrive pedal as a “boost” – Slayer played JCM800s in the 80s. Fast, sharp and dry. Tuning: E♭ standard.",
    "Metallica – …And Justice for All (štýl)": "Metallica – …And Justice for All (style)",
    "Extrémne vyhĺbené stredy a suchý, tesný zvuk v štýle Mesa/Boogie Mark IIC+ – album je známy takmer chýbajúcimi stredmi. Priblíženie.":
      "Extremely scooped mids and a dry, tight sound in the style of a Mesa/Boogie Mark IIC+ – the album is known for its almost missing mids. An approximation.",
    "Metallica – Black Album (štýl)": "Metallica – Black Album (style)",
    "Hutnejší a plnší zvuk s viac stredmi – pri Black Albume zdroje uvádzajú kombináciu Mesa/Boogie Mark IIC+ a Rectifier. Ladenie: E♭ štandard.":
      "A thicker, fuller sound with more mids – for the Black Album sources name a blend of Mesa/Boogie Mark IIC+ and Rectifier. Tuning: E♭ standard.",
    "Megadeth – Rust in Peace (štýl)": "Megadeth – Rust in Peace (style)",
    "Spevavý, stredový thrash s veľkou presnosťou. Pri tomto albume zdroje uvádzajú predzosilňovač Bogner/Hafler s koncovým VHT – tu je to priblíženie upraveným britským zosilňovačom.":
      "Singing, mid-heavy thrash with great precision. For this album sources name a Bogner/Hafler preamp with a VHT power amp – this is an approximation with a modded British amp.",
    "Anthrax / Testament – thrash rytmus (štýl)": "Anthrax / Testament – thrash rhythm (style)",
    "Klasický východo- a západopobrežný thrash rytmus: britský high-gain s boostom, tesné basy a výrazné stredy. Všeobecné priblíženie.":
      "Classic East and West Coast thrash rhythm: British high gain with a boost, tight bass and strong mids. A general approximation.",
    "Bay Area thrash – Exodus (štýl)": "Bay Area thrash – Exodus (style)",
    "Ostrý, agresívny thrash zo San Francisca 80. rokov v štýle Mesa/Boogie Mark s menej vyhĺbenými stredmi. Priblíženie.":
      "Sharp, aggressive 80s San Francisco thrash in the style of a Mesa/Boogie Mark with less scooped mids. An approximation.",
    "Kreator / Sodom – nemecký thrash (štýl)": "Kreator / Sodom – German thrash (style)",
    "Surový, ostrý a rýchly teutónsky thrash: nemecký high-gain s ostrými výškami a malým priestorom. Všeobecné priblíženie.":
      "Raw, sharp and fast Teutonic thrash: German high gain with sharp highs and a small room. A general approximation.",
    "Sepultura – Arise (štýl)": "Sepultura – Arise (style)",
    "Hutný, tmavší brazílsky thrash s nádychom death metalu zo začiatku 90. rokov. Priblíženie bez známej presnej aparatúry.":
      "Thick, darker Brazilian thrash with a death metal edge from the early 90s. An approximation without a known exact rig.",
    "Pantera – Cowboys from Hell (štýl)": "Pantera – Cowboys from Hell (style)",
    "Dimebag Darrell podľa známych zdrojov hral na tranzistorových zosilňovačoch Randall s ekvalizérom MXR nastaveným do „V“ – tu priblíženie s vyhĺbenými stredmi a tvrdou bránou. Ladenie: E♭ až D.":
      "According to well-known sources Dimebag Darrell played Randall solid-state amps with an MXR equalizer set in a “V” – an approximation with scooped mids and a hard gate. Tuning: E♭ down to D.",
    "Black Sabbath – Iommi (štýl)": "Black Sabbath – Iommi (style)",
    "Tony Iommi je známy zosilňovačmi Laney Supergroup s treble boosterom Dallas Rangemaster – tu britský crunch s boosterom: tmavý, hrubý zvuk zrodu heavy a doom metalu. Ladenie podľa albumu až C#.":
      "Tony Iommi is known for Laney Supergroup amps with a Dallas Rangemaster treble booster – here a British crunch with a booster: the dark, thick sound heavy and doom metal came from. Tuning down to C# depending on the album.",
    "Judas Priest – British Steel (štýl)": "Judas Priest – British Steel (style)",
    "Britský heavy metal na Marshalloch: stredy vpredu, ostrý attack, dvojité gitary. Priblíženie.":
      "British heavy metal on Marshalls: mids up front, a sharp attack, twin guitars. An approximation.",
    "Iron Maiden – NWOBHM (štýl)": "Iron Maiden – NWOBHM (style)",
    "Iron Maiden sú známi Marshallmi a dvojitými gitarovými melódiami. Stredný zisk, veľa stredov, jemný delay na melódie.":
      "Iron Maiden are known for Marshalls and twin guitar harmonies. Medium gain, lots of mids, a subtle delay for the melodies.",
    "Ozzy – Randy Rhoads (štýl)": "Ozzy – Randy Rhoads (style)",
    "Randy Rhoads hral na upravenom Marshalli s pedálom MXR Distortion+ – tu britský zosilňovač s distortion pedálom, výrazné stredy a jemný delay na sóla.":
      "Randy Rhoads played a modded Marshall with an MXR Distortion+ pedal – here a British amp with a distortion pedal, strong mids and a light delay for solos.",
    "Dio / Rainbow – klasický heavy (štýl)": "Dio / Rainbow – classic heavy (style)",
    "Klasický heavy metal a hard rock 70. a 80. rokov: britský crunch vytočený naplno, plate reverb. Ritchie Blackmore je známy upravenými Marshallmi. Priblíženie.":
      "Classic 70s and 80s heavy metal and hard rock: a cranked British crunch and a plate reverb. Ritchie Blackmore is known for modded Marshalls. An approximation.",
    "Motörhead – rock'n'roll (štýl)": "Motörhead – rock'n'roll (style)",
    "Surový Marshall vytočený naplno, veľa stredov a žiadne efekty – špinavý, rýchly rock'n'roll. Priblíženie.":
      "A raw Marshall cranked all the way, lots of mids and no effects – dirty, fast rock'n'roll. An approximation.",
    "Helloween / Blind Guardian – power metal (štýl)": "Helloween / Blind Guardian – power metal (style)",
    "Klasický európsky power metal: plný, stredový high-gain na rýchle riffy aj melódie, dvojité gitary a delay. Všeobecné priblíženie.":
      "Classic European power metal: a full, mid-rich high gain for fast riffs and melodies, twin guitars and delay. A general approximation.",
    "Power metal – sólo (štýl)": "Power metal – lead (style)",
    "Spevavé, hladké sólo s dlhým sustainom, stereo delayom a sálou – na rýchle shred pasáže aj melódie.":
      "A singing, smooth lead with long sustain, a stereo delay and a hall – for fast shred passages and melodies.",
    "Sabaton – moderný power metal (štýl)": "Sabaton – modern power metal (style)",
    "Tesný, mohutný moderný power metal s dvojitými gitarami a nemeckým high-gainom. Všeobecné priblíženie.":
      "Tight, massive modern power metal with twin guitars and German high gain. A general approximation.",
    "DragonForce – shred (štýl)": "DragonForce – shred (style)",
    "Rýchle shred sóla: veľa zisku a sustainu, ostrejšie výšky, stereo delay a veľká sála. Všeobecné priblíženie.":
      "Fast shred leads: lots of gain and sustain, brighter highs, a stereo delay and a big hall. A general approximation.",
    "Black metal – nórsky 90s (štýl)": "Black metal – 90s Norway (style)",
    "Tenký, bzučivý a ostrý zvuk raného nórskeho black metalu (Darkthrone, Mayhem, Immortal) s veľkou sálou na tremolo picking. Aparatúry kapiel sú málo zdokumentované – je to všeobecné priblíženie.":
      "The thin, buzzing and sharp sound of early Norwegian black metal (Darkthrone, Mayhem, Immortal) with a big hall for tremolo picking. The bands’ gear is poorly documented – a general approximation.",
    "Burzum – Filosofem (štýl)": "Burzum – Filosofem (style)",
    "Podľa často citovaných rozhovorov boli gitary nahraté cez fuzz pedál a zosilňovač z hi-fi zostavy – tu sustain fuzz do čistého tranzistorového zosilňovača: tmavý, bzučivý závoj.":
      "According to often-quoted interviews the guitars were recorded through a fuzz pedal and a hi-fi stereo amp – here a sustain fuzz into a clean solid-state amp: a dark, buzzing veil.",
    "Emperor – symfonický black (štýl)": "Emperor – symphonic black (style)",
    "Hustá, hutnejšia stena high-gainu pre symfonický black metal s dlhou sálou. Všeobecné priblíženie.":
      "A dense, thicker wall of high gain for symphonic black metal with a long hall. A general approximation.",
    "Atmosférický black metal (štýl)": "Atmospheric black metal (style)",
    "Zvuk ako „stena hmly“ na dlhé tremolo pasáže: high-gain, delay a veľmi dlhá sála (Wolves in the Throne Room, Agalloch). Všeobecné priblíženie.":
      "A “wall of fog” for long tremolo passages: high gain, delay and a very long hall (Wolves in the Throne Room, Agalloch). A general approximation.",
    "Behemoth – blackened death (štýl)": "Behemoth – blackened death (style)",
    "Masívny, tesný a temný zvuk na hranici black a death metalu: nemecký high-gain, vyhĺbené stredy, tvrdá brána. Všeobecné priblíženie.":
      "A massive, tight and dark sound between black and death metal: German high gain, scooped mids, a hard gate. A general approximation.",
    "Švédsky death – HM-2 „motorová píla“ (štýl)": "Swedish death – HM-2 “chainsaw” (style)",
    "Entombed, Dismember a ďalší švédski death metalisti sú známi pedálom Boss HM-2 so všetkými gombíkmi naplno – „motorová píla“. Tu distortion pedál a ekvalizér, ktorý napodobňuje jeho vyzdvihnuté basy a vysoké stredy.":
      "Entombed, Dismember and other Swedish death metal bands are known for the Boss HM-2 pedal with every knob maxed – the “chainsaw”. Here a distortion pedal and an equalizer that imitates its boosted lows and upper mids.",
    "Floridský death metal (štýl)": "Florida death metal (style)",
    "Tesný, ťažký a stredový death metal z Floridy (Morbid Angel, Obituary, Deicide) v podladení. Všeobecné priblíženie.":
      "Tight, heavy, mid-rich death metal from Florida (Morbid Angel, Obituary, Deicide) in a low tuning. A general approximation.",
    "Cannibal Corpse – brutálny death (štýl)": "Cannibal Corpse – brutal death (style)",
    "Veľmi tesný, agresívny a hutný death metal s tvrdou bránou na rýchle palm-mute riffy. Všeobecné priblíženie.":
      "Very tight, aggressive and thick death metal with a hard gate for fast palm-muted riffs. A general approximation.",
    "Doom metal – fuzz (štýl)": "Doom metal – fuzz (style)",
    "Pomalý, tmavý a obrovský doom a stoner zvuk (Electric Wizard, Sleep): sustain fuzz do „oranžového“ zosilňovača a priestor. Všeobecné priblíženie.":
      "Slow, dark and huge doom and stoner sound (Electric Wizard, Sleep): a sustain fuzz into an “orange” amp and space. A general approximation.",
    "Korn – nu metal (štýl)": "Korn – nu metal (style)",
    "Pri prvých albumoch Korn zdroje uvádzajú Mesa/Boogie Triple Rectifier a 7-strunové gitary v ladení A. Vyhĺbené stredy, hutné basy.":
      "For Korn’s first albums sources name a Mesa/Boogie Triple Rectifier and 7-string guitars tuned to A. Scooped mids, thick lows.",
    "System of a Down (štýl)": "System of a Down (style)",
    "Hutný, stredovejší Rectifier zvuk na rýchle riffy v drop C. Daron Malakian je spájaný so zosilňovačmi Mesa/Boogie. Priblíženie.":
      "A thick, more mid-heavy Rectifier sound for fast riffs in drop C. Daron Malakian is associated with Mesa/Boogie amps. An approximation.",
    "Slipknot (štýl)": "Slipknot (style)",
    "Agresívny, tesný a hutný moderný metal v drop B s overdrive boostom. Všeobecné priblíženie.":
      "Aggressive, tight and thick modern metal in drop B with an overdrive boost. A general approximation.",
    "Tool – Adam Jones (štýl)": "Tool – Adam Jones (style)",
    "Adam Jones podľa známych zdrojov kombinuje Diezel VH4, Marshall Silver Jubilee a Mesa/Boogie – tu nemecký high-gain so stredmi a miestnosťou.":
      "According to well-known sources Adam Jones combines a Diezel VH4, a Marshall Silver Jubilee and a Mesa/Boogie – here German high gain with mids and room.",
    "Rammstein (štýl)": "Rammstein (style)",
    "Tesné, mohutné riffy v drop C so širokými dvojitými gitarami; zdroje uvádzajú zosilňovače Mesa/Boogie a Engl. Priblíženie.":
      "Tight, massive riffs in drop C with wide twin guitars; sources name Mesa/Boogie and Engl amps. An approximation.",
    "Gojira (štýl)": "Gojira (style)",
    "Tesný, perkusívny a stredový moderný metal; zdroje uvádzajú zosilňovače EVH 5150III a Mesa/Boogie Mark. Priblíženie.":
      "Tight, percussive, mid-rich modern metal; sources name EVH 5150III and Mesa/Boogie Mark amps. An approximation.",
    "Meshuggah / djent (štýl)": "Meshuggah / djent (style)",
    "Extrémne tesný „djent“ s overdrive boostom, vyrezanými basami pod 100 Hz a tvrdou bránou. Meshuggah hrajú na 8-strunových gitarách. Priblíženie.":
      "Extremely tight “djent” with an overdrive boost, lows below 100 Hz cut and a hard gate. Meshuggah play 8-string guitars. An approximation.",
    "Lamb of God – groove (štýl)": "Lamb of God – groove (style)",
    "Tesný, „chrumkavý“ groove metal so stredmi na rýchle palm-mute riffy. Všeobecné priblíženie.":
      "Tight, crunchy groove metal with mids for fast palm-muted riffs. A general approximation.",
    "Avenged Sevenfold – sólo (štýl)": "Avenged Sevenfold – lead (style)",
    "Spevavé, hladké metalcore/heavy sólo s delayom a sálou. Všeobecné priblíženie.":
      "A singing, smooth metalcore/heavy lead with delay and a hall. A general approximation.",
    "Metalcore – rytmus (štýl)": "Metalcore – rhythm (style)",
    "Moderný metalcore (Killswitch Engage, Architects, Bring Me the Horizon): tesné, jasné riffy s overdrive boostom a širokými gitarami. Všeobecné priblíženie.":
      "Modern metalcore (Killswitch Engage, Architects, Bring Me the Horizon): tight, bright riffs with an overdrive boost and wide guitars. A general approximation.",
    "Linkin Park (štýl)": "Linkin Park (style)",
    "Hutné nu metalové gitary v drop C# s Rectifier charakterom a širokým stereom. Všeobecné priblíženie.":
      "Thick nu metal guitars in drop C# with a Rectifier character and wide stereo. A general approximation.",
    "AC/DC – Back in Black (štýl)": "AC/DC – Back in Black (style)",
    "AC/DC sú známi Marshallmi Super Lead (Plexi) s nízkym ziskom vytočenými na hlasitosť a bez pedálov. Viac skreslenia dá silnejší úder.":
      "AC/DC are known for Marshall Super Lead (Plexi) amps with low gain, turned up loud, and no pedals. Hit harder for more grit.",
    "Led Zeppelin – Page (štýl)": "Led Zeppelin – Page (style)",
    "Jimmy Page je spájaný so zosilňovačmi Marshall Super Lead a v ranom období Supro – tu britský crunch s veľkou miestnosťou.":
      "Jimmy Page is associated with Marshall Super Lead amps and, early on, Supro – here a British crunch with a big room.",
    "Guns N' Roses – Slash (štýl)": "Guns N' Roses – Slash (style)",
    "Slash nahral Appetite for Destruction na upravenom Marshalli s Les Paulom – tu JCM800 s výraznými stredmi a plate reverbom na sóla.":
      "Slash recorded Appetite for Destruction with a modded Marshall and a Les Paul – here a JCM800 with strong mids and a plate reverb for solos.",
    "Deep Purple – Blackmore (štýl)": "Deep Purple – Blackmore (style)",
    "Ostrý, spevavý hard rock 70. rokov: britský crunch s treble boostom. Ritchie Blackmore je známy upravenými Marshallmi. Priblíženie.":
      "Sharp, singing 70s hard rock: a British crunch with a treble boost. Ritchie Blackmore is known for modded Marshalls. An approximation.",
    "Cream – Clapton „woman tone“ (štýl)": "Cream – Clapton “woman tone” (style)",
    "Eric Clapton v Cream: Marshall a Gibson s ubraným tónovým gombíkom na krku – tmavý, spevavý „woman tone“. Tu stiahnutými výškami.":
      "Eric Clapton in Cream: a Marshall and a Gibson with the neck tone knob rolled off – the dark, singing “woman tone”. Here with the highs pulled down.",
    "Santana (štýl)": "Santana (style)",
    "Carlos Santana je známy zosilňovačmi Mesa/Boogie Mark I a neskôr Dumble – hladké, spevavé sólo s veľkým sustainom.":
      "Carlos Santana is known for Mesa/Boogie Mark I and later Dumble amps – a smooth, singing lead with lots of sustain.",
    "Stevie Ray Vaughan – texaský blues (štýl)": "Stevie Ray Vaughan – Texas blues (style)",
    "SRV je známy zosilňovačmi Fender a Ibanez Tube Screamerom – tu americký čistý zosilňovač na hranici crunchu s overdrivom a pružinovým reverbom.":
      "SRV is known for Fender amps and an Ibanez Tube Screamer – here an American clean amp on the edge of breakup with an overdrive and a spring reverb.",
    "ZZ Top / garážový blues rock (štýl)": "ZZ Top / garage blues rock (style)",
    "Hutný, chlpatý blues rock: malé tweed kombo vytočené naplno s fuzzom. Všeobecné priblíženie (aj Black Keys, Jack White).":
      "Fat, hairy blues rock: a small tweed combo cranked with a fuzz. A general approximation (also Black Keys, Jack White).",
    "U2 – The Edge (štýl)": "U2 – The Edge (style)",
    "Vox AC30 a delay na bodkovanú osminu – podstata zvuku The Edge. Čas delayu nastav TAP-om na tri štvrtiny doby (napr. 120 BPM = 375 ms).":
      "A Vox AC30 and a dotted-eighth delay – the core of The Edge’s sound. Tap the delay time to three quarters of a beat (e.g. 120 BPM = 375 ms).",
    "Dire Straits – Knopfler (štýl)": "Dire Straits – Knopfler (style)",
    "Čistý, kompresovaný a mierne „pískavý“ zvuk Stratocastera hraného prstami – v štýle Marka Knopflera.":
      "A clean, compressed, slightly “quacky” Stratocaster sound played with the fingers – in the style of Mark Knopfler.",
    "Nirvana – Nevermind (štýl)": "Nirvana – Nevermind (style)",
    "Kurt Cobain je spájaný s pedálmi Boss DS-1/DS-2 a pri Nevermind s predzosilňovačom Mesa/Boogie – tu distortion pedál do zosilňovača, surový a hlasný refrén.":
      "Kurt Cobain is associated with Boss DS-1/DS-2 pedals and, on Nevermind, a Mesa/Boogie preamp – here a distortion pedal into an amp, a raw and loud chorus.",
    "Nirvana – čistý s chorusom (štýl)": "Nirvana – clean with chorus (style)",
    "Čistá, „vodnatá“ gitara s chorusom do sloky – v štýle Come as You Are (Cobain je spájaný s pedálom Electro-Harmonix Small Clone).":
      "A clean, “watery” guitar with chorus for the verse – in the style of Come as You Are (Cobain is associated with the Electro-Harmonix Small Clone).",
    "Soundgarden / Alice in Chains (štýl)": "Soundgarden / Alice in Chains (style)",
    "Hutný, tmavý a stredový seattleský grunge v drop D. Všeobecné priblíženie.":
      "Thick, dark, mid-rich Seattle grunge in drop D. A general approximation.",
    "Foo Fighters (štýl)": "Foo Fighters (style)",
    "Hlasný, plný rockový refrén s veľa stredmi a širokými dvojitými gitarami. Všeobecné priblíženie.":
      "A loud, full rock chorus with lots of mids and wide twin guitars. A general approximation.",
    "Green Day – punk rock (štýl)": "Green Day – punk rock (style)",
    "Hutný, stredový punk rock na powerakordy – Billie Joe Armstrong je známy upraveným Marshallom. Priblíženie.":
      "Thick, mid-rich punk rock for power chords – Billie Joe Armstrong is known for a modded Marshall. An approximation.",
    "Radiohead (štýl)": "Radiohead (style)",
    "Zvonivý crunch britského komba s delayom a priestorom na indie a art rock. Všeobecné priblíženie.":
      "A chiming British combo crunch with delay and space for indie and art rock. A general approximation.",
    "Muse – fuzz (štýl)": "Muse – fuzz (style)",
    "Obrovský, syntetický oktávový fuzz na riffy – v štýle Muse. Všeobecné priblíženie.":
      "A huge, synth-like octave fuzz for riffs – in the style of Muse. A general approximation.",
    "Red Hot Chili Peppers – Frusciante (štýl)": "Red Hot Chili Peppers – Frusciante (style)",
    "Funky, priezračný crunch na akordy a melódie – John Frusciante je spájaný s Marshallmi a Fendermi. Priblíženie.":
      "A funky, transparent crunch for chords and melodies – John Frusciante is associated with Marshall and Fender amps. An approximation.",
    "Arctic Monkeys / indie rock (štýl)": "Arctic Monkeys / indie rock (style)",
    "Suchý, stredový indie rock crunch z „oranžového“ zosilňovača s jemným fuzzom. Všeobecné priblíženie.":
      "A dry, mid-rich indie rock crunch from an “orange” amp with a touch of fuzz. A general approximation.",
    "Oasis – britpop stena (štýl)": "Oasis – Britpop wall (style)",
    "Hustá stena britpopových gitár s veľa stredmi a širokými dvojitými stopami. Všeobecné priblíženie.":
      "A dense wall of Britpop guitars with lots of mids and wide double-tracking. A general approximation.",
    "Post-rock – crescendo (štýl)": "Post-rock – crescendo (style)",
    "Čisté, zvonivé tóny s dlhým delayom a obrovskou sálou na budovanie gradácií (Explosions in the Sky, Mogwai). Všeobecné priblíženie.":
      "Clean, chiming notes with a long delay and a huge hall for building crescendos (Explosions in the Sky, Mogwai). A general approximation.",
    "Country – chicken pickin' (štýl)": "Country – chicken pickin' (style)",
    "Jasný, kompresovaný Telecaster zvuk s krátkym „slapback“ delayom – klasický country.":
      "A bright, compressed Telecaster sound with a short “slapback” delay – classic country.",
    "Neo-soul / R&B čistý (štýl)": "Neo-soul / R&B clean (style)",
    "Teplý, okrúhly čistý zvuk s pomalým chorusom a plate reverbom na akordy a „licky“.":
      "A warm, round clean sound with a slow chorus and a plate reverb for chords and licks.",
    "John Mayer – čistý (štýl)": "John Mayer – clean (style)",
    "Plný, „sklenený“ čistý zvuk na hranici crunchu – John Mayer je spájaný so zosilňovačmi Dumble a Two-Rock. Priblíženie.":
      "A full, “glassy” clean on the edge of breakup – John Mayer is associated with Dumble and Two-Rock amps. An approximation.",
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
