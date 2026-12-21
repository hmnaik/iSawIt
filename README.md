# iSawIt

A simple web app (PWA) for quickly logging wildlife sightings on **Barro Colorado Island (BCI), Panama**. Tap a species each time you see an individual, then export the session as a CSV file.

Everything is stored on your own device. There is no account and no server.

## Moving to isawit.app
iSawIt has moved from https://hmnaik.github.io/iSawIt/ to **https://isawit.app/**.

**Your data will not move by itself:** the browser keeps data separately for each address, so the app at the new address starts empty.

- **At the old address:** end your session, save each finished session with its download arrow (a ZIP if it has voice notes; **Export all sessions** leaves the notes out), and select **My list** and use **Export**.
- **At https://isawit.app/:** install it to your home screen, then select **My list** and use **Import**. Sessions cannot be imported back: they stay in your downloaded files.
- Spots and hidden species have to be set up again.

Free for noncommercial use, including research, education, conservation and personal use. Commercial use needs a licence.

Contact: hello@isawit.app

---

## For users

On first opening, the app asks you to agree that it is free for noncommercial use only. New users are then offered installation (on phones) and three setup steps (name, spot, species list), all of which can be skipped. It has a **How to use** button at the top right of the start screen: three cards (Get started in 3 steps, Species lists, Logging and storing), with a **Download PDF** button for a one-page version. **Contact us**, **About** and **Privacy**, three buttons further down the start screen, each open a card.

### Getting started
1. Open https://isawit.app/ in your phone's browser.
2. Optional: install it so it opens like a normal app.
   - **Android / Chrome:** tap **Install app** below **Start session**, or use the browser menu.
   - **iPhone / iPad:** tap Share, then **Add to Home Screen**. Do this before you start recording: the installed app keeps its own data, separate from Safari.
3. Use the same browser or installed app each time, because your data is stored there.

### Starting a session
On the start screen, fill in:

| Field | What it does |
|---|---|
| **Observer** | Your name. It is remembered for next time. |
| **Spot** | Where you are. Use **+ Add spot** if yours is not listed. **Remove spot** removes the selected spot if you added it yourself; past sessions keep it. |
| **Species list** | Which species you will see (see below). |
| **Advanced settings: Species names** | Show **Common names** (default) or **Latin names**. This only changes what is displayed. The CSV records both names when known. Latin names are shown in *italics*. |
| **Advanced settings: Voice note length** | Maximum length of a voice note: 15, 30 (default) or 60 seconds. It is remembered for next time. |

Tap **Start session**. Allow location access (precise, if your phone asks) so that every sighting gets its own GPS position. The screen and GPS stay on while a session is running.

### Choosing a species list
There are two separate lists on the start screen.
- The **Species list** card has two choices, **Region** (left, preselected on a new phone) and **My list** (right). Only the controls of the chosen one are shown.
- **Region:** the species list of one place, with a **Quick list** and a **Full list**. A new phone has none: tap **Download a region**, pick your place and wait a moment. It is saved on the phone and works offline afterwards. Once a region is on the phone, the button on the left of **Import** and **Export** reads **Manage regions**. The card it opens lists the available regions by country, with **Download**, **Use**, **Update** (when a newer version exists) and **Remove**. Removing a region never touches your sessions, and if you added species to it, you choose between **Remove, keep my additions** (they come back if you download it again) and **Remove and delete my additions**. Below the Quick and Full choice are **Import** and **Export**: they cover only the species *you added* to that region (the built-in list always comes from the download, so it is never exported). Each region has its own additions and its own hidden species; export gives a file named after the region. Regions available now: Barro Colorado Island (Panama), where the Insects Quick list holds only 50 species, as a test.
- **My list (build your own):** yours, for anywhere. It starts empty. You add only the species you want, and they are kept for all future sessions. It does not change when you change region. Species you add to My list do not appear in a region, and the reverse.
- A region needs internet once (to download); counting needs none. Offline phones that already have a region keep working.

