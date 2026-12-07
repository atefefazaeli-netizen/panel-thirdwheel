# Content entry: what waits for the server

The content entry flow (owner, 27 Nov) is built in the panel on `feature/content-entry-flow`. These
parts of the approved design need the API, or the app, first. They are **not in the form** until
then, so nobody enters something that would not be saved. Each one goes to the app and backend
chat as a change request; the panel side is small once the server is ready.

## 1. Relationship stage

- **Superseded (owner, 6 Dec):** stage is now a filter on who sees the item, with three bands. See
  section 21. The 27 Nov idea (four bands, a lift only) is dropped.

## 2. Our league checkbox

- **What the owner wants:** a checkbox "Results count in Our league", only on templates that produce
  a winner: Draw & guess and Rock paper scissors (Act It Out is edited on its existing item). Ticked
  by default.
- **Today:** the league counts a fixed list of existing games (`RELEASE1_LEAGUE` in
  `backend/apps/api/src/modules/us/league/domain/league.ts`). A new item scores nothing.
- **Server needs:** a per-item field (for example `catalog.league: boolean`) and the league counting
  a published item when it is set.
- **Panel then:** the checkbox on Ranking for templates with `winner: true` in `entry.ts`.

## 3. Several values per ranking tag

- **What the owner wants:** occasion and time as tags with several values (Anniversary and Gift).
- **Today:** `occasion`, `time` and `audience` hold one value each (`RANK_TAGS` in
  `backend/apps/api/src/modules/content/domain/content.ts`). The form offers one each.
- **Server needs:** arrays accepted, and the ranking rule reading them.

## 4. Several categories on an extra tab

- **Today:** the home tab can hold several worlds and categories (`category` + `alsoIn`, `sub` +
  `alsoSubs`, which the app reads). An extra tab (`catalog.alsoPillars`) holds one world and at most
  one category: the server allows only `pillar`, `category`, `sub` there.
- **Server needs:** `alsoPillars[].alsoSubs` (and the app reading it), if one world per extra tab is
  not enough.
- **Also:** the server's own Explore search and world filter use the main `category` and `sub` only.

## 5. How it works

- **What the owner's guide asks:** every item has a short "How it works".
- **Server needs:** a content field and a line in the content limits list. The app shows it on the
  detail page.

## 6. Outdoor details

- **What the guide asks:** place, best time, budget for two (AED) and distance.
- **Server needs:** fields in the content model and the limits list. Real listings come later from the
  Ticketmaster Discovery API through the backend (owner decision: no copying from listing pages).

## 7. Never have I ever count

- **Server:** 5 to 20 statements to go live, 8 to 15 recommended. **Owner decision:** 5 to 10. **Guide:**
  10. One number to settle; the panel follows whatever the limits list says.

## 8. Pick one with more than 3 options

- **Today:** exactly 3 options (server limits and Figma). The form adds up to 3, then turns "Add
  option" off.
- **Needs, only if wanted:** a Figma change, the limit raised on the server, and the app's Pick one
  board showing more.

## 9. Play as home for Card deck, Draw & guess, Rock paper scissors

- **Guide:** their home tab is Play.
- **Today:** new items are saved with Do as home (the shape the app was tested with on 26 Nov) and
  shown on Play as an extra tab, on by default.
- **App check needed:** that a code-less panel item with `pillar: play` lists, opens and plays on its
  board, and whether moving it changes the free-experience count (quizzes and games count, Do items
  don't).
- **Panel then:** drop `savedHome` for templates 7, 12 and 13 in `entry.ts`.

## 10. Shelf defaults

- **What the owner wants:** a Shelf section in the panel for the default games (Backgammon, Chess).
- **Server needs:** admin routes for the default Shelf games.

## 11. Never have I ever: each statement's own answers

- **What the owner wants (30 Nov):** a statement can have its own two answers instead of Never / I
  have, for example "found a wallet in the street": left "I’d keep it", right "I’d find the owner".
  Different per statement.
- **Panel (done):** every statement has two optional fields, "Swipe left answer" and "Swipe right
  answer", saved as `body.deck.statements[].left` and `.right`. Both or neither; left empty, the
  statement uses Never / I have and the keys are not saved. "Paste several" takes
  `Statement | left answer | right answer`. The review shows them.
- **Server today:** stores them (statement entries keep extra keys) but the limits list doesn't name
  them. **Needs:** `body.deck.statements[].left` and `.right` in the limits list as optional, both or
  neither, with a length that fits the swipe stamp.
- **App today:** shows Never / I have on every card, the stamp and the result page
  (`src/features/session/screens/quizB/NeverHave.tsx`). **Needs:** read `left` / `right` per
  statement for the buttons, the swipe stamp, the screen-reader actions and the result page. The
  saved answer can stay left / right (`never` / `have`), so results and history keep working.
- **To decide:** the card's header reads "Never have I ever…". A statement like the wallet one is not
  a "never have I ever" sentence, so the header may need to change (or be hidden) when a statement
  has its own answers.

## 12. Audience: all couples, two women, two men (done 30 Nov)

- **Server:** app repo `feature/hold-heart-layout` @ `534b047a`. `catalog.audience` takes `two-women`
  (both partners' gender is woman) or `two-men` (both man); no audience = all couples. The older
  `women` / `men` lift values are still accepted. Anything else: 400 `INVALID_CONTENT`. Mixed,
  non-binary, other or unset genders: items tagged two-women / two-men stay hidden.
- **Panel:** Who sees it › Audience in the entry flow, and the Audience field in the item editor:
  All couples (leaves `catalog.audience` out), Two women, Two men. The older values are not offered;
  an item that has one keeps it.
- **Until that server is deployed** (production runs `fdc61e0`), saving Two women or Two men is
  refused with 400. Nothing is shown to the wrong couples.
- **Privacy, still for the owner:** a partner who sees two-women items can tell the other partner's
  profile says woman.

## 13. Explore filters: what the panel sets, and one mismatch

The panel fills what the app's Explore filters read (app `src/features/explore/filters.ts`), so new
items show up under them:

- **Quiz › Together on my phone** matches `catalog.play: 'one-phone'`: set on every quiz template that
  plays Together on my phone.
- **Play › Play offline** leaves out `catalog.need: 'two-phones'`: set on every game template, as the
  catalog's own phone games carry, so they don't show as offline games.
- **Do › Out › Time** reads `catalog.minutes`: Outdoor asks for one of the app's bands (Under 1 hr,
  1–2 hrs, Half day, Full day, Overnight).
- **Do › Out › Budget for two** reads `catalog.price` (no price counts as free), so Outdoor requires
  Free or an amount.
- **Where:** the app's pill is Anywhere, At home, Out, Apart. Outdoor items save `out` and `outside`.

**Mismatch to decide:** the app's Budget bands are in dollars (Free, under $25, $25–75, $75–150,
$150+), while the owner's default currency is AED. Either the app's bands move to AED (for example
under 100, 100–275, 275–550, 550+) or amounts are entered in dollars. The panel says "same currency as
the app's filter" until then.

## 14. Warm-up and Connect again (done 30 Nov)

- **Server and app:** `534b047a`. Warm-up (`warm-up`) leads Quiz and Play, only for couples together
  under 6 months; items join it through `catalog.alsoIn: ['warm-up']` and stay in their own world.
  Clear the air (`clear-air`) reads Connect again and shows once its quizzes are published.
