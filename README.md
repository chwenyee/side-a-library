# Side A

A personal music shelf and listening journal. Start with six sample albums, add/delete your own, see when they were added, browse shelves, search titles/artists/tags, favourite records, rate in half-star steps, edit personal tags, and keep listening notes. Look up real album covers through MusicBrainz and Cover Art Archive, with illustrated fallbacks.

## Run it

From this folder, run:

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

Open http://127.0.0.1:4173. Stop the server with Ctrl+C. JavaScript modules need a web server; opening index.html directly is not supported.

There are no packages to install. The optional Google Fonts stylesheet and album artwork search need internet; the rest of the app works offline while the local server is running. It falls back to system fonts and illustrations when remote assets are unavailable.

## Our first concepts: data, state, view

- **Data** describes the music: album ID, title, artist, and shelf membership. Find the six examples in `model.js`.
- **State** describes what can change: your rating, note, favourites, active shelf, and search text. Find `state` in `app.js`.
- **View** turns data and state into the page. `albumCard()` is a reusable component; `renderLibrary()` builds the visible collection.

Trace a rating click: the click handler reads the selected star → `saveEntry()` updates state and browser storage → `renderRating()` and `renderLibrary()` update the display. This is a small, framework-free example of the same data flow used in larger applications.

`styles.css` controls presentation. Its media queries change the sidebar into horizontally scrollable shelf navigation and the grid into two columns on phones. The data and state stay the same.

## What is saved?

Albums, added dates, deleted starter IDs, ratings, favourites, notes, personal tags, and artwork choices are stored together in this browser's `localStorage`, under `side-a.library.v2`. Older `side-a.collection.v1` and `side-a.albums.v1` data is read automatically on upgrade and retired after the first successful save. Existing albums and annotations are preserved. Notes save when you leave the field or close the album, and there is also a Save note button. Clearing browser data removes them. They are not synchronised between devices, backed up, or protected by account sign-in. Use the same address and port to access the same stored collection.

Choose **Add album**, enter a title and artist, and optionally add tags, choose an album cover, and paste an HTTP or HTTPS listening link. New albums appear in **All records** and **Still to explore**, including when you were searching or viewing playlists before adding. Open the new album to rate it, favourite it, edit tags, change its cover, and write a note. With no listening link, its link searches Spotify. If browser saving fails, the form keeps your details and shows an error.

## Start with an artist or album

In **Add album**, type at least two characters in either field. Album-title suggestions show the title, artist, year, and release type. Choosing one fills both required fields and connects the album to its artwork and track-list lookups. Album, EP/mini-album, and single releases are included.

Starting with the artist shows artist suggestions, including aliases and disambiguating details. Choosing an artist fills that field, focuses the album field, and suggests albums by the selected artist's unique ID. You can narrow the albums by typing part of their title. You can also type both fields yourself without choosing suggestions.

Use Up/Down arrows and Enter to choose, Escape to dismiss, or click/tap a result. Suggestions wait 650 ms after typing stops, share the music service's request queue/cache, and cancel obsolete requests when fields change or the form closes. Korean input composition completes before a search is sent. Service failures leave manual entry available. Editing a selected title or artist clears the previous album/cover match to avoid attaching the wrong metadata.

This introduces **debouncing** (waiting for a pause in typing) and **stale-response protection** (ignoring results for input that has since changed). `suggestions.js` builds and validates searches; `album-autocomplete.js` manages the dropdowns and keyboard interaction.

The Playlists tab explains that playlist support is a later milestone. Editing album titles/artists, accounts, and music service imports are not implemented yet. No Spotify account integration or API keys are used.

## Filter and sort your records

Use the compact **Sort by**, **Rating**, and **Tag** dropdown buttons beside search (wrapping below it on narrow screens). Each dropdown marks the current choice; active ratings and tags appear on their buttons. The sort choice is checked in its menu and shown in the button's tooltip. Choose an option to apply and close, click outside to dismiss, or press Escape to close and return focus to its button. Tab and Enter/Space work with the buttons and options.

Within any shelf, sort by **Recently added**, **Highest rating**, **Lowest rating**, **Album title A–Z**, or **Artist A–Z**. Unknown added dates appear last; unrated albums appear last in either rating sort. Equal dates retain library order; equal ratings use album title. Titles and artists use natural alphabetical order, so Record 2 comes before Record 10.

Combine search and record type with **Rating** (unrated or a minimum from 0.5 to 5 stars, shown compactly as **4.5+ ★**, for example) and **Tag**. Tags include the current tags shown on your albums, with equivalent spellings grouped. The results show how many records match out of the selected shelf's total. Shelf navigation counts and the heading badge keep the full total. **Clear filters** resets search, record type, rating, and tag, keeping the sort choice. Empty filtered views offer guidance rather than the empty-shelf Add album action.

