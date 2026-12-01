# Content entry: what waits for the server

The content entry flow (owner, 27 Nov) is built in the panel on `feature/content-entry-flow`. These
parts of the approved design need the API, or the app, first. They are **not in the form** until
then, so nobody enters something that would not be saved. Each one goes to the app and backend
chat as a change request; the panel side is small once the server is ready.

## 1. Relationship stage

- **What the owner wants:** on Ranking, tick which couples an item suits most: 0 to 6 months, 6
  months to 1 year, 1 to 3 years, more than 3 years. Several can be ticked.
- **What it does:** a lift in Explore for couples at that stage. It never hides anything.
- **Server needs:** a content field (for example `catalog.stage: string[]`), accepted by the content
  validation, and a ranking rule in `couple-rank.ts` that reads the couple's `togetherSince`. No lift
  when the couple has no date.
- **Panel then:** four chips on Ranking (the values are in `src/features/content/lib/entry.ts`,
  `STAGES`).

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

## 15. Content images

- **What the owner wants (1 Dec):** one image per item (each quiz, game or Do idea), uploaded in the
  Content step and seen in the review. The app shows it at the top of the detail page and on the
  Explore card (one picture for both, as `src/features/explore/art.ts` does).
- **Panel (done):** an Image field in the entry flow's Content step and in the item editor: upload
  (PNG, JPEG or WebP, up to 5 MB), replace or remove. Saved as `catalog.photo` = the address the
  upload returns; no image = the key left out. The review shows it on the Explore card and the
  detail page. Until the server has the route, an upload says "Image upload isn't on this server
  yet" and the item still saves without one.
- **Server needs (same shape as the Website images, WEBSITE_API.md › 8):**
  - `POST admin/content/media` (`content.edit`), multipart field `file` → 201
    `{ id, url, contentType, size, width, height }`. PNG, JPEG or WebP read from the bytes (no SVG or
    GIF), at most 5 MB, metadata stripped (EXIF location and the rest), stored privately. Refused:
    422 `CONTENT_IMAGE_REFUSED`.
  - `GET admin/content/media/<id>.<png|jpg|webp>` (`content.read`): the bytes, live or not, for the
    panel's preview.
  - `GET content/media/<id>.<ext>`: the bytes for the app, only while a live item uses the image;
    404 `CONTENT_MEDIA_NOT_FOUND` otherwise.
  - Content validation: `catalog.photo` only an address that upload returned (or left out).
  - Audit `content.media.upload`, target `content:media:<id>`.
- **App needs:** read `photo` from published content (`LIVE_FIELDS` in
  `src/features/explore/release1.ts`), so an item without a content code shows its own image
  (`ideaImage` rule 2) instead of the plain world colour. Spicy cut-outs keep the transparent look.
- **Content rules (owner's guide):** Cut-out zine style, no stock photos of people, no text in the
  image, Spicy art as a transparent cut-out. The image goes through review and approval with the item.