### Recording sightings
- Pick a group tab. Quick and Full have **Bats, Birds, Mammals, Insects**. My list shows only the groups you have put species in (see below).
- **Tap a species** to count one individual. The number on the card goes up and each tap is timestamped.
- **Several at once:** after a tap, the bar at the bottom shows **×N**. The bar, with the microphone and **×N**, stays for two minutes. Press it and type how many are in the group; the tap you just made counts as one of them, and the app adds the rest, with the time and position of that tap. The button then hides for that sighting, so tap the species again for more.
- Tapped one by mistake? Press **−** on that card to undo the latest one.
- **Remove several:** press and hold **−** (about half a second), type how many, and confirm once. The newest sightings of that species are removed first. Typing more than the count shows "Invalid entry" in red and changes the number to the count. The confirmation says how many voice notes will be deleted.
- **Search** looks in the names shown (common or Latin; a species without a common name is shown and found by its Latin name), and ignores hyphens and apostrophes. In a Quick list, searching also shows matches from the Full list, below the Quick ones; tap one to count it, and it stays in your Quick list. The search box stays at the top while you scroll. Press the **Observed** chip beside the search box to show just the species you have recorded in this session.
- **Common names / Latin names** in the **Edit list** menu (the floating button) switch the names during a session. It applies to that session only; the next one starts with the choice on the start screen.
- The header shows individuals, species, elapsed time and GPS status.

### GPS positions
Each tap saves where **you** are standing at that moment (not where the animal is).
- **`GPS ±6 m`**: working; the number is the phone's own error estimate. Expect larger errors under dense canopy.
- **`GPS searching…`**: no position from the last 10 seconds. Taps still count. The last known position is saved, and replaced if a new one arrives within 30 seconds. If there has been none yet, the coordinates stay blank.
- **`GPS off`**: location is blocked or unavailable. Allow it in the phone or browser settings.
- GPS pauses when the phone is locked or another app is in front, and restarts when you return. Wait for `GPS ±…` before tapping.
- Continuous GPS and the always-on screen use battery. Lock the phone during long breaks.

### Voice notes (optional)
After each tap, a bar at the bottom shows that sighting. Nothing is recorded unless you press the microphone.
- **Record:** press the microphone, wait for the vibration, then speak. Press **■** to stop.
- Recording also stops and saves at the time limit, or when you do anything else: tap a species, switch tabs, search, press **End**, lock the phone. Scrolling does not stop it.
- **▶** plays the note. **✕** removes the note but keeps the sighting. To redo a note, press **✕** and record again.
- Each sighting can have one note. Removing a sighting that has a note (with **−** or a long press) asks before removing both.
- Set the maximum length (15, 30 or 60 seconds) on the start screen.
- The first note asks for microphone permission, so make a test note before you go. If you refuse, counting still works.

**Privacy:** the microphone is on only while the bar is red. Notes stay in this browser's storage on your device and are never uploaded; they leave the app only when you export them. They are not encrypted, and a recording may include other people's voices.

### Adding a species that isn't listed
Tap **+** next to the search box, or **+ Add species not in list** (**+ Add species to my list** in a My list session) at the bottom of the list. A name typed in the search box is filled in for you. The group of the current tab is preselected; you can choose any other group, and a new tab appears for it.
- Enter the **common name**, the **Latin name**, or both. Only one is needed.
- While you type a common name (two letters or more), up to five matching built-in species of that group are listed. Tap one to fill in both names.
- If the common name belongs to exactly one built-in species in that group, its Latin name is filled in for you, and you can change it. If several species share the name (for example "Stink bug"), nothing is filled in.
- Without a Latin name, the common name is used everywhere, also when you switch to Latin names. It is then upright instead of *italic*, so you can see what is missing.
- To add the Latin name later, use **Rename** (see below), import a list that has both names, or add the species again with both names (this also counts one more).
- In a My list session you can choose another group at the top of the form. The first species in a group creates its tab.
- In Quick and Full, a name that is already in the built-in lists counts that species instead of creating a duplicate.
- The species is counted once straight away. Tap it later for more.
- In Quick and Full, added species are kept for that region's future Quick and Full sessions. In My list, they are kept in your list.

