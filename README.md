# Relay

Practice job interviews out loud, get honest feedback, and keep track of everywhere you've applied. Free and open source, for Mac, Windows and Linux.

![Relay's home screen: the next interview, and a globe with the logo of every company you applied to](docs/home.jpg)

An interviewer talks with you using the voice mode of an app you already have: ChatGPT, Claude or Gemini. Relay writes their brief, keeps the clock, coaches you while you talk, gives you a whiteboard and a code editor, and turns the session into feedback you can act on. It covers behavioral, case, finance, sales, product, teaching, medical school and software interviews, and it can build one from any job posting.

**[Download Relay](https://github.com/eli-manning/relay/releases/latest)**

## Install

| | Download | First time you open it |
|---|---|---|
| **Mac** (Apple silicon, macOS 14.4 or later) | `Relay-Mac.dmg` | Drag Relay to Applications and open it. macOS blocks it, because Relay isn't notarized by Apple. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. |
| **Windows** | `Relay-…-Windows-x64.exe` | SmartScreen may say it doesn't recognize the app. Click **More info**, then **Run anyway**. |
| **Linux** | `.deb` or `.AppImage` | On Ubuntu 24.04 or later, use the `.deb`. |

### Or install it with one command

**Mac or Linux**, in Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/eli-manning/relay/main/install.sh | sh
```

**Windows**, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/eli-manning/relay/main/install.ps1 | iex
```

**Homebrew**, on a Mac:

```bash
brew install eli-manning/tap/relay-interview
```

The first two download the latest release, check it, install it and, on a Mac or Windows, open it. Installed this way, Relay usually opens without the warnings in the table above. With Homebrew, macOS still asks you to click **Open Anyway** the first time. You can read [install.sh](install.sh) and [install.ps1](install.ps1) before you run them.

Only download Relay from this page or with these commands. After that it keeps itself up to date: new versions download in the background and install when you restart it. You can turn that off in **Settings → Updates**.

## Coding interviews

Choose **Coding language** during setup. Relay remembers your choice and gives the interviewer the language and solution filename. Switching languages in the room keeps a separate draft for each one. The shared folder keeps previous solution files. The current filename is in `language.txt`.

| Where code runs | Languages |
|---|---|
| Built into Relay | Python, JavaScript, TypeScript (transpiled without type checking), Lua |
| Mac with local tools | C, C++, Objective-C, Swift, Java, Kotlin, C#, F#, Go, Rust, Ruby, Bash, Perl |
| Editor and interview feedback only | PHP, Dart, Scala, R, Julia, Haskell, Clojure, OCaml, Groovy |

SQL interviews use their own SQLite database. **Run tests** checks the supplied `solve` function on Longest repeat-free stretch, Meeting rooms, Fewest hops and Balanced streaks. Leave the entry point to Relay for these exercises. For a free-form Java program use class `Main`.

Run only code you trust. Local runs use macOS sandbox-exec with temporary files, no network access, and time and output limits. Bash supports built-ins without child processes. The Mac runner looks for Apple's Command Line Tools, Homebrew OpenJDK, Kotlin from Homebrew or IntelliJ IDEA or Android Studio, the standard .NET SDK, stable Rust from rustup or Homebrew, Go under /usr/local/go, ~/.local/opt/go or Homebrew, and the system Ruby, Bash and Perl. Relay does not install compilers. Run `node tests/local-code.mjs java cpp` to check specific tools or omit the names to check all.

## Let your AI help

Claude, ChatGPT and Gemini can add jobs from a posting, set up the rounds, fill in your stories and grade your interviews. In Relay, open **Settings → Your AI apps** and press **Connect**, then restart that app and try:

> Add this job to Relay and set up my interviews: *(paste the posting)*

Prefer a terminal? Press **Add command** on the same page, then:

```bash
relay connect            # add Relay to every AI app on this computer
relay connect --status   # see which ones have it
relay apply "Duolingo" "Learning designer" --next 2027-01-15
relay help
```

## Your first practice

1. Open Relay and choose **Practice**. Pick an interview, an interviewer and the voice app you use. On a Mac that's the ChatGPT or Claude app, or Google's Antigravity app for Gemini, signed in to your account. On Windows and Linux, Relay opens the voice site in its own window.
2. Press **Start**. Relay asks for a few permissions, each once:
   - **Microphone** and **Speech Recognition**, for your transcript
   - **Screen & System Audio Recording**, to hear the interviewer's voice
   - **Accessibility** (Mac), to press Send and Voice in the voice app for you
3. Talk. When you end the interview, grade it with your own AI in one click, or copy and paste.

To look around first, turn on sample data in **Settings**. You can remove it in one click.

The interviewer can read your code and draw on the whiteboard when the voice app can open files on your computer, such as Claude with file access. Otherwise, paste your code into the chat.

## What's in it

- **23 interview types**: behavioral, recruiter screen, "tell me about yourself", offer negotiation, consulting case, market sizing, finance technical, sales role-play, product sense, product analytics, medical school MMI, teaching demo, research interviews, coding, Learning and Decomposition interviews, system design, object-oriented design, debugging, ML system design, SQL (against a live practice database), data science, and custom interviews from any job description. Each has its own phases, rubric, checklist, framework and brief (`src/ui/tracks.js`).
- **Five 3D interviewers**. Owen, Ada, Taro, Alex and Lena use local facial animation driven by the voice app’s audio. Each interviewer remembers a separate voice for each provider.
- **Live coaching** (coached mode): a checklist that ticks itself from what you say, gentle nudges for long silences, rushing, filler words, monologues and skipped steps, a "Stuck?" ladder, live pace/filler/talk-share meters, and phase tips. Realistic mode hides all of it until the review.
- **On-device transcript** for both you (microphone) and the interviewer (the voice audio Relay follows): Apple speech recognition on the Mac, a local Whisper model (whisper-base.en, downloaded once, about 75 MB) on Windows and Linux.
- **Review**: scores per rubric dimension (graded by your own AI subscription from a request Relay writes), self-rating for calibration, communication metrics (pace, fillers, hedges, talk share, silences, monologues), checklist results, coach notes, an event timeline, code replay, the whiteboard, a highlighted transcript and Markdown export.
- **Home**: what to do next, one button to do it, and a globe with the logo of every company you've applied to. Zoom in and crowded cities spread out. It works the same with interviews booked, with only applications, and with nothing yet. Return starts the practice.
- **Progress**: score, filler word and pace trends, your weakest skills, the days you practiced, a weekly goal and every past interview.
- **Jobs and their interviews**: a board, a calendar (interviews, answer-by dates and suggested prep days) and a globe. One application can cover several cities. Each job has its own page with its interview loop. Practicing a round tells the interviewer which round of the loop this is, what to focus on, which questions earlier sessions already asked (so you get new ones) and what earlier feedback said to work on. After a review, "Same round, new questions" or "Next round" continues the loop.
- **Connect your AI (MCP and CLI)**: `relay mcp` is an MCP server for Claude, Codex or any MCP app, and `relay` does the same from a terminal: `relay status`, `relay track`, `relay sessions`, `relay grade latest`. `relay connect` sets up Claude, Claude Code, Codex, Antigravity and the Gemini command line.
- **Prepare**: a checklist for the next interview, STAR stories by what they show, quick questions (answer out loud, tick what you covered, and Relay decides when to ask again), questions to ask, and a short guide with every framework.
- **Light and dark**: follows the computer, or pick one in Settings.
- **Whiteboard**: pen with pressure, highlighter, shapes, arrows, databases, text, sticky notes, laser, select/move, pages, templates (system design, issue tree, 2×2, STAR) and undo. The interviewer can see it (board.png, a text summary and on-device handwriting recognition) and draw on it (draw.txt).
- **iPad / second screen**: the iPad board button shows a QR code. The iPad gets the board, the interviewer's face and the clock, synced live over Wi-Fi or Tailscale. Add it to the Home Screen and it opens full screen like an app. Apple Pencil draws; fingers pan and zoom.
- **Shared session folder** (optional, in `~/Documents/Relay Sessions`): your code, doc, board and transcript for the interviewer to read; snippet.txt, draw.txt and feedback.json for it to write. This works with apps that can use local files, such as Claude with a filesystem connector.

## Build it yourself

```bash
npm install
./build.sh          # Mac: build/Relay.app (needs Xcode, and Node from nodejs.org, Volta or nvm)
./build.sh --dmg    # also build/Relay-Mac.dmg
```

### Windows and Linux

The desktop app is built with Electron from the same UI and server (`src/desktop/main.mjs`, `src/host.mjs`). To build it:

```bash
npm install
npm run dist:win      # build/desktop/Relay-<version>-Windows-x64.exe
npm run dist:linux    # build/desktop/Relay-<version>-Linux-x86_64.AppImage (+ .deb)
npm run desktop       # run it from source
```

What's different from the Mac app:
- **Interviewer audio.** "Open ChatGPT / Claude / Gemini" opens the voice site in Relay's own window (sign in once; it stays signed in), and Link audio captures exactly that window. To use a desktop app instead, pick "Desktop app" under Link the voice: on Windows Relay then follows all computer sound; on Linux it uses the PulseAudio/PipeWire "Monitor of …" input. Keep other sound off in that mode.
- **Transcription** runs Whisper on your computer (GPU through WebGPU when available, otherwise the CPU).
- **Board handwriting recognition** is Mac-only; the interviewer still gets board.png and the board summary.
- On Ubuntu 24.04 and later, the AppImage may need `--no-sandbox` (or install the `.deb`, which sets up Chromium's sandbox properly).

## Develop

```bash
npm install
./bundle.sh                # web UI, iPad page and server into web/
node web/server.mjs        # browser version at http://127.0.0.1:8742 (iPad board on :47800)
tests/run.sh               # views, face motion, board sync + interviewer drawing, review, MCP, positions, Whisper transcription, desktop app end to end
```

- `src/ui/`: the app (`main.js` shell and pages, `room.js` live room, `tracks.js` interview library, `board.js` whiteboard, `brief.js` interviewer and grading prompts, `analyze.js` transcript metrics, `pad.js` iPad page).
- `src/people.js` holds the roster and default voices. `src/cast/` renders the models in `web/cast/`. `src/face.js` converts speech into mouth movements.
- `src/cli.mjs`: the `relay` CLI and MCP server (bundled to `web/relay-cli.mjs`; the app copies it to Application Support on launch).
- `src/server.mjs`: local server, board hub (server-sent events), iPad listener (token required), draw.txt watcher.
- `src/desktop/`, `src/host.mjs`, `src/paths.mjs`, `desktop/preload.cjs`: the Windows/Linux app. `src/ui/listen.js` + `whisper-worker.js`: on-device transcription outside the Mac.
- `.github/workflows/desktop.yml`: builds and tests the desktop app on Windows and Linux (run it from the Actions tab, or push a `v*` tag to add installers to a release).
- `native/`: the Mac shell (`main.swift`), the Core Audio process tap (`AudioTap.swift`) and on-device transcription (`Transcriber.swift`).

- `./demo.sh` opens a second Relay with made-up jobs, interviews and stories, kept in its own folder.

## Privacy

- Recordings, transcripts, jobs and stories stay on your computer. Relay has no account, no server and no analytics.
- The interview itself happens in ChatGPT, Claude or Gemini, so what you say there is covered by that company's terms. Grading sends the transcript to the AI you choose.
- To update itself, Relay asks GitHub for the latest version every few hours. Nothing about you is sent.
- When you add a job, Relay looks up the company's logo and location on the company's site and Wikidata. On Windows and Linux it downloads a speech model (about 75 MB) once.
- The iPad board is only reachable with the private link in its QR code.

## Known limits

- The Mac app is built for Apple silicon. On an Intel Mac, build it from source with an Intel copy of Node.
- The five 3D interviewers are placeholders made by other people and are **not** covered by the MIT license. Two are for non-commercial use only. See [web/cast/SOURCES.md](web/cast/SOURCES.md). Replacing them is the most useful thing you could help with.

## Contributing

Found a problem or want an interview type added? [Open an issue](https://github.com/eli-manning/relay/issues). Interviews live in `src/ui/tracks.js`, so adding one for your field is a good first change.

## License

[MIT](LICENSE) for Relay's own code. Other people's work keeps its own terms: see [THIRD-PARTY.md](THIRD-PARTY.md).
