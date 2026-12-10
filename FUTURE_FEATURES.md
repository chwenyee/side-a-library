# Future possible implementations

Ideas for the Side A music library website. This is a backlog for future consideration, not an implementation plan or a commitment to build these features. No implementation is requested for now.

## 1. Export / import your collection

- **Purpose:** Download albums, shelves, ratings, tags, and notes as a backup file, then restore them in another browser.
- **Possible scope:** JSON export, import preview, validation, and duplicate handling before applying changes.
- **Learning concepts:** JSON serialization, data validation, schema versions, and handling duplicates.

## 2. Personal music stats page

- **Purpose:** Explore your rating distribution, most-used tags, and albums added each month.
- **Possible scope:** A small dashboard with charts and collection totals. Albums with unknown added dates should be accounted for separately.
- **Learning concepts:** Data aggregation, grouping, derived statistics, and charts.

## 3. Listening diary

- **Purpose:** Record when you listened to an album, with a short entry for each listen, to capture how your opinion changes.
- **Possible scope:** Multiple dated entries per album, alongside the existing general album note.
- **Learning concepts:** One-to-many relationships, timestamps, and chronological views.

## 4. Pick my next listen

- **Purpose:** Randomly choose an album from a shelf or your unrated records.
- **Possible scope:** Choose a source, pick a record, and reroll. Show a helpful message when nothing qualifies.
- **Learning concepts:** Random selection, constraints, and empty states.

## 5. Ranked lists

- **Purpose:** Create lists such as “My top 10 of 2026,” with an order and a comment for each album.
- **Possible scope:** Named lists, albums selected from the library, per-entry comments, and reordering with drag-and-drop plus keyboard or move-button controls.
- **Learning concepts:** Ordered data, relationships with per-entry metadata, drag-and-drop, and accessible reordering.

## 6. Favourite tracks

- **Purpose:** Mark standout songs in an album’s tracklist.
- **Possible scope:** Favourite individual tracks and show those favourites when reopening the album.
- **Learning concepts:** Relationships between albums and tracks, stable identifiers, and persistence.

## 7. Compare albums

- **Purpose:** View two albums’ ratings, notes, and tracks side by side.
- **Possible scope:** Select two library albums and open a comparison view that adapts to mobile screens.
- **Learning concepts:** Reusable interface components, selection state, and responsive layouts.

## 8. Shelf descriptions

- **Purpose:** Give each shelf a description, cover, and personal introduction.
- **Possible scope:** Editable shelf details displayed above its albums.
- **Learning concepts:** Editing richer content, extending a data model, and media handling.

## 9. Grid / list view

- **Purpose:** Switch between visual album covers and a compact table or list.
- **Possible scope:** A view toggle that retains the current shelf, search, filters, and sorting.
- **Learning concepts:** Multiple views of the same data, reusable components, and UI state.

## 10. Album of the moment

- **Purpose:** Feature one record at the top of the website with your own short write-up.
- **Possible scope:** Select or replace a featured library album and edit its introduction.
- **Learning concepts:** Customisation, shared state, and references to existing records.

## 11. Listening queue

- **Purpose:** Choose a few albums to listen to next and arrange their order.
- **Possible scope:** Add library albums to a queue, reorder them, and mark them as listened to or remove them.
- **Learning concepts:** Queues, ordered collections, and state transitions.

## Earlier suggestions for sequencing

- Backup and restore was suggested as a small milestone before accumulating more personal data, followed by listening stats.
- Ranked lists was suggested as a creative extension of shelves: shelves group records, while ranked lists add order and an explanation for each choice.
- These are suggestions only. No priority or implementation order has been agreed.
