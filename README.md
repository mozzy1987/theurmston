# Christmas Square Draw

A focused, static TV prize-draw board for The Urmston. It has no server, paid service, build step or third-party dependency.

The interface uses The Urmston's official cream wordmark and green, cream and brass palette. A small header credit uses Digi Print's official multicolour logo and links to `https://www.digi-print.co.uk/`. Both logos are stored locally for reliable offline display.

## What is included

- Select `1–200` (default) or `1–250` before the first draw.
- Draw without replacement using the browser's cryptographically secure random-number generator.
- Remove modulo bias with rejection sampling rather than `Math.random()` or a direct modulo operation.
- Save each result, order, timestamp and session to browser-local storage before its reveal animation.
- Run a full-screen number sequence, then hold the securely selected result on screen for a few seconds before returning to the board. The sequence only flashes numbers that are still in play, never ones already drawn, and is display only: the result is fixed and saved before it starts.
- Use the protected **Clear draw** button to begin a fresh session; a confirmation prevents accidental clearing and the previous session remains stored.
- Show the current result, full number grid and ordered draw history in a responsive TV layout.
- Fit the complete 1–200 or 1–250 board into one landscape TV viewport without page scrolling.
- The title uses the festive font Mountains of Christmas (Apache License 2.0, licence in `assets/fonts/`), stored in the app so it works offline.
- A clicking sound plays while the numbers roll (generated in code, no audio files). It plays through the iPad's audio output (the TV over HDMI), follows the iPad volume, and is silent if the iPad is muted.
- Press `Space` (or `Enter`) to draw; the Draw button shows this hint. The shortcut always means Draw, even if Clear draw or Export CSV still has focus after being clicked, and holding the key down does not queue extra draws.
- Use **Export CSV** in the Draw history panel to download the results of the current draw only (draw order, number, local and UTC time, range). After **Clear draw**, the export starts again from the new draw. On an iPad running from the Home Screen it opens the share sheet so the file can be saved to Files, AirDropped or emailed.
- Cache the complete app locally for offline use after one successful online visit.

Timed sponsor pages, adverts, backup/restore controls, full-screen controls and other operator tools are intentionally not included in this TV version.

## Local persistence

Results are stored in `localStorage` for the exact browser and web address. They normally survive reloads and restarts but do not sync to another device. Safari private browsing, clearing website data, changing the GitHub Pages URL or device policies can remove them.

The **Clear draw** button starts a fresh session only after confirmation. It does not delete the previous session from the browser ledger. Select the required 1–200 or 1–250 range before the first live draw.

## iPad and HDMI

Standard iPad HDMI or AirPlay mirroring shows the same page on the iPad and TV. In landscape, the page is locked to one viewport so the draw controls, all numbers and history panel remain on screen without page scrolling. The history list itself can scroll after many results. Test the actual iPad, adapter, TV resolution and orientation before the event. Add to Home Screen provides the cleanest standalone display when Safari's full-screen API is restricted.

## Fairness design

`draw-engine.js` calls `crypto.getRandomValues()` for an unsigned 32-bit value. For a remaining pool size `n`, it accepts values only below:

```text
limit = 2^32 - (2^32 mod n)
```

The accepted interval contains an exact whole number of groups of size `n`, so `value mod n` gives every remaining index the same probability. Values in the small incomplete tail are discarded and sampled again. The selected number is then removed from the pool, preventing duplicates.

The code is transparent and tested, but it is not independently certified gambling software. Check the rules and legal requirements for the event and jurisdiction.

## GitHub Pages deployment

1. Create a GitHub repository and add every file in this folder at the repository root.
2. Commit and push to the default branch.
3. Open **Settings → Pages** in GitHub.
4. Choose **Deploy from a branch**.
5. Select the default branch and `/ (root)`, then save.
6. Open the published `https://<username>.github.io/<repository>/` address once while online.
7. Reload once, switch the iPad to airplane mode and confirm the page still opens.

All application URLs are relative, so project-style GitHub Pages paths work without changes.

## Local preview

The published GitHub Pages address is already served over HTTPS, so no separate server is needed there. A small local server is only required when testing the downloaded files on a computer because browsers block JavaScript modules and service workers on a `file://` URL.

To preview locally, serve the folder:

```powershell
python -m http.server 8080
```

Then open `http://localhost:8080/`.

## Tests

With Node.js 20 or newer installed:

```powershell
npm test
```

The automated tests verify rejection-sampling boundaries, biased-tail rejection, valid index mapping, no duplicates through a complete 250-number session, animation frames that never show drawn numbers, session ordering, stored-data validation and the CSV export format.
