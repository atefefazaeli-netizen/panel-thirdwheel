# Content images: joint test (panel + server + app)

**Date:** 1 Dec 2026. **Result: all checks pass** (29/29 panel and server, 12/12 app image rule, metadata and headers checked).
Nothing here touched production or the running mobile builds. No merge, no deploy.

## What was tested

| Part | Version |
|---|---|
| Panel | `feature/worlds-warm-up-connect-again` (this repo), run locally with `npm run dev` against the server below (mocks off) |
| Server | app repo `feature/content-images` @ `c3d21333` (server commits `61c93069`, `8439bed8`), built and run locally in development mode, local file storage |
| App image rule | the same branch's `src/features/explore/contentMedia.ts`, `art.ts`, `imageCodes.ts` (commit `f527565e`), run in Node on the server's real published data |
| Database | a disposable MongoDB 8.0.4 (one-node replica set, in memory) and a local Redis, deleted after the test |

Accounts: a test Owner (two-factor on), a Content editor and a Content reviewer, created through the
server's own staff routes; a test app user signed up through the app's sign-up routes.

## 1. Panel and server, through the real panel in a browser

The editor works in the panel's entry flow and item page; the reviewer approves, unpublishes and
restores in the panel. Every step is checked against the server.

| # | Check | Result |
|---|---|---|
| 1 | Upload A in the Content step: shown in the field and the review detail page | Pass |
| 2 | Review › Explore card shows image A | Pass |
| 3 | Draft saved with catalog.photo = path of A | Pass |
| 4 | Draft is in review | Pass |
| 5 | Before approval, A is not public (404) | Pass |
| 6 | Before approval, the panel can read A (admin 200) | Pass |
| 7 | Approved: live catalog.photo = A | Pass |
| 8 | After approval, A is public (200, image/png) | Pass |
| 9 | content/published (app) carries the item with catalog.photo = A | Pass |
| 10 | Explore catalog (app) lists the item with photo = A | Pass |
| 11 | Replace: draft photo = B, a new path | Pass |
| 12 | Replace: live photo still A | Pass |
| 13 | Replace: A still public (200) | Pass |
| 14 | Replace: B not public yet (404) | Pass |
| 15 | Replace: the panel can read B (admin 200) | Pass |
| 16 | Remove: draft has no photo | Pass |
| 17 | Remove: live photo still A, still public | Pass |
| 18 | Approve the replacement: live photo = new image | Pass |
| 19 | New image public (200) | Pass |
| 20 | Old image A no longer public (404) | Pass |
| 21 | Old image A still stored for history (admin 200) | Pass |
| 22 | Explore catalog now gives the new image | Pass |
| 23 | Unpublish: item retired | Pass |
| 24 | Unpublish: image not public (404) | Pass |
| 25 | Unpublish: content/published lists the item under retired, not items | Pass |
| 26 | Unpublish: Explore catalog no longer lists it | Pass |
| 27 | Restore: item live again | Pass |
| 28 | Restore: image public again (200) | Pass |
| 29 | Restore: Explore catalog lists it with the image | Pass |

## 2. The app's image rule on the server's real data

The app's own code, given the published row and Explore row the server returned in step 1:

| # | Check | Result |
|---|---|---|
| 1 | App turns the published path into the public address | Pass |
| 2 | Explore card image (withArt → idea.photo, what the card renders) = the uploaded image | Pass |
| 3 | Coded item on an Explore card (withArt): the upload, not the zine image | Pass |
| 4 | Detail page hero (session/content.ts hero = ideaImage) = the uploaded image | Pass |
| 5 | That address serves the image to the app (200) | Pass |
| 6 | Load failure on a panel item (no code): falls back to the world colour | Pass |
| 7 | Coded item with an upload: the upload wins over the zine image | Pass |
| 8 | Coded item, upload fails to load: its zine image | Pass |
| 9 | Coded item without an upload: the zine image, as today | Pass |
| 10 | Item with neither: no image (world colour), as today | Pass |
| 11 | A path that is not an uploaded content image is ignored | Pass |
| 12 | Unpublished: the item is in retired and not in items, so the app has nothing to show | Pass |

## 3. File handling

| Check | Result |
|---|---|
| Text metadata embedded in the uploaded PNG is gone from the served file | Pass |
| `X-Content-Type-Options: nosniff` on the public image | Pass |
| `Cross-Origin-Resource-Policy: cross-origin` on the public image | Pass |
| `Cache-Control: public, max-age=31536000, immutable` on the public image | Pass |
| Before approval the image is not public (404); the panel can still read it | Pass |

## Not covered here

- **On a phone:** the app's screens were not rendered on a device. The image rule and its data were
  tested; the iPhone and Android screens need the next builds (after build 11), which carry the reader
  from `feature/content-images-app` @ `0111f550`.
- **Production storage:** the server used local file storage; production uses object storage (S3). The
  same storage code serves the Website images today.
- **The first run** had one timing miss in the test itself (it counted images before the preview had
  loaded). The test was fixed to wait and the full run repeated on a fresh item: all pass.

## Next

Merge and deploy v0.8.0 only after the owner's go, with the server from `feature/content-images` (the
`main` line) and the next phone builds for the app reader.
