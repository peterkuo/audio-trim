# audio-trim

A pure local Web Audio waveform trimmer and ringtone exporter for iPhone, iPad, Android phones and tablets, and desktop browsers. Drop MP3, WAV, M4A, or OGG files — or try the built-in synthesized demo chime — trim with dual waveform handles (0.1s precision), preview selections with loop playback, shape Fade In / Fade Out curves, apply peak normalization (−0.3 dBFS), and export a standard 16-bit PCM WAV file directly in your browser. Zero upload, offline ready.

Planned public site (pending GH publisher release): `https://peterkuo.github.io/audio-trim/`
Shared public directory: `https://peterkuo.github.io/webApps/`

## Privacy & Page Views

Audio decoding, waveform rendering, fading, normalization, and WAV export run 100% locally in your browser. No audio data leaves your device.

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/audio-trim/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, user input, and audio files. Local previews, offline launches, and downloaded files skip counting.

## Updates and Offline Use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy. Use **? → Check for updates and install** in the installed app to upgrade it. If you have loaded your own audio file, reopening after export avoids losing in-progress edits. Both modes can use their last complete copy offline.

With the page focused, use Ctrl+S, ⌘S, or **? → Download offline HTML** to save a fixed single-file HTML snapshot that works completely offline even via `file://`.

For iPhone and iPad, use Safari’s Share menu and Add to Home Screen. For Android phones and tablets, open Chrome’s menu and choose Install or Add to Home screen.

## Languages (Beta)

Universal chrome (help, update hints, version history, install guides, and feedback links) covers all 18 languages. Audio-trim specific UI strings currently ship in **Traditional Chinese (`zh-TW`)** and **English (`en`)** with safe English fallback until the GA 18-language translation pass. All 18 localized directory names are populated in `tools/directory-names.json`.

## Version History

Open Help (?) and expand **Version history** while online. On an authorized release, `node tools/publish.mjs` archives the previous published build and keeps the preview number.

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root.

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Open [the local preview](http://127.0.0.1:4173/). Static & smoke checks from `../webapp-kit`:

```sh
node ../webapp-kit/tools/stability-lint.mjs audio-trim
node ../webapp-kit/tools/stability-smoke.mjs audio-trim
```

## Author and License

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