### Importing and exporting My list
Select **My list** on the start screen, then tap **Import**. Choose a CSV/TXT file, or type or paste species into the box. **Download template** saves an example file on your device, with the header and one example for every allowed group. Replace the examples with your own species.
- One species per line: group, common name, latin name. One of the two names is enough; with only a Latin name, leave the middle empty, as in `Birds,,Ramphastos sulfuratus`.
- A file must start with the header `group,common name,latin name` (files with `taxon` in that place, as in older versions, also work); without it the file is refused. The header tells the app which column is which, so files exported by older versions (Latin name first) still work. In the box the header is optional. If you paste an older list there, include its header.
- Group must be one of the allowed group names: Bats, Birds, Mammals, Insects, Butterflies, Plants, Fish, Amphibians or Reptiles (any capitalisation, singular or plural; the header may say `taxon` as in older files; **Download template** lists them all). Commas, semicolons or tabs work as separators; use quotes around values containing the separator.
- A group tab appears in your My list as soon as it has a species, and goes away when you delete its last one. A new My list has no tabs at all: import a list, or tap **+ Add species to my list** and choose the group.
- If any line is invalid, nothing is imported and the message names the first bad line.
- Species already in your list are skipped, and a missing common name is filled in. If you have a species by its common name only, the Latin name from the file is added to it. A summary shows what happened.
- **Export** (with **My list** selected) downloads the same format to your device, to back up the list or share it with other devices. Update the app on all devices first: older versions ignore the header and would swap the names.

### Hide, Delete and Rename
These options are in the **Edit list** menu: the floating button at the bottom right of every list. **+ Add species** is there too. While you use one, a bar at the bottom of the screen says what to do; **Done** or **Cancel** returns to recording. The other group tabs are greyed out meanwhile.
- **Hide:** tap a species to hide it. Tap it again to show it. **Restore all** brings back every hidden species in the open group. Nothing is deleted. Hiding is remembered separately for Quick, Full and My list.
- **Delete:** tap one or more species, then **Delete 5** (the number you selected) and confirm once. This removes them permanently from your list. Past sessions keep their records. **Delete all** (shown while nothing is selected) removes every species you added in the open tab only, after one confirmation; species with records in the current session are kept. Built-in species are never removed.
- **Rename:** tap a species, correct its names and tap **Save**. The sightings of the current session get the new name too. Past sessions keep the old name.

Good to know:
- Delete and Rename work on every species in My list. In Quick and Full they work only on species you added yourself, and are greyed out in a group that has none. Built-in species can only be hidden.
- A species already observed in the current session cannot be hidden or deleted. Undo its records with **−** first.
- Adding a hidden species again makes it visible.