- **Panel:** an "Also in Warm-up" switch on Quiz and Play items (entry flow and item editor) adds or
  removes `warm-up` in `catalog.alsoIn`. Connect again replaces Clear the air wherever a world name
  shows (the slug stays `clear-air`; Quiz only, no categories). Warm-up and Connect again are listed
  with the other worlds.
- **Still open:** which categories each world shows, shared out by topic.
- **Owner, 7 Dec: Warm-up shows to couples together 0 to 1 year, not under 6 months.** Asked of the
  server (7 Dec). Every Warm-up item in the content pack carries `show_to.stages: ["new"]`, which the
  import stores as stage `0-1`, so the same item stays hidden from longer couples under Easy start.

## 15. Content images: the contract (owner, 1 Dec)

**Status (1 Dec):** panel side built on `feature/worlds-warm-up-connect-again`. Server and app built by
the app chat, not merged, not deployed, in no build yet:

| Part | Branch (app repo) | Commits |
|---|---|---|
| Server | `feature/content-images` (off `main` `cfbe3165`) | `61c93069`, `8439bed8` (the year-long public cache) |
| App, on the server's branch | `feature/content-images` | `f527565e`, `c3d21333` |
| App, for the next phone builds | `feature/content-images-app` (off `feature/hold-heart-layout` `ae0727b2`) | `0111f550` |

- The server must ship from `feature/content-images` (off `main`): `feature/hold-heart-layout` lacks
  `main`'s Website module and the "published content only" change (`5a2b6b54`), so a server built from
  it would remove the Website API.
- The reader reaches phones in the next builds after the running ones (iPhone 12, the next Android),
  once the owner picks the line. The running builds are not touched.
- Tests (app chat): server unit 1631, content-media e2e 2 against MongoDB 8 (upload, draft, submit,
  approve, public read, unpublish, restore), app unit 540 / 534. Its full server e2e comparison with
  `main` is still running. Joint panel + server + app test: passed on 1 Dec, see
  `docs/CONTENT_IMAGES_JOINT_TEST.md` (phone screens wait for the next builds).

### What the owner wants

One image per item (each quiz, game or Do idea), uploaded in the panel's Content step and seen in the
review. The app shows it at the top of the item's detail page and on its Explore card: one picture for
both, as `src/features/explore/art.ts` already does.

### 1. Upload

`POST /api/v1/admin/content/media`

| | |
|---|---|
| Permission | `content.edit` (Content editor, Owner) |
| Request | `multipart/form-data`, one field `file` |
| Accepted | PNG, JPEG or WebP, **read from the file's bytes** (never its name or the browser's header). SVG and GIF refused. At most **5 MB**. At least **560 × 400**, at most **8000** px on a side (the card is 1.4 : 1; 1400 × 1000 is best). |
| Processing | Metadata removed before storing (EXIF, which can hold a location, XMP, comments, text chunks, anything after the end of the image). Stored privately in object storage under `content/media/`, with a new random id. The file is never changed after upload. |
| 201 | `{ "id": "<32 hex>", "path": "content/media/<id>.<png\|jpg\|webp>", "url": "<PUBLIC_API_URL>/api/v1/content/media/<id>.<ext>", "contentType": "image/png", "size": 123456, "width": 1400, "height": 1000 }` |
| 422 | `CONTENT_IMAGE_REFUSED`, with a message saying why (type, size, dimensions) |
| 401 / 403 | not signed in / no `content.edit` |
| Audit | `content.media.upload`, target `content:media:<id>`, meta `{ contentType, size, width, height }` |

Uploading only stores a file. It changes no item, draft or live version.

### 2. Reading an image

