# Cross-platform SMM2 tracker

As of 2026-12-13.

## Goal

Build a Super Mario Maker 2 play tracker that runs on Windows, macOS and Linux. It reads the Switch capture from OBS, records course history and Endless Challenge runs, and shows them in a stream overlay. "Switch" means Switch 1 or Switch 2 throughout this doc.

**Non-goals**

- No memory reading or console modding: screen reading only, on unmodified Switch hardware.
- No OBS plugin: the app runs beside OBS and talks to it only over obs-websocket.

## Scope

**Modes**

- Normal course play: any course opened outside Endless, for example by course ID.
- Endless Challenge.

The game language is Korean for now. It sets the OCR data and the reference crops.

**Screens and events to detect**

| Event                 | Used for                                                   | Likely method                    |
| --------------------- | ---------------------------------------------------------- | -------------------------------- |
| Course start screen   | New attempt; read code, crop title and creator             | Template match + OCR             |
| Death and restart     | Death count                                                | HUD change after death           |
| Course clear          | Mark course cleared; read clear time from the clear screen | Template match + digit templates |
| Exit or skip          | End attempt without a clear                                | Pause menu or Endless map        |
| Endless lobby and map | Enter Endless; read clear count                            | Template match + digit templates |
| Endless lives         | Lives remaining                                            | Digit templates                  |
| Main menu             | Stop the current session                                   | Template match                   |

**Data to store**

| Record      | Fields                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------- |
| Course      | Code, title and creator crop, typed title and creator, first seen, cleared                  |
| Attempt     | Course, mode, start, end, deaths, result (clear, exit, skip), clear time (as shown in game) |
| Endless run | Start, end, clears, lives over time                                                         |

## Architecture

The tracker never touches the Switch. It pulls screenshots from OBS and returns the overlay to OBS as a Browser Source.

```mermaid
flowchart TB
  Switch["Switch<br/>via capture card"] --> Capture

  subgraph OBS
    Capture["Capture source<br/>game video"]
    Browser["Browser Source<br/>overlay page"]
  end

  subgraph Tracker["Tracker app (Node.js)"]
    Loop["Frame loop<br/>PNG every N ms"] --> Classify["Classify + OCR<br/>crops, templates"]
    Classify --> State["State machine<br/>attempts, deaths"]
    State --> DB["SQLite<br/>course history"]
    State --> Server["Local server<br/>/overlay, /panel"]
    Server <-->|"SSE + POST"| Panel["Control panel<br/>browser tab or dock"]
  end

  Capture -- "screenshots via obs-websocket" --> Loop
  Server -- "pushes state" --> Browser
```

## Frame capture

