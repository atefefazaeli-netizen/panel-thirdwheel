# Test items and "Remove test items"

The TestFlight build is a production build: it shows only **published** content (approved by a
content reviewer). So test entries go through draft, review and approval like real content, and are
taken down in one step before launch.

## How a test item is made

- **New item** (Content › New item) has a **Test entry** switch, on by default. It saves the item with
  a title that starts with `TEST · ` and an id that starts with `test-`.
- **Import › Load the sample test items** fills in one sample per template. Every sample has both marks.
- An item's id never changes after it is created. Its title can change, but only through a draft.

## How "Remove test items" finds them

It is on Content, for staff with the `content.unpublish` permission (Content reviewer, Owner).

1. It searches the content list for `TEST` and for `test-` (every page), using the panel's normal
   admin route `GET /api/v1/admin/content`.
2. An item counts as a **test item only when all three hold**:
   - its id starts with `test-`, **and**
   - its title starts with exactly `TEST · ` (the draft's title when it has a draft, otherwise live's), **and**
   - it is not seeded Release 1 content (`needsReview` is false).
3. Items with only one of the two marks (for example a real item someone retitled `TEST · …`, or an id
   that happens to start with `test-`) are **listed as "Not touched"** so a person can check them, and
   nothing is done to them.

Code: `src/features/content/lib/test-items.ts` (`isTestItem`, `looksLikeTest`, `planFor`), tested in
`test-items.test.ts` and `routes/data-entry.test.tsx`.

## What it does to each test item

Nothing happens until you type `REMOVE` and confirm. Then, one item at a time:

| The test item is                    | What happens                                                                        | API call                           | Can it be undone?                        |
| ----------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------- |
| Live (published)                    | **Unpublished**: hidden from the app and Explore. Its versions and history stay.    | `POST admin/content/:id/unpublish` | Yes: Restore on the item                 |
| Never published, with a draft       | **Draft discarded**: the draft is cleared. The item record and its change log stay. | `DELETE admin/content/:id/draft`   | The draft text is gone; the record stays |
| Already unpublished, or no draft    | Nothing                                                                             | none                               |                                          |
| Carries only one mark, or is seeded | Nothing ("Not touched")                                                             | none                               |                                          |

- **Nothing is deleted from the database.** The panel has no delete route for content.
- Each write sends the revision the dialog listed (`expectedRev`). If someone changed the item in
  between, the server answers 409 and the item is reported, not changed.
- Every write is in the audit log under the person who ran it.
- Discarding a draft needs `content.edit` too (Owner has it). Without it, those rows are reported and
  left alone.
- A live test item with a pending draft is only unpublished; its draft stays.