Filters and sorting stay active when switching shelves during a visit; refreshing resets them. Adding records or creating/deleting a shelf clears filters so the resulting records are visible. These choices never alter saved albums or annotations.

`library-view.js` demonstrates a **derived view**: select a shelf, filter its records, sort a new array, and return the results and total. Keeping this calculation separate from the page makes combined filters and ordering straightforward to test.

## Custom shelves

Your shelves open with their own illustrated cover above the shelf name, icon, and description. All records and Favourites keep the original welcome section. Use **Change cover**, **Shelf options**, or **New shelf** to choose **After hours**, **Colour waves**, **Open horizon**, **Quiet afternoon**, or **No cover**. Cover changes save with the rest of the shelf form; cancelling keeps the previous choice. Existing shelves receive an initial cover based on their name or icon, and saved choices stay the same when renamed. Choosing No cover keeps a compact shelf heading and does not restore the welcome section.

The four textured illustrations are bundled locally in `assets/shelf-covers/`, so viewing and changing covers works offline. They were created with the built-in image generation tool; their full prompts are recorded in `assets/shelf-covers/generation.json`. Shelf data stores a gallery ID, without adding image data to browser storage.

Give each editable shelf a line icon and an optional description through **New shelf** or **Shelf options**. Choose from twelve icons: shelf, record, repeat, moon, explore, headphones, heart, star, coffee, sun, rain, and journal. Emoji can also be included in shelf names. The chosen icon appears beside the name in navigation and at the top of that shelf.

Descriptions support up to 10,000 characters of plain text and retain paragraph breaks. They appear below the shelf heading; descriptions longer than four visible lines offer **Read more** and **Read less**. Editing always shows the full text. Clear the field to remove a description. Name, icon, and description save together; cancelling leaves them unchanged, and a failed save keeps your draft available to retry. Existing shelves keep their original icon meaning and start without a description. All records and Favourites remain fixed library views.

Choose **New shelf** in the sidebar (or the scrolling navigation on a phone), enter a unique name of up to 40 characters, and create it. The new shelf opens immediately. Use **Add album → Choose from library** to select several saved albums, or **Find a new album** to search for a new discovery. Both paths add directly to the shelf you opened them from and keep you there after saving. Select any editable shelf and use **Shelf options** to rename it or delete it. The starter shelves can be renamed or deleted too; **All records** and **Favourites** remain built-in library views.

The library picker searches album titles, artists, and personal tags; selections remain checked when a search hides them. Albums already at the destination are checked, disabled, and labelled **Already added**, so they are not counted as new selections. **Clear selection** clears all pending choices. When opened from All records, choose a destination shelf (or Favourites) in the picker first. Cancelling changes nothing; a failed save leaves the selections available for retry. New album entries continue to use the existing artist/album suggestions, cover lookup, and notes flow.

Open an album and use **Your shelves** to check any number of shelves. Each change saves immediately, with a saved message; if browser storage fails, the selection stays visible with **Retry save**. Uncheck all to keep it only in All records (and Favourites if you favourite it). Saving a note keeps these shelf choices. **New shelf** inside the album panel creates a shelf and adds that album with the other currently checked memberships. Ratings, notes, tags, covers, and track matches stay attached to the same album.

Deleting a shelf requires an inline confirmation and removes only the shelf and its memberships. Albums and annotations stay in All records, and memberships in other shelves remain. Renaming keeps the shelf ID, so its memberships do not change. Counts, names, and memberships update immediately and survive refresh. Failed saves retain the previous library and keep your form/checkbox selections available to retry.

Shelf definitions and per-album `shelfIds` are saved in the existing `side-a.library.v2` object. Older libraries without these optional fields retain the starter shelves and their original assignments. An explicit empty membership list stays empty; deleted starter shelves do not reappear. New albums initially go to Still to explore if that shelf still exists, using its current name.

This is a **many-to-many relationship**: each shelf has a stable ID, each album has a stable ID, and a membership connects them. `shelves.js` handles names, definitions, and membership changes without changing the previous library. As an exercise, trace how a shelf rename updates its displayed name while the album's stored shelf IDs stay the same.

## Delete albums and track added dates

Open any album, then choose **Delete album** at the bottom of its details. The inline confirmation explains that its rating, tags, artwork choice, and notes are also removed. **Keep album** cancels. After **Delete from shelf**, a 15-second **Undo** option restores the album, its original date, and annotations. Undo is temporary and disappears when you refresh or another notification replaces it.

Deleting works for the six starter albums too. Their IDs are saved as excluded starters so they stay deleted after refreshing. A failed save leaves the album on the shelf and displays an error. The stored library is written as one JSON value, so its album list and annotations change together.