| Route | Who | What |
|---|---|---|
| `GET /api/v1/admin/content/media/<id>.<ext>` | `content.read` | The bytes, whatever uses them (draft, live, history or nothing yet), for the panel's preview. `Cache-Control: private, no-store`. |
| `GET /api/v1/content/media/<id>.<ext>` | anyone (the app loads it as an image) | The bytes **only while the current live version of a published, not unpublished item uses that path**. Anything else: 404 `CONTENT_MEDIA_NOT_FOUND` (a draft-only image, an image no live item uses any more, an unpublished item's image, a wrong extension, an unknown id). Sent with the type recorded at upload, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: cross-origin`, and `Cache-Control: public, max-age=31536000, immutable` (the file at a path never changes). |

### 3. The saved field

- **`catalog.photo`**: the **path** from the upload, exactly `content/media/<id>.<ext>`. The panel saves the
  path, not the full address, so the image keeps working when the API moves to `thirdwheeel.com`.
- No image: the key is **left out** (never an empty string).
- Content validation (create, draft save, import): `catalog.photo` must match
  `^content/media/[a-f0-9]{32}\.(png|jpg|webp)$` **and** name a file that was uploaded. Anything else:
  400 `INVALID_CONTENT` with `catalog.photo: an uploaded content image`.
- It is part of the snapshot like any other catalog field: it goes into the draft, into review, and
  live only when a reviewer approves.

### 4. Replace and Remove

Both act on the **draft only**. The live version keeps its image until a reviewer approves the draft.

| Action in the panel | The draft | The live (published) version | The app |
|---|---|---|---|
| Upload on an item with no image | `catalog.photo` = the new path | unchanged | unchanged until approval |
| **Replace** | `catalog.photo` = the new path | **keeps the old path** | keeps showing the old image |
| **Remove** | `catalog.photo` left out | **keeps its image** | keeps showing it |
| Discard the draft | gone | unchanged | unchanged |
| Approve a draft with a new image | becomes live | new path | shows the new image after its next content check |
| Approve a draft with the image removed | becomes live | no image | shows the world colour, as today |
| Roll back to an older version | | that version's path | its image is served again |
| Unpublish the item | | | the image is no longer served (404) |

- **Files are never deleted** while any draft, live version or stored version (history, rollback) names
  them. Replacing a draft image therefore never removes the published one.
- Optional clean-up: an upload no draft or version has ever named, older than 7 days, may be deleted.

### 5. App and Explore

Agreed with the app/backend chat on 1 Dec; the image rule approved by the owner on 1 Dec.

- Read `photo` from published content (`LIVE_FIELDS` in `src/features/explore/release1.ts`), and turn
  the path into an address with the app's API base URL (`<API base>/content/media/<id>.<ext>`).
- The server's Explore catalog carries `photo` too (`mergeLive` / `liveEntry`), so `GET explore/catalog`
  matches what the app shows.
- **Which image shows (owner, approved):** an uploaded `photo` wins for every item, with or without a content
  code: on the Explore card and at the top of the detail page. Without one, the bundled zine image by
  content code; without either, the plain world colour. If the photo fails to load: the zine image, else
  the world colour. (Today the zine image comes first, so a photo uploaded for a Release 1 item would
  never show.)
- **Published items only (owner):** the image rule never changes who sees what. An unpublished or
  deleted item, or a Release 1 item still waiting for review, must never reappear because it has a
  bundled zine image or an uploaded photo; the app shows only what `content/published` and Explore list.
- Spicy: an uploaded image shows as a normal picture (full-bleed art on flat red); the Spicy hero already shows art as it is, with a
  48 pt fade.
- Published content without `photo` behaves exactly as today.
- Needs a **later** mobile build (not build 11, which is running). The builds running now are not touched.
- Built on a branch off `feature/hold-heart-layout` (owner's go, 1 Dec), with the server change.

### 6. Panel (built)

- Image field in the entry flow's Content step and in the item editor: Upload, Replace, Remove. Checks
  the type and size before sending; the server is the final check.
- Saves `path` as `catalog.photo` (from an older response with `url` only, the path at its end).
- The review shows the image on the Explore card and the detail page, read through the admin route.
- Until the server has the upload route, an upload says "Image upload isn't on this server yet" and
  the item still saves without an image.

### 7. Content rules (owner's guide)

Cut-out zine style; no stock photos of people; no text in the image. Spicy: full-bleed art on flat red
(owner, 1 Dec; it replaced the transparent cut-out).
The image is reviewed and approved with the item.
## 16. Content order on every item; Cook together cooking time and where the dish is from (owner, 1 Dec)

Panel: `fix/cook-together-minutes` (`0e85765`) and `feature/recipe-order`. Server order rule: app repo `claude/compassionate-mayer-as4h2y` @ `b6979e46` (ADMIN_API.md › Content order).

**Built in the panel**
- **Cooking time:** a new recipe asks for its minutes (required). Saved as `catalog.minutes`, `duration` and `meta` the way the server labels dishes ("1 hr 15 min · At home"). Info only, never a filter.
- **Order (every item, owner 1 Dec):** `catalog.order`, optional, whole number 1 to 9999, lower first; empty = key left out. In every new entry (Content step) and on Catalog for every item. Explore: lower first within the item's tab. Cook together: also breaks ties between recipes that suit a couple equally. Visibility rules, the couple's filters and their preferences keep coming first (server `3d6ca763`). The server's "catalog.order: …" error shows under the field.
- **About the dish:** Cuisine and Countries or cities, required to save a new recipe, written to `body.mealBank` (`cuisine`, `from`). **No Region field** (owner, 1 Dec): it is worked out from the countries or cities.
- **Contains and interests as chips (owner, 1 Dec):** the meal box offers the app's own options instead of free text. Contains: Alcohol and Spicy food (the app's Things to avoid chips) plus Nuts, Egg, Dairy, Gluten, Fish and seafood, Meat, Pork, Soy, Sesame, Mushroom (what couples type there), saved as the server's keys (`alcohol`, `spicy`, `nuts`, …). Interests: the app's 8 interest groups, saved lowercase in `tags`. Older free-text values stay visible as chips. If the app's options change, update `src/features/content/lib/meal-options.ts`.
- **Recipe order view:** Content › Recipe order lists Cook together recipes by order (sortable), with duplicates and gaps flagged.

**Server (app/server chat, 1 Dec): done on `claude/compassionate-mayer-as4h2y` @ `9ffb9647`**
1. **Region from the countries (`9ffb9647`):** a valid stored region wins; else the first place in `mealBank.from` that `regionOf` maps; else no region, the recipe is kept with no region points.
2. **List rows (`3d6ca763`):** `order` and `sub` on every summary (same snapshot as the title), optional exact `sub` query. Migration `20261201-10-content-sub-order` fills older rows (runs with `npm run migrate`); until it runs, older recipes don't show in Recipe order.

## 17. Interests on every item, no question-count advice, Connect again (owner, 2 Dec)

Production (owner, 2 Dec): server `9ffb9647`, panel v0.8.0 from `b27d39c`. This is the next release.

**Built in the panel** (`feature/interests-and-advice`)
- **Interests it suits:** `catalog.interests`, optional, on every new entry (Ranking step) and every item's Catalog › Tags. Multi-select chips of the app's onboarding interests, plus "Any <group>" for a whole group (REA-G16 → `Creative`). At most 12, no repeats; empty = key left out, so items without interests are unchanged. Cook together recipes pick them in the meal box, which saves `body.mealBank.tags` (dish suggestions) and `catalog.interests`.
- **One list, no copy (owner, 2 Dec):** the panel reads the interests from the server (`GET admin/content/interests`); it keeps no list of its own (the mock API's fixture is for dev and tests only). On a server without the route the field says "Interests need the server update", keeps saved values, and sends nothing new.
- **No advice on question counts:** the advice-only 8 to 15 rules are hidden in the entry flow, the item editor, the server check panel and import results; 6 or 7 questions show nothing. Every rule a template needs to work (5 to 20 and the rest) stays.
- **Connect again:** selectable on Quiz in the entry flow and item editor (slug `clear-air`). Items on clinical hold keep the held-content warning; approving needs the reviewer's acknowledgement. Nothing removes a hold or publishes held content automatically.

**Contract asked of the app/server chat (2 Dec)**
1. **One source:** a single backend copy of the app's `INTEREST_GROUPS` (today it also lives in `couple-rank.ts`) with a test that fails when it differs from `src/features/onboarding/data/interests.ts`.
2. **`GET admin/content/interests`** (`content.read`) → `{ groups: [{ name, items: string[] }] }`, the app's order and exact spelling. Values: the interest label, or the group name for a whole group.
3. **`catalog.interests`:** optional, at most 12 of those values, no repeats; else 400 `INVALID_CONTENT` "catalog.interests: up to 12 of the app's interests or interest groups". Travels with the snapshot; published to the app.
4. **Ranking (rule 4), once the owner confirms it there:** listing the interest 2, its group 1, best of that and the category match; visibility, filters and preferences first. Otherwise store and publish only.
5. **Advice:** dropping the 8 to 15 advice from `CONTENT_LIMITS` too (limits report, import) is the app chat's call with the owner.

## 18. Template fields from Batch 1: 13 changes (owner, 2 Dec)

Panel: `feature/content-fields-batch1`. The panel builds each template's form from `GET admin/content/limits`, so every field below is a limits-spec change on the server (the panel's mock spec carries the same rules). The server validates and publishes them; the app renders them.

### A. Five generic additions to `FieldLimit` (panel and server checker)

| Addition | Meaning |
|---|---|
| `rule: 'length'`, `max` | Text at most `max` characters (trimmed). |
| `rule: 'choice'`, `values`, `labels` | The value is one of `values`; the panel shows `labels`. `optional`: absent means `default`. (Partner picks' ending.) |
| `default` | Setting or choice: the value used when absent, and what a new item starts with. Text: what a new item starts with. Count: how many empty entries a new item starts with. |
| `when: { field, is: string[] }` | The rule applies only when the value at `field` (an absolute path; a choice that is absent reads as its `default`) is one of `is`. The panel hides fields whose `when` is false. |
| `maxFrom` | Count: the maximum comes from the number at that path (the mirror of `minFrom`). |

**Server clarifications (app/server chat, 2 Dec), applied in the panel's checker:**
- A setting or choice that is absent reads as its default: no issue.
- A `minFrom` / `maxFrom` number outside the rule's own range doesn't move the bounds. `perRound: 5` is reported once, as "Cards per round: 2 to 4", not on every round.
- The 8 to 15 advice rows are gone from the server spec, so they are gone from the panel's mock too.

### B. The 13 changes

1. **Never have I ever: each card's own answers and a top line** (`never-have-i-ever`). Builds on section 11 (owner, 30 Nov); no Standard / Custom switch.
   - `body.deck.statements[].left` and `.right`: optional, both or neither, length ≤ 20, one line. Empty: the app's Never / I have. Swipe left = `left`, swipe right = `right`; results compare by side, not by the word (WAR-Q08: "Hand back" / "Keep it").
   - `body.deck.statements[].overline`: optional top line above the statement, length ≤ 40, one line.
   - Until the server's limits list names them, the panel adds these three fields itself (the server already stores extra statement keys).
   - **Server:** both or neither is enforced. One answer alone is an error on the missing side ("Swipe answers: both or neither."), and empty text counts as absent.
   - **App:** a card with its own answers hides the "NEVER HAVE I EVER…" header and shows only the top line, if any (owner confirmed, 2 Dec).
2. **You or Me: question line** (`swipe-to-choose`, `spin-the-bottle`)
   - `body.deck.ask` (the key the sample test items and the Figma drafts already carry): optional, length ≤ 60, one line; a new item starts with "Who’s more likely to…".
   - Absent (older items): the app shows its own line. Empty: no line, for cards that already include it.
3. **Open answer: helper line** (`open-answer`)
   - `body.deck.questions[].helper`: optional, length ≤ 80, one line. Shown under the question; empty shows nothing.
4. **Partner picks: new items** (`partner-picks`)
   - New items: deck type `partner-picks`, pillar `quiz`, kind `type-quiz`, catalog `screen` and `type` `partner-picks`. `boardOf` routes deck type `partner-picks` to this board (server and app `variants.ts`).
   - When `body.deck.type` is `partner-picks`:
     - `body.deck.prompts[].q`: required.
     - `body.deck.prompts[].helper`: optional, ≤ 80.
     - `body.deck.ending`: choice `favourite` / `lie` / `rule` ("Pick a favourite" / "Pick the lie" / "Pick one rule (saved to Our deal breakers)"), default `favourite`.
   - At least 5 prompts (the existing rule).
   - The three older items keep their own shapes and behaviour.
5. **Act It Out: new items** (`act-it-out`)
   - New items: deck type `act-it-out`, pillar `do`, kind `do-home` (like the other card games); `boardOf` routes deck type `act-it-out` (and G-1-07 by code, as today).
   - Fields:
     - `body.deck.prompts[].answer` (the words to act): at least 6, the existing rule.
     - `body.deck.seconds` (seconds per turn): setting 15 to 120, default 45.
6. **Pick a Card: rounds** (`pick-a-card`)
   - `body.deck.rounds[]` replaces the flat `body.deck.cards` and the fixed 9 deals: 3 to 8 rounds, a new item starts with 5.
   - `body.deck.rounds[].cards[]` with `tag` (required, ≤ 24) and `text` (required).
   - `body.deck.perRound` (cards per round): setting 2 to 4, default 3. Every round needs exactly `perRound` cards (`minFrom` and `maxFrom`).
   - **Migration needed:** older decks' flat `cards` go into rounds of 3, in order, with leftovers dropped into the last round; `rounds` was a number (9 deals) and becomes the list.
7. **Timer challenge: per challenge** (`beat-the-clock`)
   - `body.deck.challenges[]` becomes `{ text, rule?, target, seconds? }`:
     - `text`: required.
     - `rule`: optional, ≤ 60, one line ("Take turns. No repeats.").
     - `target`: setting 1 to 99, required.
     - `seconds`: setting 10 to 300, optional; it overrides the item's default.
   - `body.deck.seconds`: the item default, setting 10 to 300, default 60.
   - Rounds = the number of challenges (at least 1); the `minFrom: body.deck.rounds` rule and the fixed 60 go. Score = answers tapped vs `target`.
   - **Migration needed:** a string challenge becomes `{ text, target: deck.target ?? 10 }`.
8. **Draw & guess: wrong answers** (`draw-it`)
   - `body.deck.words[]` becomes `{ word, decoys }`:
     - `word`: required.
     - `decoys`: exactly 3 wrong answers, each required (optional on older words).
   - At least 6 words.
   - **Guess behaviour (server chat, 2 Dec):** the guess is typed (owner, 18 Nov; the server checks it, one guess per word). The wrong answers are validated and stored, but they don't change play. Owner, 2 Dec: keep the typed answer.
   - **Migration needed:** a string word becomes `{ word }`.
9. **Slots: 4 to 8 words per reel** (`date-slots`)
   - `body.deck.reels[].words`: 4 to 8, replacing exactly 6. Reels can differ (6, 5, 5).

   **The deck minimum (`DECK_TOO_SHORT`, 5 cards) has to follow these:**
   - Slots: count all words across the reels, not the shortest reel, or a 4-word reel can't go live.
   - Pick a Card: count the cards across the rounds.
   - Timer: no deck minimum (one round per challenge, at least 1).
   - The panel's mock does this.
10. **Spicy world: light games**
    - `catalog.skin: 'light'` (new, optional) marks an item that plays its light board.
    - A game with `skin: 'light'` can sit in the Spicy world (`category` or an `alsoPillars` entry `spicy`, with `only: 'spicy'`, so only adults with Spicy on see it). "has no spicy version" is not raised for it.
    - The panel offers the Spicy world on Play for games with no Spicy version. No new templates.
    - In the entry flow, picking it sets `only: 'spicy'`, `skin: 'light'` and an `alsoPillars` entry for Play › Spicy.
    - The Content tab then reads "Light, in the Spicy world".
11. **Meta line: entered time**
    - The entry asks for "Time it takes" on every quiz and game (`catalog.duration`, e.g. "15–20 min"; required to save a new one).
    - The panel saves `catalog.meta` as "<count> <what> · <time>" ("10 questions · 15–20 min"; Pick a Card: "5 rounds"), and `catalog.minutes` as the upper number (20).
    - The Catalog tab recomputes the meta line when the time or the count changes. Opening an item changes nothing, so older hand-written meta lines stay until edited.
    - Partner picks counts "questions", Act It Out "words".
12. **How it works: per item**
    - `catalog.howItWorks`: optional, up to 3 lines, each 1 to 60 characters, one line, no repeats.
    - Else 400 `INVALID_CONTENT` "catalog.howItWorks: up to 3 lines of 60 characters".
    - The app shows them as the 3 How it works lines on the detail page; absent: the app's template steps.
13. **Import: update by id**
    - Data-entry ids ("WAR-Q01") import as `code: "WAR-Q01"` and `id: "war-q01"`. The same id or code again updates that item's draft instead of creating a new one.
    - **Server:** an import item whose `code` matches an existing item updates that item, whatever its id. Items typed in the panel and imported later don't duplicate.
    - **Panel:** before the check and the import, the panel looks up each code (list search, exact match) and sends the existing item's id, so it updates that item even on a server without code matching. The preview shows "Updates the item with this code".
    - **Keys the import maps** (only where the item doesn't already say it):
      - `title` → `catalog.title`
      - `description` → `body.intro`
      - `image` → `catalog.photo`
      - `interests` → `catalog.interests`
      - `time` → `catalog.duration` and `minutes`
      - `how_it_works` → `catalog.howItWorks`
    - **The data-entry file (done 2 Dec, from Batch 1):** Panel › Import reads `Thirdwheel_DataEntry_BatchN.json` as it is (`src/features/content/lib/data-entry.ts`):
      - **Template:** template and variant names become the board.
      - **Skin:** `normal` becomes light; `spicy` sets the Spicy markers.
      - **Placement:** world and category labels become the category keys.
        - Warm-up and Connect again are worlds of their own.
        - A game sits in Do › Nights in and Play › its world. In the Spicy world it is the light game with `only: spicy`.
      - **Audience:** `show_to` becomes the audience and "shows only when". Stages and living-together wait for the server; an entry that limits them is listed as losing them.
      - **Content:** each template's `content` becomes the body.
      - **Not imported:** `works_apart` comes from the template.
      - **Pictures:** chosen with the file and matched by file name; they are uploaded only for the items that are imported.
      - **Preview:** each row says what it can't carry ("Not carried") and what the panel filled in ("Filled in").
      - **File-level `how_it_works`** (steps per template and play mode) is not imported, because How it works is per item. An entry can carry its own `how_it_works` (up to 3 lines).
    - **Overwrite safeguard:** importing needs the server check first.
      - An entry that holds nothing new for its item is skipped.
      - An item with a draft keeps it unless "Replace its draft" is ticked.
      - Live content never changes until a clinician approves.

**Migration `20261202-10-batch1-shapes` (server, 2 Dec) converts drafts only:**
- Pick a Card: flat cards become rounds of 3, a short tail joins the last round, and `rounds: 9` and `deal` go.
- Timer: a text challenge becomes `{ text, target: deck.target ?? 10 }`, and `rounds` goes.
- Draw & guess: a text word becomes `{ word }`.

Live content is never rewritten, because installed phone builds read the older shapes. The panel converts an item with only live content in an older shape when it opens (`src/features/content/lib/shapes.ts`, same rules). Saving writes the new shape as a draft, and it goes live only when approved. In the app, older live Pick a Card decks with a flat list still play as before.

**Import results:** the server adds `matchedCode` and `askedId` when it finds an item by its code. The same code twice in one import rejects the second ("Listed twice in this import (code X)").

**Server and app:** `atefefazaeli-netizen/app` `claude/compassionate-mayer-as4h2y` @ `cebf7460`, pushed and not deployed.

**Release order (owner, 2 Dec):**
1. Server `cebf7460` (Vahid; backup first; migration `20261202-10-batch1-shapes`, drafts only).
2. Compatible iOS (build 15+) and Android (18+) builds, out to testers and users.
3. Then the panel, `feature/content-fields-batch1`. It's held until the app/server chat confirms step 2.

Content in the new Batch 1 shapes must not be approved or published before step 2. Importing and editing drafts before then is fine.

**Warm-up (owner, 2 Dec):** WAR-Q01 and WAR-Q08 stay in Warm-up only, which shows to couples together 0 to 1 year (owner, 7 Dec; was under 6 months). A second world waits for the product owner's decision on longer couples.

**Mock data:** the Figma-board drafts in the panel's mock are converted the way the migrations would:
- Pick a Card: 6 cards become 2 rounds of 3.
- Beat the Clock: its one challenge becomes `{ text, target: 10 }`, and `rounds` is dropped.

## 19. Spicy look for Pick a Card, Act It Out and Slots (owner, 3 Dec)

The app has a Spicy look for these three games (app commit f87def33). Only the look changes. Fields, limits, modes, scoring, ending and copy stay the same.

**Server (asked on 3 Dec):** in `CONTENT_LIMITS`, `pick-a-card`, `act-it-out` and `date-slots` change from `spicy: 'never'`, `skins: ['light']` to `spicy: 'allowed'`, `skins: ['light', 'spicy']`. The spec version is bumped. The other games stay `'never'`. The panel mock has this change (version 2026-12-03.1). It equals the server again once the server ships it.

**How a Spicy game is stored** (the flag Spicy quizzes use):
- `catalog.only: 'spicy'`.
- `category: 'nights-in'` and `sub: 'From our quiz answers'` (Do, as for every game). **Replaced by the categories (section 23, owner 7 Dec):** there is no "From our quiz answers" category; a Do game has one `Do › Nights in › <play style>` line and one `Do › All worlds › <section>` line.
- `alsoPillars: [{ pillar: 'play', category: 'spicy' }]`: the Spicy world on Play, which a Spicy game needs.
- No `skin` key. `skin: 'light'` still marks a light game in the Spicy world.

**Panel:**
- The Spicy skin lists Card deck (both ways to play) and Slots. Play › Spicy starts switched on and is required.
- The data-entry file takes `skin: "spicy"` on these three games, in the Spicy world only.
- **Look on the template (owner, 3 Dec):** after picking a template that has both looks (Date Slots, Card deck with Pick a Card and Act It Out, and the quizzes with a Spicy version), the Template step shows **Look: Normal / Spicy**. Switching keeps the template and its way to play, and Spicy sets the Spicy world. The panel says Normal where it used to say Light (the stored value is unchanged: no `skin` key, or `skin: 'light'` for a normal game in the Spicy world).
- On an existing game in the Spicy world, the Skin control switches the look: Light sets `skin: 'light'`, Spicy removes it.

**Server, done (3 Dec):** the owner approved the change, and it was pushed as app commit `4340df8a` (limits 2026-12-03.1, no migration). The panel checked the server's limits at that commit: the rules match the panel mock exactly, version included.

**Spicy option follows the server:** the panel lists a Spicy template only when the server's limits give it the Spicy skin. Until 2026-12-03.1 is live, Card deck and Slots show no Spicy option, even with the panel change deployed.

**App (answers, 3 Dec):**
- The spicy look needs `only: 'spicy'` (or category or world Spicy) and no `skin: 'light'`. Fix `29848fd1` makes `skin: 'light'` win.
- **SPI-G01 and SPI-G11 use the Spicy skin (owner, confirmed 3 Dec, matching Figma).** This replaces the earlier "stay light". Nobody else changes the two drafts: the owner switches each in the panel (Content tab › Skin › Spicy, which removes `skin: 'light'` and keeps `only: 'spicy'`) and publishes only after iOS 16 and Android 19 are live for users.
- The Spicy-on filter and the route guard key off the spicy flag, including Do › Nights in.
- The app has no separate Plus gate on Spicy.

**Release order:**
1. Vahid deploys the server at `29848fd1` (limits stay 2026-12-02.2).
2. iOS 16 and Android 19, built with `f87def33` and `29848fd1`, go live.
3. Vahid deploys the server at `4340df8a` (limits 2026-12-03.1).
4. The panel merges `feature/spicy-games` and releases it. Only then is a Spicy game published.

No Spicy game goes live before users have those builds, because older builds show spicy content in the light look.

## 20. Cook together: roles, together line, step tips and timer notes, ingredient amounts (owner, 3 Dec)

The owner reported these missing on her recipe drafts. The app's kitchen mode already plays all of them for the recipes written into the app (`content/cook.ts`); a recipe made in the panel had nowhere to put them.

**Where each side stood before:** the server's `cook-together` limits checked only the ingredients count, the steps count and the step text. The panel builds its form from those limits, so it offered one text line per ingredient ("Spaghetti, 200 g") and step text only (no timer). The app made up the roles and the together line for a panel recipe and dropped tips and notes.

**Server `03fd9a40` (limits 2026-12-03.2, contains 4340df8a):** every field optional, so existing drafts stay valid.

| Field | Rule |
|---|---|
| `body.ingredients[].name` | required, ≤ 40, one line; `textEntry` |
| `body.ingredients[].amount` | ≤ 24, one line, optional; `textEntry` |
| `body.roles` | optional, exactly 2 |
| `body.roles[].title` / `.tasks` | required, ≤ 24 / ≤ 80, one line |
| `body.together` | ≤ 60, one line, optional |
| `body.steps[].who` | choice `me` / `partner` / `together` ("Role 1" / "Role 2" / "Together"), optional, no default: absent, the app splits the steps itself |
| `body.steps[].tip` | ≤ 80, one line, optional |
| `body.steps[].minutes` | setting 1 to 180, optional (the step's timer) |
| `body.steps[].timerNote` / `.doneNote` | ≤ 40 / ≤ 60, one line, optional; shown only with a timer |

`textEntry` (new `FieldLimit` key): a list entry that is plain text skips the rule, so an older "Spaghetti, 200 g" ingredient still counts and passes. No migration.

**Panel (`feature/cook-together-fields`, on top of `feature/spicy-games`):**
- The mock limits equal the server at `03fd9a40` (every template's rules, version included). The checker skips `textEntry` rules on text entries, as the server does.
- **Existing drafts are never rewritten by opening them.** A text ingredient is split into name and amount at the last ", " when the item opens (the app's own rule); it is written back as `{ name, amount }` only when someone saves. On a recipe, an older `need` list becomes `ingredients` the same way. Other Do cards keep `need`.
- The form shows Ingredient and Amount, two roles (Role name, Role tasks), the Together line, and on every step: who does it, a tip, a timer, a timer note and a done note. A step's timer can be cleared ("No timer").
- Write the step text under one key on every step (`body` or `text`): the step-text rule reads the first key any step uses.

**App (`5ec92be9`, iOS 17 and Android 20):** a published panel recipe plays its own roles, together line, who, tips, timer and done notes, and amounts; it wins over a bundled recipe with the same id. Older builds ignore the new keys and play the recipe as before, so publishing is safe for them.

**The five drafts:** the panel can't read production. They look like the owner's copies of the five world dishes in the app's `content/cook.ts` (Mujaddara for two, Dal tadka and rice, Egg fried rice, Arepas with black beans, Spanish tortilla), which is the original to compare against. Their ids are confirmed by a read-only listing (Vahid) or in Content › Recipe order; nobody edits them but the owner.

**Release order (3 Dec):**
1. Done (3 Dec): Vahid deployed server `03fd9a40` (limits 2026-12-03.2). Both API readiness checks pass. No migration.
2. The panel releases `feature/cook-together-fields` (Spicy games and Cook together fields together) as v0.10.0 (owner's go, 3 Dec).
3. Recipes: the owner adds the fields to her drafts and they are approved as usual; the full version plays from iOS 17 and Android 20.
4. Spicy games, SPI-G01 and SPI-G11 included, are published only once iOS 16 and Android 19 are live (not only with testers).

## 21. Who sees it: stage, and games on Play, Do or both (owner, 6 Dec)

**Stage.** "Who sees it: stage" with three tick boxes: 0 to 1 year, 1 to 5 years, 5+ years. Any combination (for example 0 to 1 and 1 to 5). All three ticked, or none, means all couples. 25 Batch 2 items are only for certain stages.

- Field: `catalog.stages: ('0-1' | '1-5' | '5+')[]`, each once. The server accepts one to three and treats three as all couples; the panel leaves the field out for none or all three.
- Panel: tick boxes in the new item's step 4 (Who sees it) and in the item's Tags card. The review line says "together 0 to 1 year or 1 to 5 years". The mock server checks the field like the request below.
- Data-entry file: `show_to.stages` maps `new` = `0-1`, `building` = `1-5`, `long_term` = `5+`. Any other value is a problem on that entry.
- Requested of the server (6 Dec): validation in `validateSnapshot`; `stageFits` in explore `visibleFor`; the field in the explore catalog entry. The couple's band: from `togetherSince` (under 1 year, 1 up to under 5, 5 and over); without a date, from the onboarding stage (crush, u6, 6to12 = `0-1`; 1to3 = `1-5`; 3to7 = `1-5` or `5+`; 7plus = `5+`); no date and no stage: the item shows; a `togetherSince` in the future counts as `0-1`. Agreed with the app/server chat (6 Dec), not built yet.
- Requested of the app: the same rule in `coupleFit.ts` `forCouple`, and `stages` in the fields it keeps from a live row.
- **Older app builds show a stage-limited item to every couple** (they read the global feed and filter on the phone, and drop fields they don't know). Publish stage-limited items once the stage-aware iOS and Android builds are the minimum, or accept that older builds show them to all.

**Games on Play, Do or both.** Every game (Card deck with Pick a Card and Act It Out, Scratch, Spin wheel, Slots, Timer challenge, Draw & guess, Rock paper scissors) has a "Show on Play" and a "Show on Do" switch in step 3. At least one is on.

- Do on: stored as before, on Do (`pillar: 'do'`, `kind: 'do-home'`, Nights in › From your quizzes; **replaced by the categories, section 23: no "From your quizzes", a Do game has one Nights in and one All worlds line**), with Play in `alsoPillars` when Play is on.
- Play only: `pillar: 'play'`, `kind: 'type-play'` (the Play games' kind), `catalog.category` = the Play world (`spicy` for a Spicy game, or a light game placed in the Spicy world with `skin: 'light'`), no `sub`, no `alsoPillars`. The deck type and `screen` are as before, so the board is the same.
- A Spicy game can now be Do only too; on Play it always sits in the Spicy world.
- Data-entry file: an optional `tabs` on a game, `["play"]`, `["do"]` or both. Left out = both, as before.
- Existing items keep their stored tab: the server refuses a pillar change (`PILLAR_MISMATCH`). Their Play listing can still be added or removed under Tags › Extra tabs.
- Server and app (6 Dec, read from the code at app `6dff9104`): the board and limits template resolve from the deck type whatever the tab; the Play listing takes Play items; the app opens a panel game by its board. A Play-only game counts as a game, not a Do night (plant pills, history labels). Still to run in the app: which Play section each deck type lands in, each game opening from Play, and the minimum build.

**Built in the app/server repo (6 Dec, commit `b6e8c2ee`):** the stage field and filter as above (whole calendar years from Together since; the public idea page never shows a stage-limited item), and Play-only games (no server change needed; all 8 deck types resolve the same board). A Play-only game lists only in its Play world, not on Do, and counts as a game. **Owner, 6 Dec: "free plan is free plan": every game, Play or Do, is on the free plan.** Fixed in app/server `b9801137` (on top of `b6e8c2ee`, pushed on `claude/compassionate-mayer-as4h2y`): a panel game never uses a free experience, wherever it sits; it is recognised by `catalog.screen` naming its game board, which the panel always sets. Vahid deploys `b9801137`, not `b6e8c2ee`.

**Release order:** server (stage validation and filter), then the app builds that filter by stage and open Play-home games, then the panel. Until then the panel branch `feature/stage-and-game-tabs` stays unmerged.


## 22. Slots: reel labels and a result sentence per item (owner, 7 Dec)

**Ask:** each Slots game can have its own three ideas (for example WHO / WHAT / HOW LONG), and its own
sentence for how the three picks join into one line.

**Reel labels:** nothing to build. `body.deck.reels[].label` is already a free text field in the panel,
and the app shows it on each reel (uppercased, `SlotReel`). MOVE / WHERE / FOR are only Figma's labels.
The app measured the 88-wide reel: 9 characters fit on one line, 10 wrap and the reel cuts the
word off. **Owner, 7 Dec: labels at most 9 characters** (the content pack's long labels are now
TOUCH, IMITATE / UNTIL, PRIZE, MISSION, GUESSING). **Reel words at most 18 characters** (content pack
brief, 7 Dec).

**Result sentence:** `body.deck.template`, optional, one line, at most 80 characters. The app already
reads it (`slotsFrom`, `slotsPrompt`) with `{move}`, `{where}` and `{for}` for reels 1, 2 and 3, and
uses `{move}, {where}, for {for}.` when it's missing.

- Panel: a "Result sentence" field under the reels, typed with `{1}`, `{2}` and `{3}` and saved with
  the app's tokens, so no app change is needed. The hint names each token by its reel's label, and an
  example line uses each reel's first word. Blank is left out (the app's own sentence).
- Panel check: each of `{1}`, `{2}`, `{3}` at least once, nothing else in braces, one line, 80 max.
- Data-entry file: optional `reel_labels` (three, in move, where, for order, 9 characters each) and
  `result_line` (`"Touch {2} with {1}. {3}."`; `sentence` is accepted as the earlier name).
- Server (asked 7 Dec): list the field in the date-slots limits and check the tokens; length max 9 on
  `body.deck.reels[].label` and 18 on `body.deck.reels[].words[]`. Until it does,
  the panel's form doesn't show the field (the form comes from the server's limits).

**Server, built (7 Dec, app/server `1c203545`, not deployed):** limits 2026-12-07.1. Reel label at most 9,
reel word at most 18, `body.deck.template` optional, one line, at most 80, and the new rule `tokens`
({move}, {where}, {for} each at least once, nothing else in braces): "Result sentence: use {move},
{where}, {for}; missing {for}." / "…; not a slot: {p}." Checked through the limits (approve refuses with
409 CONTENT_LIMIT), not on save. The panel mock now equals the server's limits at `1c203545`; the panel
checks `tokens` the same way and shows its own {1} {2} {3} line instead of the server's in the editor.
The seed word "until someone laughs" is "till one laughs" on the server too.

## 23. Explore categories managed in the panel (owner, 7 Dec: "Panel_Prompt_Categories")

**Ask:** data entry adds, renames, reorders and switches off the categories (titled rows) on Explore,
and places every quiz and game in them. Not built yet: it needs the server's categories model first.

- **Category:** name (at most 32, owner 7 Dec, was 28; unique within tab + scope), tab (Quiz, Play or Do), scope (one world,
  or All worlds), order (drag and drop), active. All worlds categories show when no world is selected.
- **Categories screen:** filter by tab and scope; name, item count and the active switch; reorder;
  add, rename; a category's items, and remove one. Delete only when empty, else Switch off. A category
  with 0 items reads **"Empty, hidden in app"**.
- **Worlds:** section title (editable) and whether the world has a tile in the world row (Warm-up off,
  Connect again off in Release 1).
- **Item form, Placement:** per tab the item is in, "In its world" and "All worlds" pickers of active
  categories; the first picked is the main one. Every tab needs one All worlds category, and one in
  its world unless the world has no tile. Never a category from another world. Item list: a Placement
  column ("Quiz › Laughs › Guess my answer · Quiz › All worlds › …") and a category filter.
- **App:** the active categories for the tab and scope, in order, with the items this couple can see.
  **A category with nothing to show for this couple (after audience, Spicy and any filter) is left
  out.** Items of a world without a tile never show, not even in All worlds.
- **Import:** `category_list` (each tab, scope, name, order) loads first. Each item's `categories`
  lists lines "Tab › Scope › Category" (e.g. "Quiz › Laughs › Guess my answer"); the item is linked
  to every line. An unknown line stops the import and is reported, never created.
- **Owner, 7 Dec:** on the Do tab the scopes are Do's own worlds (Nights in, Eat & drink, Events…),
  not the quiz worlds. Today's categories are **not** carried over: every item is deleted and
  re-entered from the new content pack, which places them all. Approved for the server in the
  app/server chat (categories and the Slots rules); the panel builds once the contract is in.
- **Do categories (owner, 7 Dec):** no "From our quiz answers" category. Do uses the same kind of
  sections as Quiz and Play:
  - Nights in selected: the play styles **Guess each other, Draw it, act it, Spin and dare, Head to head**.
  - No world selected (All worlds): the Quiz and Play sections **Easy start, How well do you know me?,
    Never told you this, Story time, Make them blush, Make it up, Who wins?, Up on your feet**.
  - Every Do game, Spicy ones included, has one Nights in line and one All worlds line, e.g.
    `Do › Nights in › Spin and dare` and `Do › All worlds › Who wins?`.
  - On Do, Nights in counts as the item's own world, whatever its quiz world is: never rejected as
    "a category from another world".
  - The content pack's `category_list` lists all of these.
- **Import answers (7 Dec):**
  - Tabs: `"Quiz"`, `"Play"`, `"Do"` in any letter case, in `tabs`, `category_list` and `categories` lines.
  - Time: the import never refuses an item without `time`. It sets `minutes` from the template's
    default, leaves `duration` empty, and the meta line shows the count only ("10 questions"). The
    preview lists it as filled in. Only the panel's own new-item form requires Time it takes.
  - Images: each entry's `image` (`images/<id>.png`) matches a chosen picture by file name, any letter
    case; PNG, JPEG or WebP up to 5 MB. Pictures go up only for the items that import. The zip is
    unpacked first and the pictures chosen with Choose pictures. At most 200 items per import.
- **Re-entry (owner, 7 Dec):** everything is re-entered from `Thirdwheel_DataEntry_v2.zip` once the
  Categories screen, the Placement block and the Slots fields are live, since every item's category
  lines would otherwise stop the import.

**Panel, built against the mock (7 Dec, branch `feature/explore-categories`, not merged):**
- **Owner, 7 Dec (final):** the content pack decides how many categories there are and how content is
  split between them; the panel only makes it possible. Any number of categories per tab and world;
  an item links to as many as it needs on each tab it is on, in its own world and in All worlds; the
  first on a tab is its main one. No count rule. The pack's `category_list` has 98 categories,
  including Feel closer in All worlds.
- **Content › Categories** (nav, read: `content.read`, changes: `content.edit`): tabs Quiz, Play, Do;
  a world picker (All worlds first; worlds without a tile say so); add (name 1 to 32, unique in its
  tab and world, any letter case); rename; move up and down; Active switch; delete only when empty,
  else "switch it off" instead. Each row: item count and its state in the app ("Empty, hidden in app",
  "Nothing live yet, hidden in app", "Switched off, hidden in app", or "Shows (N live)"). Open a row to
  see its items, link to each, and Remove one (saves that item's draft without it).
- **On every item** (step 3 of New item, and the Catalog tab › Explore categories): per tab the item
  is on, a list for its own world and one for All worlds (switched-off ones are hidden unless already
  linked), any number ticked. The first ticked on a tab is its main one there ("Make main" moves
  another first). A tab with none says the item shows in no titled row there (a note). A category of
  another tab or world is listed as wrong. On Do, Nights in is a Do game's own world.
- **Import:** the pack's `category_list` (tab, scope, name, order; any letter case) is created first:
  missing ones in the order given, then each tab and world is put in that order (others keep their
  place after). Each item is linked to every line in its `categories` ("Tab › World › Category"), in
  the order given. A line that matches no category in the list or on Categories stops the import and
  is reported, never created. A line for a tab the item isn't on, or another world, is that item's
  problem. File version v1 and v2.
- **Import fixes from the first v2 run (data entry, 7 Dec; panel v0.12.1):**
  - A quiz sits in its `world`; its rows are its `categories` lines. The old per-world subcategory
    (`category`, e.g. "Guess My Answer") is no longer required; an older file's one is still read when
    it names a row of that world, else reported as not imported. (103 quizzes were held on this.)
  - Games can sit in Warm-up: stored on Play in Warm-up (`catalog.category: "warm-up"`, or the
    `alsoPillars` Play entry), so Play › Warm-up and Play › All worlds categories fit. Connect again
    still has no games. (7 games were held on this.)
  - Slots `reels` are read as `{ move, where, for }`, as three plain lists in reel order (the v2 pack),
    or as three `{ label, words }`. A reel with no words stops that item; before, plain lists were
    saved with 0 words.
  - Still open: 17 ids that exist as archived records on another tab or template (server
    `PILLAR_MISMATCH`: an existing record's tab and type never change). Needs a server change.
- **Content list:** a Placement column ("Quiz › Laughs › Guess my answer · …") and an Explore category filter.
- **Contract the panel uses (to confirm with the server):**
  - `GET admin/content/categories` → `{ items: [{ id, tab, scope, name, order, active, itemCount, liveCount }] }`
    (`scope`: a world id or `all`; `itemCount`: items linked in draft or live; `liveCount`: live, not unpublished).
  - `POST admin/content/categories` `{ tab, scope, name }` → 201 the category; 409 `CATEGORY_NAME_TAKEN`; 400 for a bad tab, scope or name.
  - `PATCH admin/content/categories/:id` `{ name?, active? }` → the category.
  - `PUT admin/content/categories/order` `{ tab, scope, ids }` (every category of that tab and scope, once) → `{ items }`.
  - `DELETE admin/content/categories/:id` → 204; 409 `CATEGORY_NOT_EMPTY` when items are linked.
  - Items: `catalog.categories: string[]` (ids, at most 24, each once; first of a tab = main), saved
    with the draft and live on approval. List: `GET admin/content?categoryId=` and `categories` on each row.
  - A server without these answers 404: the screens say the categories wait for the server.
- **Server, built (7 Dec, app/server `1c203545`, not deployed):** the contract above, confirmed. The
  panel now matches it exactly:
  - Ids are the server's (`c` + 12 hex); the panel treats them as opaque.
  - 400 `INVALID_CATEGORY` with `details` (`tab: …`, `scope: …`, `name: 1 to 32 characters, one line`,
    `ids: …`); the panel shows the message and the details.
  - The fit rule is the server's `itemPlaces`: the home tab with `catalog.category` and every
    `catalog.alsoIn` world, each `alsoPillars` tab with its category; a tab with no world still takes
    All worlds; on Do, Nights in is a Do game's world (`catalog.screen` or `body.deck.type` a Do game
    board). Spicy comes from the world, not from `only`; Warm-up stays on the home tab.
  - A link that doesn't fit, or to a deleted category, is 400 `INVALID_CONTENT` on create, draft save,
    import and approve (`catalog.categories[2]: no category cx`, `catalog.categories[0]: “Walks” is on
    do › outdoors; this item is on do › eat-drink`). The item's field lists such links in red ("The
    server refuses to save these: untick them") and the editor lists the server's details.
- **Server `1d6af56b` (7 Dec) and panel branch `feature/categories-warm-up`:**
  - Warm-up has a tile on Quiz and Play, with the note "Shows only to couples together 0 to 1 year."
    on the Categories screen and on every item's field. Clear-air still has no tile.
  - Do › Spicy is a scope (after Eat & drink), as on the server.
  - At most 24 categories per item: the field stops ticking at 24 ("untick one to pick another"),
    the import reports an item with more lines.
  - `PUT admin/content/categories/order` answers that tab and world's list only, with 1-based order.
- **Found against a local copy of the server, fixed in the panel (7 Dec):**
  - The import lost the other worlds' categories after putting one world in order (the server answers
    that world only), so later lines read as unknown. It now keeps the rest.
  - Pictures went up in parallel and hit the upload limit (30 a minute): 6 of 18 failed. They now go
    up one at a time, wait when the server says "too many" (same Idempotency-Key, up to 4 tries), show
    "Uploading pictures: X of N", and list any item imported without its picture.
  - Matching a file's codes made one request per code (195 for a full pack, over the 120 a minute
    limit). It now reads the content list page by page.
  - A quiz can be placed on its world only (no category in it): a "world only" chip on New item.
  - A line of another world that also names no category was reported as "another world". It now
    reads "isn't in category_list or on Categories" and stops the import, like any unknown line.
  - "Also in Warm-up" said "under 6 months"; it now says "0 to 1 year".
- **Local run, all passed (7 Dec):** 195 items with pictures (6 "too many" answers waited out, every
  picture up; about 6 minutes, set by the 30 pictures a minute limit), links and order matching the
  pack; re-import of the same file skips every item and creates no category twice; the item field on
  Quiz, Play, Do, Spicy and Warm-up items, Make main, a category deleted elsewhere, a world change;
  approve, held content, a template limit (409 shown), live category states, Remove then Delete
  (refused until the removal is approved), unpublish and restore. Unpublish needs `{ expectedRev }`:
  without it the server answers 400.

## 24. Delete content and move old records on import (data entry, 7 Dec)

Data entry's v0.13.0 run: 175 of 195 items pass. 19 are refused because an archived record with the
same id has another tab or type (`PILLAR_MISMATCH`), and WAR-G03 because its file says "Film TV and
music" (the interest is "Film, TV and music": fix the file). There is no way to delete an item, so 35
empty rows and 171 archived records stay in the list.

**Server, built (7 Dec, app/server `561eda46`, not deployed):**
- **Delete:** `DELETE admin/content/:id?expectedRev=` → 204, permission `content.delete` (Owner and
  Content editor). Only a record that isn't live (unpublished, or never approved); 409 `CONTENT_LIVE`
  for a live one. The draft goes too; the change log and versions stay so the app's past play history
  still resolves; the id and code are free again at once; audited.
- **Move on import (option a):** an import of a record that isn't live takes the file's tab and type.
  The result, dry run included, carries `movedFrom: { pillar, kind }`; the change log entry carries
  `meta.movedFrom`. A live record still answers 409 `PILLAR_MISMATCH`.

**Panel, built on `feature/content-delete-moved` (held until the server ships):**
- Item page: Delete for a record that isn't live, confirmed by typing its code (else its id). Hidden on
  live items and with unsaved edits disabled. Leaves for the list after.
- Content list: select rows, "Delete N not live" deletes those one at a time, confirmed by typing
  "delete N"; live rows are left and counted. Results in a toast.
- Import check and report: "Moves from Do › Do at home to Play › Live game: the old record isn't live,
  so it takes this file's tab and type" (report: "Moved from …"). A move is never skipped as "nothing
  new". The item's change log shows "Moved from …".
- Until the server sends `content.delete`, no one sees Delete; until it sends `movedFrom`, nothing
  reads "Moves from" and the 19 stay rejected as today.
- Matched to `561eda46`: the change log's `deleted` entry reads "Deleted: WAR-G08, Play › Live game"
  (a new record with the same id shows it in its history); restore and rollback of a snapshot from
  before a move are refused (409 `PILLAR_MISMATCH`, shown as the server's message).
- **Joint run against a local copy of server `561eda46` (7 Dec), all passed:** an editor deletes a
  never-approved item from its page after typing the code (the button stays off until it matches;
  the item is 404 after); a live item shows no Delete and the server answers 409 `CONTENT_LIVE`; a
  reviewer sees no Delete and gets 403; a stale rev is 409 `CONTENT_CONFLICT`, no rev 400; the list
  deletes 2 of 3 ticked rows and keeps the live one; an import check of the unpublished WAR-Q01 as a
  Do card reads "Moves from Quiz › Your turn to Do › Do at home" and the live CON-Q02 is refused
  ("Unpublish it first…"); the import moves it (draft in review, change log `movedFrom`), its History
  shows "Moved from", and Restore shows the server's refusal; deleted and imported again, it is a new
  record whose History shows "Deleted: WAR-Q01, Do › Do at home". A deleted id's change log answers
  404 until the id is used again.