### Ending a session and exporting
- Tap **End** in the header and confirm. The session moves to **Finished sessions** on the start screen, which opens so that you can export straight away. At other times, tap it to open it; the number shows how many sessions it holds.
- Each finished session has an **Export** button. It opens a card with three choices, then **Export** (saves the file on your device, usually in Downloads), **Share** (your phone's share sheet) or **Cancel**:
  - **CSV:** the table of sightings.
  - **Map file:** a KML file with a pin for every tap that has a GPS position (named with the species and the time) and a line joining the taps. Open it in a map app such as Organic Maps (free, works offline), Google Earth, Google My Maps or QGIS. A pin whose GPS position was more than 10 seconds old is red. A session without any recorded position has no map file.
  - **All:** one ZIP with the CSV, the map file and, if there are voice notes, an `audio` folder.
- **Share** is grey where the browser cannot send that kind of file: on Android only the CSV can be shared, so save the map file or ZIP with **Export** and open it from Downloads.
- **Export all** (below the sessions) has the same three choices and always saves one ZIP, without **Share**: a CSV per session, a map file per session, or a folder per session with everything. It does not combine sessions into one table.
- One session's CSV, map file and ZIP (and the files inside it) share one name: `isawit_<observer>_<start date>T<start time>`.
- **Notes** appears if the session has voice notes. Play or delete them there.
- **✕** in the top right corner of a session deletes it and its voice notes from the app. Files you already exported stay on your device.
- **Delete all** deletes all finished sessions and their voice notes after one confirmation. Your My list, spots, hidden species and settings stay.

**Export after every session.** Data lives only in your browser. Clearing the browser's site data, uninstalling the app or switching device erases your sessions, voice notes, your My list, your downloaded regions, the species you added to them and your hidden species.

### CSV columns
| Column | Meaning |
|---|---|
| `session_id`, `observer`, `spot` | Which session, who, where |
| `list_type` | `quick`, `full` or `custom` |
| `lat`, `lng` | Your position at that tap (blank if there was none, and for sessions recorded before this feature) |
| `session_start`, `session_end` | Session times (UTC) |
| `taxon` | Group name, for example Bats, Birds, Mammals, Insects or Plants |
| `species` | Latin name. If none was given, the common name (then `species` and `common_name` are the same) |
| `common_name` | Common name, if known, as it was when the sighting was recorded (older sightings: as it is at export) |
| `name_mode` | Whether the observer viewed `common` or `latin` names when the sighting was recorded |
| `count` | Always 1: one row per individual |
| `species_source` | Where the species came from: `quick` or `full` (on the region's list), `custom` (My list) or `new` (added by hand). Saved at the tap; for sightings made with older versions it is worked out at export from the region chosen then |
| `timestamp_utc`, `timestamp_local` | When the tap happened |
| `accuracy_m` | The phone's estimated position error, in metres |
| `gps_age_s` | Seconds between the position and the tap. Large values mean an old position: filter them out if you need accuracy |
| `session_lat`, `session_lng` | Position at the start of the session (blank if none within the first minute) |
| `observation_id` | Unique ID of the sighting (blank for sightings recorded before this feature) |
| `audio_file` | Name of the voice note in the ZIP's `audio` folder (blank if none) |
| `schema_version` | Version of this column layout (now `1`), the same on every row. It goes up only when a column is added, removed or changes meaning. Files without this column have the same layout as version 1 |

Columns are only ever added at the end. A text value that starts with `=`, `+`, `-` or `@` gets a leading `'` so that spreadsheets do not run it as a formula (an apostrophe elsewhere in a name, as in Hume's Warbler, is left alone). Remove that `'` when reading the file by program.

Count individuals per species by summing rows, for example with a pivot table.

### Contact us
Tap **Contact us** on the start screen, tick what applies (using it, contributing data, beta testing) and tap **Send email**. Your mail app opens with a message ready, and nothing is sent until you press **Send** there. The message holds only your choices, not your observer name, sightings or position. If you email us, we receive your email address and what you write, and use them only to reply or to send what you asked for.

### Troubleshooting
- **Update not showing:** the app opens the saved copy first and updates in the background, so reload once or twice (or close and reopen the installed app). If it still looks old, clear the site's cached files, but export first, because clearing all site data also erases your sessions.
- **"Could not save" message:** storage is full or blocked. Export your data immediately.
- **Species missing:** tap **Hide** to see hidden species, or clear the search box.

---

## Data credits

The bird lists for India, the United Kingdom, Germany, Italy and Kaziranga National Park are built from species occurrence records from [GBIF.org](https://www.gbif.org) (human observations, 2016–2025; accessed December 2026), which include datasets licensed CC0, CC BY and CC BY-NC. English names are from [iNaturalist](https://www.inaturalist.org) and GBIF. They are not checked checklists: expect rare strays and some errors. Quick is the 50 most recorded birds. `fetch_birds.py` writes these CSVs.

## For maintainers

### Taxa and data sources
Bats, Birds, Mammals and Insects. The BCI lists come from the BCI checklists (the `*.csv` files in this repo). Extra common names are in `common_names_extra.csv`. Mammal subspecies are excluded. Bats listed in the mammal checklist are moved to the Bats group when the lists are built.

Known data issues (see `CLAUDE.md`): the Birds CSV contains a beetle and *Nasua nasua* (BCI has *N. narica*), and the Insects Quick list is just the first 50 species (all Achilidae).

### Spots
There are no default spots. Users add their own with **+ Add spot** in the app (they are remembered on the device). `build_config.py` has a `SPOTS` list (empty) if you want to ship a preset list.

### Updating the species lists
Edit `build_config.py` (groups in `FILES`, `EXTRA_GROUPS`, `QUICK_LIMIT`, optional preset spots) and run:

    python build_config.py

This regenerates `config.json` from the `*.csv` files. Do not edit `config.json` by hand. Bump `CACHE` in `sw.js` after changing data or code so installed copies refresh.

### Make your own version (another region)
The app is plain files with no server, so you can build your own copy for any region (Kenya, Costa Rica, your local park) without touching the code. You need Python 3 and somewhere to host static files.

1. **Get a copy.** Fork or download this repository.
2. **Replace the species files.** Delete the four BCI `*.csv` files and add your own, one per group (tab), for example `Birds of Kenya.csv`. Each file needs a header row with exactly these columns:

       ScientificName,CommonName
       Lophotis ruficrista,Red-crested Korhaan
       Bubo africanus,

   - `ScientificName` is what gets recorded in the CSV export. Use two words (genus species). Names with three or more words, such as subspecies, are skipped. Duplicates are skipped.
   - `CommonName` is optional. Leave it empty and the app shows the scientific name.
   - Save as UTF-8. Other columns are ignored, except `Quick` in region packs (see step 7).
   - Every group you list in step 4 needs a matching file.
3. **Optional files.** Replace `common_names_extra.csv` (same two columns) with your own fill-in common names, or empty it down to the header. The `TYPOS` line in `build_config.py` fixes one BCI spelling and is harmless to leave.
4. **Choose your groups.** Two settings in `build_config.py` decide which groups exist:
   - `FILES` maps each group to a CSV filename pattern. These are the groups with built-in data, and they become the tabs in Quick and Full. For example `{"Birds": "Birds*.csv", "Reptiles": "Reptiles*.csv"}` gives two tabs.
   - `EXTRA_GROUPS` lists more group names that the My list import accepts although you ship no data for them (default: Butterflies, Plants, Fish, Amphibians, Reptiles). A user's My list shows such a group only after they add species to it.
   Add, remove or rename groups freely in either place. No other code changes are needed. A name in both lists is just a normal group.
5. **Set the app name and spots (optional).** Change `"title"` in `build_config.py` and `name`/`short_name` in `manifest.json`. Put preset spots in `SPOTS` if you want them; otherwise users add their own.
6. **Build.** Run `python build_config.py`. It prints the number of species per group and writes `config.json`.
7. **Quick list.** By default *Quick* and *Full* are the same list. To give a group a shorter Quick list, set `QUICK_LIMIT` in `build_config.py`, for example `{"Insects": 50}` (the first 50 alphabetically; Full is all of them). Use `{}` for none. In a region pack (`PACKS`), you can instead choose the Quick species yourself: add a `Quick` column to the CSV and put `1` beside each.
8. **Test locally.** Run `python -m http.server` in the folder and open `http://localhost:8000`.
9. **Publish.** Upload the whole folder to any static host over `https` (GitHub Pages, Netlify and similar). Do not leave out any file listed in `SHELL` in `sw.js`. Each site keeps its own data, so your version does not share anything with other copies.
10. **After later changes**, rebuild and bump `CACHE` in `sw.js`, as above.

Want just a personal list without rebuilding? Use **My list** in the app and its **Import** instead.

### Local data model (browser localStorage, key `bm.v1`)
- `sessions`: recorded sessions, each with its events.
- `added`: species added by hand to each region (Quick and Full), kept per region.
- `packs`: the regions on this phone and the one in use (their lists are kept in IndexedDB `isawit-packs`).
- `myList`: My list, by group.
- `hidden`: hidden species, by list type and taxon.
- `spots`, `observer` and the last-used choices.

### Run locally
Serve the folder over HTTP (for example `python -m http.server`) and open it in a browser. Service workers need `https` or `localhost`.

### Licence
See `License.txt`. Free for noncommercial use, including research, education, conservation and personal use. Commercial use needs a licence. Contact: hello@isawit.app.