New albums receive an `addedAt` UTC timestamp when submitted successfully. Cards show the added date; album details also show the time, formatted in the browser's local timezone. Changing a rating, cover, tag, or note does not change this timestamp. Existing albums and starter albums show **Added date unknown** because their original addition dates were not recorded. Reloading older data does not assign a made-up date.

This introduces **data migration**: reading an older storage format, preserving its meaning, and writing a newer format. It also completes the basic create/read/delete flow alongside the existing annotation updates. `readLibrary()` handles the upgrade; `writeLibrary()` commits a full library; `removeAlbum()` and `restoreAlbum()` describe changes without mutating the previous library.

## Learning milestone: creating data

The add form turns user input into a new album with `createAlbum()` in `model.js`. Validation trims whitespace, requires a title and artist, and checks the optional listening link. A unique ID keeps each album connected to its own ratings and notes, even if two albums have the same title.

The submit handler in `app.js` follows this flow: read the form → validate → assign a unique ID → save the album list → update state → render the shelf. `readAlbums()` restores added albums before `readCollection()` restores ratings and notes. Album titles and artists are escaped when inserted into HTML, so text containing `<`, `&`, or quotes stays text.

“Just for you” describes this local prototype; there is no authentication yet.

## Half-stars, tags, and artwork

- Select the left half of a star for 0.5, 1.5, 2.5, 3.5, or 4.5; the right half selects a whole star. Keyboard users can Tab to any of the ten labelled rating buttons and activate it with Enter or Space. Clear rating returns to unrated; an unrated album is stored as 0.
- Personal tags can be added in the add form or edited on any album's detail panel. Save an empty tag field to remove all its personal tags. Defaults from starter albums apply only until you save your own. Use up to eight comma-separated tags, at most 32 characters each. Tags and shelf memberships are edited separately.
- **Find album cover** sends the title and artist to the public MusicBrainz release-group search API, restricted to albums. Choose a matching preview; selecting a result changes only the cover, preserving your title, artist, rating, tags, and notes. You can use **Use illustration** to undo that choice. Changing the title or artist in the add form clears its previous artwork selection.
- Artwork is served directly by Cover Art Archive / Internet Archive, and source links are displayed. An illustration remains underneath if an image disappears. Not every album has artwork, and the selected cover can represent a different edition; preview it before choosing. These are album lookups, not playlist cover lookups.
- No Spotify integration, API key, or music service account is needed. [MusicBrainz API access](https://musicbrainz.org/doc/MusicBrainz_API) is free for non-commercial use; album artwork retains its original copyright. [Cover Art Archive documentation](https://musicbrainz.org/doc/Cover_Art_Archive/API) describes the cover endpoints. Spotify's current [Personal tier](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers) requires the app owner to have Spotify Premium.
- Searches use the browser's User-Agent, are queued at least 1.1 seconds apart in this page, cached for this visit, and back off on busy/rate-limited responses. Other tabs/devices share the service's IP limit; avoid bulk searches. A deployed application can add a backend for central rate limiting and an application-specific User-Agent. No listening notes, ratings, or tags are sent in artwork search requests.

The new learning concept is **asynchronous work**: search starts → the page shows a loading state → results or an error arrive later. `artwork.js` builds searches and validates their results; `musicbrainz.js` handles shared requests, rate limiting, and caching; `artwork-picker.js` is the reusable UI component shared by the add form and album details.

## Album track lists

The album panel shows a **Track list** directly below its listening link. When the album already has a MusicBrainz match from a cover selection, tracks load automatically. Otherwise choose **Find tracks** and select the matching title/artist. A match can be selected even when no cover is available.

The app browses up to 25 official editions, initially choosing one with fewer tracks (then preferring digital media and an earlier date). The **Edition** selector lets you switch versions. Track numbers, titles, durations, and separate discs are displayed; unavailable durations appear as a dash. The source edition is linked under the list. Lists are metadata only, with no audio playback.

Your matched album and selected edition are saved independently of its cover, notes, and rating. Choosing **Use illustration** retains the track match. Selecting a different artwork album switches the track match and resets its edition. Requests are cancelled when the panel closes, and cached for this visit; reopening or refreshing can still require internet. Empty/error states offer matching or retrying without blocking notes and ratings.

This introduces a useful data-modelling distinction: a **release group** identifies an album, while a **release** identifies a particular edition and its track sequence. `tracks.js` translates API data into track lists; `track-list.js` displays them; `musicbrainz.js` shares request throttling and caching across artwork and tracks.

## Small learning exercise

Try changing one album's genre in `model.js`, then refresh. Before doing it, predict which part of the card will change. Next, find the line that limits the mobile grid to two columns and try one column.

## Check the data logic

```powershell
node --test
```
