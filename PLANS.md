# Implementation plan

One line per commit on `main`, in order. Tick each item in the commit that does it. When a result changes the plan, update this file and DESIGN.md in the same commit.

## Capture and measure

- [ ] feat: connect to OBS
- [ ] feat: poll input screenshots
- [ ] feat: add capture mode
- [ ] docs: record measured fps

## Matching primitives

- [ ] feat: decode and crop frames
- [ ] feat: add dHash matching
- [ ] feat: add correlation and color checks
- [ ] feat: build screen references
- [ ] feat: add screen size calibration

## Classification

- [ ] feat: classify start, clear and menu screens
- [ ] feat: classify pause and Endless screens
- [ ] feat: detect deaths
- [ ] test: replay labeled frames
- [ ] docs: record death detection results

If screenshots miss deaths, add these before the state machine:

- Read frames from the virtual camera through ffmpeg, behind the same frame-source interface. Use a prebuilt package to keep DESIGN.md's install rule.
- Warn when overlays overlap tracked regions, since the virtual camera sees program output.

## State machine

- [ ] feat: track normal play attempts
- [ ] feat: track Endless runs

## Reading

- [ ] feat: read digits with templates
- [ ] feat: OCR course code
- [ ] feat: save title and creator crops
- [ ] feat: recheck clear count jumps

## Storage

- [ ] feat: add SQLite schema
- [ ] feat: persist events

## Server, overlay and panel

- [ ] feat: add local server
- [ ] feat: print panel URL
- [ ] feat: stream state over SSE
- [ ] feat: add overlay page
- [ ] feat: manage overlay Browser Source
- [ ] feat: add panel
- [ ] feat: add panel settings
- [ ] feat: add panel corrections
- [ ] feat: move capture tools into panel

## Release

- [ ] docs: add README
- [ ] chore: add license
- [ ] chore: publish to npm

## Decisions

- Labeled frames and reference crops are game screenshots, so they are kept outside git for later reference. `captures/` is gitignored by the capture mode commit, and replay tests skip when it is missing.
- Commit titles stay short. DESIGN.md holds the details each commit implements.
- Primitive and state machine commits include unit tests on synthetic buffers and event sequences, so CI covers them without game frames.
- Overlay content (DESIGN.md open question) is decided in the overlay page commit.
- Title and creator are stored as crops, not OCR, because players type them in any language. The panel can store typed text for them.
- No early end-to-end slice: the server comes after the core is tested.
- The license is chosen before publishing, in the license commit, which also credits SMM2-Tracker.
