# Vitrium community kit

Everything needed to start the Discord server, the TikTok and Instagram profiles and the first ad.
English first (like the app), with a corner for Slovak and Czech players.

## Discord server

**Name:** Vitrium · **Icon:** `docs/profile.png` (the V without the glowing frame) · **Banner:** the splash picture (`app/splash.bmp` as PNG)

**Live (2026-12-01):** permanent invite https://discord.gg/ejsuykPdVW · Onboarding on ("What do you play?" → genre roles,
all 11 channels default) · AutoMod: mention spam, spam content, 7 scam phrases.

Turn on *Community* (Server Settings → Enable Community): it gives a rules screen, announcement channels,
forum channels and onboarding.

### Channels

| Category | Channel | Type | Purpose |
|---|---|---|---|
| Start | `#welcome` | text, read-only | the welcome message below |
| Start | `#rules` | text, read-only | the rules below (also set as the Community rules channel) |
| Start | `#announcements` | announcement, read-only | new versions, with the link to the Releases page |
| Community | `#general` | text | everything about guitars and Vitrium |
| Community | `#introduce-yourself` | text | who you are, what you play, your gear |
| Community | `#slovensko-cesko` | text | Slovak and Czech |
| Vitrium | `#help` | forum | "it doesn't work" – one post per problem; tags: *sound card*, *latency*, *noise*, *crash*, *solved* |
| Vitrium | `#ideas` | forum | feature wishes; tags: *amp*, *effect*, *preset*, *UI*, *planned*, *done* |
| Vitrium | `#presets` | forum | share your own presets (Export → attach the .json); tags by genre |
| Showcase | `#your-playing` | text, media | clips recorded with Vitrium's Record button |
| Showcase | `#setups` | text, media | photos of your guitar, interface, desk |
| Voice | `Jam room` | voice | play together, listen to each other |
| Voice | `Hangout` | voice | talk |

### Roles

- **Creator** – you (all permissions)
- **Moderator** – trusted helpers: manage messages, timeout members
- **Tester** – people who try new versions before release (can see a hidden `#testing` channel)
- **Member** – everyone after accepting the rules
- Genre roles (picked in onboarding, only for fun and finding people): Metal · Rock · DSBM / Black · Clean / Indie · Blues

### Onboarding question

"What do you play?" – multiple choice, gives the genre roles above.

### Welcome message (`#welcome`)

> **Welcome to Vitrium** 🎸
> Vitrium is a free, open-source guitar amp and effects for your PC – real amp models, cabinets, 130+ presets
> (band presets checked against real rigs), low latency and no internet needed.
>
> **Download:** (Releases link)
> **Stuck?** Open a post in `#help` with your sound card, how your guitar is plugged in and what you hear.
> **Made a preset you love?** Export it and share it in `#presets`.
> **Recorded something?** Post it in `#your-playing`.
>
> Vitrium is made by one person in Slovakia. Ideas go to `#ideas` – a lot of what's in the app came from players.

### Rules (`#rules`)

1. Be kind. No insults, hate, harassment or discrimination.
2. No spam, self-promotion or unrelated links outside `#your-playing`.
3. Help questions go to `#help`, one post per problem.
4. Share only presets, recordings and pictures you made yourself.
5. No pirated software, cracked plugins or illegal downloads.
6. English in all channels except `#slovensko-cesko`.
7. Moderators have the last word. Breaking the rules means a warning, then a timeout, then a ban.

### AutoMod (Server Settings → AutoMod)

- Block mention spam (more than 5 mentions).
- Block suspected spam content.
- Keyword filter: common scam phrases ("free nitro", "steam gift").

## TikTok and Instagram

**Handles:** Instagram `@vitrium.amp` (creator account, category Digital creator). TikTok is still `@vitrium81` –
change it to `@vitrium.amp` in the phone app (the TikTok website refused every new username on 2026-12-01).

**Profile picture:** the V logo on black (`docs/logo.png`).

**Bio (TikTok, 80 characters):**
> Free guitar amp for your PC 🎸 Plug in. Play. No subscription.

**Bio (Instagram):**
> Vitrium – free guitar amp & effects for your PC
> 130+ presets · band tones checked against real rigs · open source
> ↓ download & Discord

**Link in bio:** one page with Download + Discord (GitHub Pages, free).

### First 10 posts

1. **The ad** (see below).
2. "Laptop mic jack → metal tone": plug in with a splitter, play clean, switch to a metal preset.
3. **Noise reduction before / after**: the same riff with Odšumenie 0 and 8.
4. **Tone match**: load a song, record 10 s, the EQ curve snaps onto the recording.
5. "How does Blade and Bath sound in Vitrium?" – the DSBM presets, clean intro → distorted.
6. **Preset roulette**: arrows ‹ › through 10 presets, one riff each (fast cuts).
7. **Knob ASMR**: close-up of the glass UI, turning gain/treble, slow and smooth.
8. "Killswitch like Buckethead": the stutter effect on a fast riff.
9. **Recording a riff** with the Record button, then playing it back.
10. "It's free. Here's why." – you, 15 s, talking to the camera.

Posting: 3–4 a week, 15–30 s, vertical 9:16, sound on, first second already playing (no intro).

## The ad (9:16, about 20 s)

An original spot in the spirit of modern music-app ads: dark background, the glass UI floating, every cut on the
beat of a real riff played through Vitrium.

| Time | Picture | Text on screen |
|---|---|---|
| 0.0–1.5 s | The V pours in like liquid (the splash animation), first chord hits | – |
| 1.5–4 s | The glass panels slide in one by one on the beat | *Your PC is the amp.* |
| 4–8 s | Preset arrows click through clean → crunch → metal, the background tint changes with each amp | *130+ presets* |
| 8–11 s | Close-up: a knob turns, the meter jumps | *Real amp models. Low latency.* |
| 11–14 s | Tone match curve snaps onto the recording | *Match any tone* |
| 14–17 s | Noise reduction: noisy waveform gets clean | *No noise. No subscription.* |
| 17–20 s | Logo on black, slow glass shine | *Vitrium – free on PC* + link |

**Needed from you:** a 20-second riff recorded with Vitrium's Record button (clean part, then heavy), so the ad
sounds like the real app. The picture can be made from the app itself (scripted screen capture) and put
together with ffmpeg.