The tracker polls `GetSourceScreenshot` on the capture card input over obs-websocket, as [SMM2-Tracker](https://github.com/showsae/SMM2-Tracker/blob/main/src/Smm2ChallengeTracker.App/Services/CourseTrackingService.cs) does. It needs no setup beyond OBS's built-in WebSocket server, and most SMM2 events do not need 60 fps.

Screenshots target the input, not the program output, so they show exactly what the console outputs. Overlays and scene layout never reach the analyzed frames, and every screen element sits at fixed pixels. The cost is an estimated 5–15 fps (to be measured), with an encode and decode per frame.

If death detection misses events at that rate, the fallback is OBS Virtual Camera, read through ffmpeg. It gives full frame rate but takes OBS's only virtual camera and sees the program output, so overlays must stay clear of the regions the tracker reads.

**Capture assumptions**

- OBS scales every screenshot to 1920×1080 PNG (`imageWidth`, `imageHeight`) whatever the console or capture card outputs. The tracker never resizes, templates match at one scale, and payload size stays predictable.
- The console's TV screen size setting stays at 100%, or a one-time calibration corrects for it.
- HDR is off, and the capture card and OBS use the same color range (limited or full). Color checks allow a tolerance.
- The capture card input has no crop or scale filters.
- The input stays active: it is in a visible scene, and "Deactivate when not showing" is off.

## Detection and OCR

Each frame first goes through cheap similarity checks against known screens. OCR runs only when a frame matches a screen that carries text worth reading.

1. **Crop:** every check reads a fixed region of the frame, never the whole frame. Screen checks use only static parts of a screen (frames, labels), never parts that change per course.
2. **Match known screens:** each screen region is reduced to a perceptual hash (dHash: 9×8 grayscale, 64 bits) and compared with the hashes of known screens by Hamming distance. This takes microseconds per frame and rejects most frames.
3. **Confirm the match:** a hash match is confirmed by normalized correlation against the reference crop. Black and fade screens use average brightness instead, and HUD state uses color checks on a few pixels.
4. **Debounce:** a state machine requires a screen for N frames and allows only valid transitions, so one event never counts twice.
5. **Read text once:** OCR and digit matching run only on a confirmed screen, once per appearance, and the result is cached until the screen leaves. The course code goes through OCR, limited to the characters a course code can contain. Title and creator are saved as a crop instead, because players type them in any language. The panel shows the crop and can store typed text. Lives, the Endless clear count and the clear time use digit templates.
6. **Validate:** accept a course code only when two reads agree, and recheck a clear count that jumps by 3 or more.

Reference crops come from the user's own capture, because scaling and color range (limited vs full) shift pixel values. A capture mode in the app saves labeled frames for building and testing them.

## Overlay and control panel

The overlay is an OBS Browser Source pointed at the app's local server, so it gets native transparency and keeps rendering when no window is visible.

- **Overlay:** `http://127.0.0.1:<port>/overlay` with a transparent background. It is display-only: viewers cannot click it.
- **Automatic setup:** the app creates the Browser Source itself through obs-websocket `CreateInput` (`browser_source`, URL, width, height), so the user pastes nothing.
- **Control panel:** settings, history, corrections and capture tools at `/panel`. The CLI prints its URL on startup. It opens in a browser tab or, after a one-time setup, as an OBS Custom Browser Dock that never appears on stream.
- **Not used:** a browser popup plus Window Capture, which has no transparency, shows an address bar and is throttled when hidden.

**Live updates**

- The overlay and panel hold one long-lived SSE connection each (`/events`). Every state change, from detection or from the panel, goes through one function that writes the new state to all open connections. There is no polling.
- Each new connection first receives the full current state, so a page that reconnects catches up without extra logic.
- If the server restarts, the overlay keeps its last state, `EventSource` reconnects on its own, and the overlay may dim while disconnected. A heartbeat comment every 15–30 s drops dead connections.
- If the server was down when OBS loaded the overlay, the page is blank. On startup the app refreshes the Browser Source through obs-websocket (`PressInputPropertiesButton`, `refreshnocache`).
- Panel actions (fix a course code, end a run, reset the database) are plain `POST` requests. The server updates SQLite and the state, and the change reaches the overlay through SSE.

**Local security**

Any website open in the user's browser can send requests to `127.0.0.1`, so the server:

- binds only to `127.0.0.1`,
- checks the `Host` and `Origin` headers,
- requires a random token, generated at startup and included in the panel URL, for every request that changes data.

## Tech stack

A single Node.js process in TypeScript, using only packages with prebuilt binaries or WASM so it installs the same on all three platforms.

| Concern               | Choice                           | Why                                         |
| --------------------- | -------------------------------- | ------------------------------------------- |
| OBS connection        | [obs-websocket-js]               | Official v5 client for Node and browsers    |
| Image decode and crop | [sharp]                          | Prebuilt for Windows, macOS, Linux          |
| Matching              | Plain TS on raw buffers          | Avoids OpenCV bindings                      |
| OCR                   | [tesseract.js]                   | WASM, nothing to install                    |
| Storage               | SQLite (`node:sqlite`)           | Built into Node, one file                   |
| Server                | [Hono] v5 on [@hono/node-server] | Routes, `streamSSE` helper for live updates |
| Tooling               | Vite+                            | Dev, build, test and lint in one tool       |

[obs-websocket-js]: https://github.com/obs-websocket-community-projects/obs-websocket-js
[sharp]: https://sharp.pixelplumbing.com/
[tesseract.js]: https://github.com/naptha/tesseract.js
[Hono]: https://hono.dev/
[@hono/node-server]: https://github.com/honojs/node-server

The app is a CLI published to npm, so users run it with `npx` and need only a current Node LTS. The control panel opens in a browser tab or OBS dock, so no desktop wrapper or per-OS packaging is needed.

## Prior art

This project is an intentional rewrite of [showsae/SMM2-Tracker](https://github.com/showsae/SMM2-Tracker), which proves the approach but runs only on Windows.

Its author permits modifying and reusing it. This project may port its tuned region coordinates, thresholds, state-machine rules and test scenarios, but not:

- the obs-smm2-deathcount detector, which is GPL v2 and not the author's to permit,
- the reference images, which are game screenshots. This project makes its own from the user's capture.

| Aspect   | SMM2-Tracker                                   | This project                      |
| -------- | ---------------------------------------------- | --------------------------------- |
| Platform | Windows (.NET 9 WPF)                           | Windows, macOS, Linux (Node)      |
| OCR      | Tesseract or PaddleOCR                         | tesseract.js plus digit templates |
| Deaths   | C++ detector from obs-smm2-deathcount (GPL v2) | Own detector in TS                |

## Open questions

- [ ] Normal play shows no death count, and Endless shows remaining lives only on some screens. Does the screenshot rate catch every death, or does death detection need the virtual camera?
- [ ] What does the overlay show in normal play vs Endless?
- [ ] Which license for this project?
