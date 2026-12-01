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

## 12. Couple type: all couples, only two women, only two men

- **What the owner wants (30 Nov):** on Who sees it, one choice per item: **All couples** (the
  default), **Only two women** or **Only two men**. A limited item shows only to that kind of
  couple and is hidden from everyone else, straight couples included.
- **Today:** nothing knows a couple's make-up. Each person's gender is on their own profile
  (`woman`, `man`, `nonbinary`, `other` or not set), private, never shown to the partner. No content
  is filtered by it.
- **Panel (done, owner 30 Nov: "this has to be easy to enter"):** Who sees it › Couples: All couples
  (default, nothing saved), Only two women or Only two men, saved as `catalog.couples: 'women' | 'men'`.
  Until the server and app filter on it, a limited item shows to every couple, so the form, the
  review and the Approve dialog all say so: don't approve a limited item before the update.
- **Server needs:** a content field (for example `catalog.couples: 'women' | 'men'`, absent = all
  couples) in the content validation; Explore (`forCouple`, the catalog and Spicy rules alike)
  shows a limited item only when both partners' gender is `woman` (women) or both `man` (men). A
  partner who is non-binary, chose other or hasn't set a gender, and anyone not linked yet, sees
  only all-couples items.
- **App needs:** the same rule where it filters its bundled catalog (`coupleFit.ts`), from a value
  the server gives (the couple matches women / men / neither), never the partner's gender itself.
- **Privacy, for the owner to decide:** a partner who sees "Only two women" items can tell that the
  other partner's profile says woman. Gender is private today ("never sent to the partner"), so this
  changes that promise slightly; the About you copy may need a line about it.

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
