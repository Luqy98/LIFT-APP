# Gym Log

A private workout planner and logbook for your phone. It is an installable web app (PWA): it runs full-screen on Android, works offline, and keeps everything encrypted on the phone. It makes **no network requests** and contains **no third-party code**.

## What it does

- **Plan:** Programme → Weeks → Workouts → Exercises → Sets. Rename, reorder, duplicate or delete at every level. Copy a week to start the next one. Each set has a type (Normal, Warm-up, 1RM, AMRAP, Drop, Failure, Back-off), target reps and optional target kg.
- **Log:** start a workout, tick sets off (empty boxes fill from your target or last time), rest timer, finish. Finished workouts are saved to history and can be amended any time.
- **Previous values:** the same workout in the next week shows last time's weights and reps beside each set.
- **History locked to the workout:** tap *History* on an exercise to see only that workout's sessions (history from your other workouts is never mixed in). A toggle widens it to all workouts.
- **Dashboard:** workouts per week (weeks start Monday), then per exercise: estimated 1RM trend, heaviest set, rep records, optionally filtered to one workout.
- **Colours:** every workout has its own colour (change it from the workout's ⋮ menu); it follows the workout through every week, history and the dashboard.
- **Notes (optional, per exercise):** from an exercise's ⋮ menu choose *Add note*, then *Lifting cues* and/or *General note*, in the plan or while logging. Nothing shows until you add one. Plan notes carry into each log and into copied weeks; notes you add while logging stay with that log.
- **Exercise library**, dark/light theme, encrypted backup and restore.

## Security model

- Your PIN/passcode runs through PBKDF2-SHA256 (600,000 iterations) to unwrap a random 256-bit key. Every record is encrypted with AES-256-GCM. A wrong code simply fails to decrypt; no PIN hash is stored.
- The key exists only in memory and is dropped when the app locks. The screen is covered in the app switcher, and the app locks when you leave it for the time you choose (Settings → Security).
- 5 wrong attempts triggers escalating lockouts (30 s up to 1 h).
- A strict Content-Security-Policy blocks all outside connections, so even a bug couldn't send data anywhere.
- **PIN length is your choice (4+ digits, or a passcode of 8+ characters).** A 4-digit PIN stops anyone using your phone, but it has only 10,000 combinations, so someone who could copy the phone's raw app storage could try them all offline. A longer PIN or passcode is much stronger.
- **Fingerprint (optional, Settings → Security).** Uses the phone's secure hardware (WebAuthn with the PRF extension) to release a second key that opens the same data. It needs Android Chrome and your phone's provider to support that feature; support varies and can only be confirmed on your phone. If it isn't supported, turning it on shows a message and nothing changes. There is no weaker fallback, and your PIN always keeps working.
- **There is no reset.** Forget the PIN and the data is unrecoverable. Use *Settings → Export encrypted backup* regularly and keep the file somewhere safe (it has its own passphrase).
- Data lives in this browser's storage for this web address. **Clearing Chrome's "Cookies and site data" deletes it** (Google's help page lists indexed databases among what that option removes; clearing only browsing history or cached files does not). Hosting the app at a different address later also starts you empty.
- **Backups are the safety net.** Settings → *Back up now* makes an encrypted file and opens the phone's share sheet (Google Drive, email…), or downloads it. The Dashboard reminds you when workouts aren't backed up. On a fresh or wiped install, the first screen has *Restore from a backup*. Back up before you clear Chrome's data.

## Put it on your phone (about 5 minutes)

Chrome only installs web apps over HTTPS, so the app files need a web address. They contain no personal data (your data never leaves the phone), so ordinary free hosting is fine. Pick one:

**Netlify Drop (easiest):** go to app.netlify.com/drop, drag the `gym-app` folder onto the page, and note the address it gives you. The included `_headers` file switches on the extra security headers. Optionally rename the site to something unguessable.

**Cloudflare Pages:** create a project → "Direct upload" → upload the folder. `_headers` is honoured too.

**GitHub Pages:** push the folder to a repo and enable Pages. (GitHub Pages ignores `_headers`, but the page's own CSP still applies.)

Then, on your Android phone:

1. Open the address in Chrome.
2. Choose a PIN and create your vault.
3. Chrome menu (⋮) → **Install app**. Open it from your home screen.

Pick your address once and keep it. Updating later just means uploading the changed files to the same site.

## Estimated 1RM

Default is a blend of Epley, Brzycki and Lombardi, using the best eligible set of each session. Sets up to 10 reps count (changeable); warm-ups and drop sets never do; a single counts as itself. No formula is best for everyone, and all lose accuracy as reps climb and when a set stops short of failure, so treat the line as a *trend*. You can switch formula and rep limit in Settings → Training.

## Tests

```
node tests/logic.test.mjs   # crypto, fingerprint key slot, e1RM maths, data model, history locking, backup/restore (Node 20+)
node tests/e2e.mjs          # drives the real app in headless Chrome at phone size (needs Google Chrome)
```

## Files

`index.html`, `styles.css`, `manifest.webmanifest`, `sw.js` (offline cache), `_headers` (security headers), `icons/`, `js/` (app code, no dependencies).

## 1.3.0
- Finishing a workout shows a "Workout logged" popup with an optional workout note, then "Back to Workouts" or "View summary".
- Home button in the header (on any inner screen) jumps straight back to the start of the current tab.
- Planning a workout (dashed, "Planning" banner) now looks different from logging (green "Logging" banner) and a logged workout.
- Exercise cards have a coloured edge in the workout's colour; header bar is shaded with a bolder title.
- Dashboard exercise/workout selectors are smaller. Fixed a stray "null" on finished logs.

## 1.4.0
- Visual overhaul: bundled Inter / Inter Display typeface (served from the app itself, still fully offline), graphite palette, fine grain texture, gradient surfaces with hairline borders, refined buttons/inputs/tabs/sheets, light and dark themes.

## 1.5.0
- Concept look: purple palette (dark and light), LIFT wordmark, greeting with weight plate and week streak, weekly-goal progress bar.
- Dashboard shows volume change vs last week, top estimated 1RM and a Lift progress list (how much each lift rose when its latest best was set).
- Exercise pictograms (white in dark mode, black in light) in the library, picker and workouts; Push / Pull / Legs / Core filter.
- New light app icon. Settings: your name and weekly workout goal. Fixed a rare double data load when PIN and fingerprint unlocked together.

## 1.6.0
- Workout-in-progress bar above the tabs on every screen while a workout is running (shows the rest countdown too); tap to jump back.
- Round-start boxing bell when the rest timer ends (Settings → Rest timer: on/off and a Test button). Keep the screen on to hear it.
- New set type: Static hold (reps = seconds). Counts as a set but is left out of 1RM, volume, heaviest set and rep records.
- Dashboard: choose which routine your lifts come from.
- Stat tiles resize so numbers always fit ("Best 1RM" shows which set it came from). 1RM for a workout is the single best set.

## 1.6.1
- Dashboard exercise charts are now chosen by routine (instead of by workout). The routine picker also filters Lift progress and Top 1RM.

## 1.7.0
- Deload workouts: mark a workout as a deload in its options, or switch a session to a deload mid-workout (Workout options → Make this a deload workout, and back again).
- Deload weights are suggested at 60% of your best estimated 1RM (nearest 2.5 kg) and prefilled on empty sets; each exercise shows the target.
- Deload sessions never count towards 1RM, records, previous values or the exercise charts. They are tagged "Deload" in history and exercise history.
- Workouts-per-week chart: weeks containing a deload workout are drawn in amber.

## 1.7.1
- Deload is shown as just its own slice: an amber segment stacked on the week's bar in Workouts per week, and an amber section of the This week progress bar (with a small key).

## 1.7.2
- This week bar shows the deload slice even when you're past your weekly goal (the full bar is split in proportion).
- Settings: smaller, consistent text; removed the helper text under Version and the bell, and the bell Test button.

## 1.7.3
- Slimmer set inputs, set-type and tick buttons, and large buttons (Start workout, Last log, Finish). Target kg placeholder shortened to "kg".
- "Lifting Cues", "General Note" and "Workout Note" are capitalised.

## 1.8.0
- This week card has a Calendar button: a month view where each day you trained is shaded (purple for normal, amber for deload, split when you did both) with the time spent. Tap a day to see its workouts, with duration and start time; step between months; month totals for workouts, time and average length.

## 1.8.1
- Deadlift now uses the mascot illustration (img/ex-deadlift.png), drawn as a one-colour mask so it is white in dark mode and black in light mode. Other movements keep their pictograms until their mascot images are added (art.js `IMAGES` + one css line each).

## 1.9.0
- Mascot illustrations for 32 exercises (white in dark mode, black in light mode, red eyes). Frames and stray text from the supplied sheet are removed; the body is a one-colour mask so it follows the theme. Matching is by exercise name (art.js `IMAGE_RULES`); anything else keeps its pictogram.
- Seven exercises added once to every library: Dumbbell Press, Chest Press Machine, Pec Deck, Chest Fly High to Low, Chest Fly Low to High, JM Press, JM Press Machine (a deleted one is not re-added).

## 1.9.1
- Exercise illustrations have black eyes in dark mode (red in light mode).

## 2.0.0
- Routine is now called Programme everywhere.
- Targets tab: set a 1RM target for any exercise; each shows a percentage and progress bar towards your best estimated 1RM, and a dotted target line appears on that exercise's Estimated 1RM chart. Change or remove from the card.
- Bulletin tab: add notes, pin them to keep them at the top, edit or remove them.
- Workout stopwatch: a Start / Pause / Reset timer on the workout screen, independent of the rest timer that starts when you complete a set. It also shows in the Workout in progress bar while running.

## 2.1.0
- The workout stopwatch now stays pinned to the top of the screen while you scroll the workout.
- Targets can have an optional date. The card shows days left (or days overdue) and the Estimated 1RM chart's dotted target line shows "· 23d left". Without a date nothing extra is shown.

## 2.2.0
- A small gap between the pinned stopwatch and the header line. The finish pop-up title is "Workout Logged", and choosing View summary or Back to Workouts shows a "Workout Logged Successfully" toast.
- Targets appear on the Dashboard calendar: a target icon on each target date, a trophy on the day a target was reached, with details when you tap the day.
- Celebration when a workout takes an exercise's estimated 1RM to its target: a confetti pop-up, then a green trophy and "Target reached · date" on its Targets card. Deload sessions never count. Raise the target and it becomes an active goal again.

## 2.3.0
- Once a target is reached its dotted line on the Estimated 1RM chart turns green and says "reached".
- Reached targets are saved permanently as achievements. Editing or removing the target no longer removes the trophy from the calendar, so you can always find it. Existing reached targets were carried over.
- Bottom tab bar has equal margins on the left and right.

## 2.3.1
- Groundwork for the Android app: inside it the Settings page hides the browser-only items (update check, install, storage protection, fingerprint for now), and backups open Android's share sheet.

## 2.4.0
- Dashboard backup reminder removed (data now lives in the Android app's own storage). Backup and Restore buttons sit side by side.
- Headings use Title Case (sentences and questions are left as written).
- Typing: while a text box is focused, pop-ups move to the top of the screen and the page scrolls the field into view, so the keyboard never hides what you type.
- Android app: native fingerprint unlock (secret held in the Android Keystore behind the fingerprint, PIN always works), see-through status and navigation bars (edge-to-edge, bar icons follow the theme), bell is paired with vibration, new logo.
- Android shell moved to Capacitor 8.

## 2.11.2
- Red eyes found on far more mascots in light mode.
- Behind the scenes: every exercise now has its primary and secondary muscles recorded, ready for the body map.


## 2.12.0
- 20 new mascot drawings in (pull-ups, rows, calf raises and more), including a separate underhand pull-up.
- The Exercises filter now uses muscle groups: All, Chest, Back, Shoulders, Arms, Legs, Core.
- Deadlifts (all variants) now count the whole back (lower back, mid back, traps, lats) plus glutes and hamstrings.

## 2.11.1
- Cleaner mascot illustrations: leftover frames, captions and edge fragments removed from most exercises that still had them.

## 2.11.0
- New mascot illustrations: about 450 exercises, cleaned up (frames and backgrounds removed, sharpened and upscaled), each with a white body and dark eyes on the dark theme and a black body with red eyes on the light theme.
- The exercise art is chosen by name (loose matching, so "Bench Press" and "Incline DB Press" find their picture). Anything without a picture keeps its simple drawing.
- Pictures are loaded as they are shown and then kept for offline use, so the app itself stays small.

## 2.10.0
- Workout colours: 12 to choose from (added Red, Yellow, Teal, Lime, Fuchsia, Slate), more space above Cancel, and the first two names are the right way round (Violet is violet, Blue is blue). Existing workouts keep the same colour.

## 2.9.2
- Pull-down area of sheets is a little larger (top half, at least 200px).

## 2.9.1
- Confirm dialogs: more space between the message and the buttons; the confirm button is a little wider so labels like "Delete programme" stay on one line.

## 2.9.0
- Calendar: you can now browse future months (to see target dates ahead of time), with a "Back to Today" button when you are away from the current month.

## 2.8.1
- Android: the phone's Back button is handled by the app itself (sheet, then previous screen, then Dashboard, then exit), so it keeps stepping back on every screen instead of closing the app.

## 2.8.0
- "Reorder weeks" and "Reorder exercises" (in a programme's workout plan and in a workout being logged) use the same drag screen as workouts. Move up / Move down are gone.

## 2.7.0
- Pop-up sheets can be pulled down from anywhere in their top part (not only the grey bar).
- Workout menu: "Reorder workouts" opens a screen with just the workout names; drag the handle to reorder. Replaces Move up / Move down for workouts.

## 2.6.0
- Pull a pop-up sheet down by its grey bar or title to close it: it follows your finger, a quick flick or a long pull closes it, a short slow pull springs back.

## 2.5.4
- The phone's Back button now steps back through screens and sheets, then to the Dashboard, and only leaves the app from the Dashboard.

## 2.5.3
- Pressing the phone's Back button while the keyboard is open now brings the tab bar and Start workout button back.
- Pop-up sheets (such as targets) stay at the bottom with the blurred background while typing, as before.

## 2.5.2
- Android: own theme file so no native title bar can appear; the page itself no longer scrolls when the keyboard opens (only the page body or sheet scrolls to the field); icon matches the black-on-lavender design.

## 2.5.1
- Android: removes the native "LIFT" title bar that covered the app's own header (workout names, subtitles, light/dark style) and cut into the welcome box.
- Typing: the tab bar and bottom action bar step aside while the keyboard is open, so only the page scrolls to the field you are filling in.
- Sharper, bolder app icon.

## 2.5.0
- App lock is optional. First launch offers "Skip, no lock"; Settings → Security has App lock Turn on / Turn off. With the lock off the app opens straight away (the data key is wrapped with a built-in secret, so this is convenience rather than protection).
- Backups are always named LIFT-backup.json so the newest copy is easy to spot and old ones are easy to replace.
- New logo with no background: just the white tile, dumbbell and LIFT. Splash image removed (it was being stretched behind the status bar).

## 2.13.0
- Muscles: tap an exercise's ⋮ menu → Muscles to choose which muscles it trains as Primary or Secondary. Your choice is kept and used for the body map; Reset goes back to the built-in guess.
- Every exercise's built-in muscles were reviewed one by one (for example: pull-ups and chin-ups, handstand push-ups, rows, carries, wrist curls, calf raises, leg press and hack squat, core moves).

## 2.14.0
- Muscles are now split into parts: chest (upper, mid, lower), biceps (long head, short head, brachialis), triceps (long, lateral, medial head), forearms (wrist flexors, wrist extensors, brachioradialis), quads (rectus femoris, vastus lateralis, vastus medialis), hamstrings (outer, inner), calves (gastrocnemius, soleus), upper and lower abs, glute medius.
- Every exercise was re-mapped to the parts (incline and drag curls lean on the long head, preacher and spider on the short head, hammer curls on the brachialis, overhead and skull-crusher work on the long head of the triceps, and so on).
- The Muscles editor lists the parts, and anything you set before is carried over.

## 2.15.0
- The Exercises library now comes with every exercise that has a mascot drawing (about 435 in total), each with its image and muscles. It is added once on first open, so anything you delete stays deleted, and you can still add your own with the + button.

## 2.15.1
- Exercises tab: a "Removed Exercises" button lists every catalog exercise you have deleted, with a Copy List button.

## 2.22.2
- Lock screen: the lock icon is replaced by the LIFT dumbbell.

## 2.23.0
- Body Map (Dashboard → Open Body Map): a front and back model that colours the muscles your programme trains. Pick a programme and week, or all of them. Primary muscles show in purple and secondary in teal, stronger colour for more sets.
- Tap a muscle for its sets, reps and workouts as primary and as secondary, and which exercises they come from. A Table view lists every muscle with the same numbers.
- Swipe, or tap Front/Back, to turn the model. White model in dark mode, black model with red eyes in light mode.

## 2.23.1
- Body Map: new model artwork with no shorts, so the hips and the backs of the legs are visible. Hip Flexors now have their own area at the top of each thigh on the front view.

## 2.24.0
- Body Map: tap areas now follow the real muscle borders on the artwork (upper/mid/lower chest, delt heads, bicep and tricep heads, the four forearm flexors, quad heads, hamstrings, calf heads) instead of a hand trace.

## 2.24.1
- Lock screen: the dumbbell now matches the app logo exactly and sits on its own, no purple box. Dark in light mode, white in dark mode.

## 2.25.0
- Body Map: new anatomical models (front and back, black for light mode, white for dark mode) with muscle areas stretched to fit each model exactly, so the colour sits on the muscles with a clean edge and no grainy outline.

## 2.25.1
- Body Map: new muscle map built from the Gray's Anatomy layout. Calf, elbow and thigh areas no longer get mixed up, and muscles on the back now reach the edge of the arms and legs.

## 2.26.0
- Body Map: every muscle now has its own colour, and the colour gets stronger the more work the muscle gets (primary sets count in full, secondary sets count half). Tap a muscle for the primary and secondary split.
- Rotator Cuff is no longer on the map, that area now belongs to Mid Back. It stays in the table.
- The gaps at the back of the knees and on the outer thighs are now coloured in.

## 2.27.0
- Adding an exercise to a workout no longer lets you create one. New exercises are made and edited in the Exercises tab only.
- The exercise picker now has body-part chips like the library, so you can find exercises by Chest, Back, Quads and so on.
- Body Map: a smoother turn between front and back. The model swings round in soft focus like a turntable.
- Dashboard: the Body Map card now sits right under the greeting.

## 2.27.1
- Body Map: removed the extra note under the legend and the "about x sets per week" line in the muscle detail.

## 2.27.2
- Exercise picker: the body-part chips are no longer cut off.
- Reorder screen: the exercise pictures have space around them and no longer touch the edge of the card.
- Body Map: Front/Back is now an underlined tab pair, so it looks different from the Map/Table switch above it.

## 2.27.3
- Exercises without an illustration (such as ones you add yourself) now show just the dumbbell from the app logo, black in light mode and white in dark mode, instead of a stick figure.

## 2.28.0
- Pictures now only show when an exercise is named exactly like one in the default library. Anything else, including exercises you add yourself or rename, shows the plain dumbbell.
- You can no longer press and hold to highlight or copy text anywhere in the app. Text can only be selected inside the boxes you type in. This also stops the highlighting when you drag to reorder.
- Added Overhead Press (Smith Machine) to the library, with its pictures, for new and existing libraries.
- Removed the Library Changes button. The default list is final.

## 2.28.1
- Pictures are back the way they were, so no existing exercise loses its picture. Exercises you create yourself from now on always get the plain dumbbell.

## 2.29.0
- The search and body-part tabs now stay fixed at the top of the Exercises list and the Add Exercise sheet while the list scrolls underneath.
- The Body Map table keeps its Muscle / Primary / Secondary / Sets / Reps header fixed while you scroll.
- Muscle groups are now Chest, Back, Shoulders, Arms, Forearms, Legs and Core.

## 2.30.0
- Fixed the Add Exercise sheet glitching when it opens. The search box no longer pops the keyboard up on open, so the sheet stays still. Tap the search box when you want to type.
- Added a Full screen button on the dashboard charts (Workouts per week, Estimated 1RM, Heaviest set). It opens the chart wide with your whole history, ignoring the time range, and you swipe sideways to scroll through it. The scale stays fixed on the left and touching the chart reads a point.

## 2.30.1
- Removed the "Worked but not drawn on the model" note under the body map.
- The Body Map table header is now fully solid, including the line under Primary and Secondary, so rows no longer show through it when you scroll.

## 2.31.0
- Added a download page at luqy98.github.io/LIFT-APP/download.html. Its Android button always gets the newest APK: each build now also publishes a fixed-name LIFT.apk as the latest release.

## 2.32.0
- New installs no longer start with a preset name. The first-run setup asks for your name for the dashboard greeting (optional; it shows "Lifter" if left blank). It can be changed later in Settings. Existing installs keep their name.

## 2.33.0
- Added a Programme Goals box at the top of each programme. Tap it to write a sentence about what the programme is for. Duplicating a programme copies it.
- Added an RIR (reps in reserve) box to each planned set, next to Reps and Kg, which are now a little narrower to fit it. During a workout, the target RIRs show above the sets.

## 2.34.0
- Added Import Programme on the Programmes screen. Pick a programme file (.json) and it's added as a new programme. Your other programmes, logs and settings aren't touched. Exercises are matched to your library by name; any it doesn't find are added.
- Weeks and workouts can now have their own notes. Use Add Week Notes or Add Workout Notes from the ⋮ menu. They show at the top as a General Note, and a workout's notes also show while you log it. Copying a week or programme copies its notes.

## 2.34.1
- Paused Deadlift now uses the deadlift picture instead of the plain dumbbell. This includes one that's already been imported.

## 2.34.2
- Pause Squat now uses the same picture as the regular squat.

## 2.34.3
- The App Lock line in Settings now just says On or Off.

## 2.34.4
- The empty Programmes screen now has two compact rounded buttons, Create (filled, with a +) and Import (purple outline, with a download arrow). They no longer look like the Programmes/History tabs above them.

## 2.34.5
- Fixed glutes missing from the body map. Squats, split squats, leg press, deadlifts, RDLs, hip thrusts, sled pushes and every other glute exercise now count them.
- Deadlifts: glutes, hamstrings and lower back are now primary, and the upper back (traps, lats, mid back) secondary. RDLs: hamstrings and glutes primary, lower back secondary.
- Leg curls no longer list glutes. Split squats and lunges add glute medius as secondary. Seated calf raises now count the soleus as primary.

## 2.35.0
- Added a search box to the Targets exercise picker, so you can find an exercise by typing instead of scrolling.
- Fixed the body map back view: the Adductors area no longer includes a strip at the top of the neck or small slivers at the outer hips. It now covers only the inner thighs.

## 2.36.0
- Removed Incline Bench Press (Dumbbell) from the default library (Incline DB Press covers it). It disappears from existing libraries unless it is used in a programme, a log or a target.
- Added three exercises with their pictures: Tricep Extension (Underhand), Reverse Fly (Cable) and Crunch (Machine). Existing libraries get them once.
- Calendar: the target and trophy icons in the day callouts now have space around them instead of touching the box edge.
- Logged workouts (the summary after finishing, and history) now have a blue-slate background so they don't look like a live session.
- During a workout, the Logging banner now stays pinned together with the stopwatch.

## 2.37.1
- Added Pallof Press to the default library with its picture (works the obliques, abs secondary). Existing libraries get it once.

## 2.41.0
- Added an optional Equipment note to each workout, for things to bring such as a weight belt, dip belt or wrist wraps. Open the workout's options menu and choose Add equipment. It shows in its own blue box on the workout and again at the top of the live workout. Duplicated workouts and weeks copy it.

## 2.41.1
- Fixed Pallof Press showing the plain dumbbell. You had already made an exercise with that name, so it stayed plain. Any of your own exercises that share a name with a newer default exercise now get the default picture, once.

## 2.42.0
- **Share with Claude** (Settings → Claude). Makes one file with instructions for Claude, the programme format, your exercise library with muscles, your current programme, every set from the last 12 weeks (or 6 months, or all history), weekly sets per muscle, monthly summaries of older workouts and all-time records. Send it to Claude, or any AI assistant, to analyse your progress or build a new programme you can import. Nothing leaves the phone until you choose where to send it.
- **Export programme** on each programme's ⋮ menu saves the plan (no logs) as a .lift.json file you can send to a mate, keep, or give to Claude to edit. Importing it again keeps workouts linked across weeks.
- **Import preview.** Import programme now shows what's in the file before anything is added: weeks and workouts, new exercises it will add to your library (to spot typos), and anything it had to fix.

## 2.42.1
- Renamed Rear Delt Row (Cable) to Seated Cable Row (Wide-grip), with a new picture. Your history, targets and programmes stay attached. New libraries get it under the new name.
- Its target muscles are now Mid Back and Lats, with Rear Delts, Upper Traps, Biceps and Forearms as secondary. If you had set your own muscles on this exercise, those are kept.

## 2.43.0
- **New exercises:** Wrist Flexion - Cable (Straight Bar) and Wrist Extension - Cable (Handle), with pictures. Both train the forearms.
- **Optional rest timers.** Nothing new shows until you use it. On an exercise's ⋮ menu choose Rest timer (30 s to 5 min, or No timer) and ticking any of its sets starts that countdown instead of the default. A set's type sheet has "Rest timer after this set" for one-off overrides. A small chip appears on the exercise only once a timer is set. Works in plans and while logging, and is included in exported programmes.
- **Programme folders.** New folder on the Programmes page; move a programme with ⋮ → Move to folder. Folders collapse and can be renamed. Deleting a folder keeps its programmes.
- **Hide programmes and folders.** ⋮ → Hide. Hidden items leave the list; a Show hidden button at the bottom brings them back to unhide. Nothing is deleted.

## 2.44.0
- **Type your own rest time.** Rest timers now take any time you type (1:30, 90, 2m) instead of a fixed list. Blank uses the default, 0 means no timer.
- **Rest shown under the set.** A set with its own rest time gets a small line under it ("Rest 1:15 after this set"). Tap it to change it. No countdown, it's just a reminder.
- "Rest timer after this set" is now highlighted in the set-type sheet so it reads as a separate option from the set types.
- **Cleaner Programmes page.** Folders are now clearly folders (folder icon, tinted box with a count, programmes inside). The extra buttons are gone: the + at the top has New programme, New folder, Import, and Reorder programmes / folders. A folder's ⋮ menu can reorder just its programmes. "Show hidden" is a quiet link at the bottom that only appears when something is hidden.

## 2.44.1
- **Pop-up menus keep their header in place.** The title (and grab bar) now stay locked at the top of every pop-up while the options scroll underneath, instead of scrolling off. Cancel stays locked at the bottom too, and in the Set Type menu "Rest timer after this set" is locked beside it so it's always reachable.

## 2.44.2
- Tidied the wording under "Rest timer after this set": it now just says "Rest time for this set only".

## 2.45.0
- **New exercises for the neck and isometric day:** Neck Extension (Harness), Neck Flexion, Lateral Flexion and Bottom Push-up Hold, each with its own picture. (Wall Sit and Side Plank Left/Right were already in.) The neck exercises count towards Upper Traps, the closest area on the body map. Bottom Push-up Hold trains Mid Chest with Front Delts, Triceps and Abs helping.

## 2.46.0
- **Neck is now its own muscle on the body map.** The whole neck lights up as one area, front and back, separate from Upper Traps. Neck Extension (Harness), Neck Flexion and Lateral Flexion train it, and there's a new Neck group in the library and the muscle picker.
- **Isometric holds no longer count on the body map:** Wall Sit and Bottom Push-up Hold are left out of the map and table. Side planks still count.

## 2.46.1
- Lateral Flexion is now called **Neck Lateral Flexion** in the default library, including in libraries that already have it. Logged history and programmes keep working.

## 2.46.2
- Scrolling inside a text box no longer drags or scrolls the pop-up behind it.

## 2.47.0
- Bulletin has a new Logged view (Notes | Logged switch at the top) with three tabs: Weight, Waist and Body.
- Weight: one weigh-in a day, automatic weekly average (Monday to Sunday) with the change from last week, a chart with the 70 kg line, and a Set baseline button that locks after a confirmation.
- Waist: weekly entry with 3 readings at each site (navel and 5 cm below), averaged. Baseline is locked. Allowance is 1 cm per 2 kg gained. Each site gets a badge: Within allowance, Mini cut (more than 1 cm over) or End the bulk (+4 cm above baseline or 70 kg). Chart shows the waist against the allowance limit.
- Body: neck, shoulders, chest, upper arm (flexed), forearm, thigh and calf (left and right for the limbs), 3 readings averaged, a How to measure guide for each, and Hide/Show for parts you don't track.
- Every tab has a pinned, editable note; every entry has a date you can change.
- Included in backups and in the Share with Claude export.

## 2.47.1
- Target weight is now editable (Weight tab, Target button). It drives the chart line and the red "end the bulk" badge.
- Baselines stay locked, but a Change baseline button asks "Are you sure?" first, then lets you enter the new value.

## 2.47.2
- Calmer Logged screens: a soft "+ Add" pill instead of big buttons, plain text links (Hide, Set baseline, Target), a small pencil for editing notes, and thin-line lists instead of boxed history rows.
- Arms, forearms, thighs and calves show left and right on one line, with the change since last time underneath.

## 2.47.3
- Body tab: each part starts collapsed, showing just its latest value, when it was last measured and the change. Tap it to open How to measure, the chart and the history; tap again to close.
- Smaller text in the history lists.

## 2.47.4
- Body parts: How to measure and History are drop-downs again (accent colour) inside the opened part; the chart stays visible.
- Set baseline / Change baseline and Target are accent coloured with a small pencil, so they read as tappable options.
- Default notes say "target weight" instead of 70 kg.

## 2.47.5
- Body tab: the "Last measured" line sits under the title row at full width, so the left and right changes fit on one line.

## 2.47.6
- Log charts show your baseline as a grey dashed line (weight chart and both waist charts) once it is set, with a legend under each chart.

## 2.48.0
- Centimetres or inches, per measurement: the waist and every body part can each be switched on its own (Units link), and the Body tab has an "All units" link to set everything at once.
- Readings are always stored in cm, so switching never loses or changes anything; entries, charts, baselines and allowances all show in the chosen unit.

## 2.48.1
- Measurement entry pop-ups keep the title, note and date locked at the top, only the readings scroll, and Cancel/Save stay on screen.
- "How to measure" and "History" drop-downs are now grey so they stand apart from the purple option links.

## 2.49.0
- Body parts can be reordered: a Reorder link on the Body tab opens a drag-to-reorder list. The order also applies to the Share-with-Claude export and is kept in backups.

## 2.49.1
- Single-site body parts (neck, shoulders, chest) now match the L/R ones: small value line, and the change sits next to "Last measured".
- Waist badge text says when a site is over its allowance but still inside the 1 cm margin (which is why the badge stays green).

## 2.50.0
- Strict waist rule: a site is now orange (mini cut) as soon as it is over its allowance by any amount. The 1 cm margin is gone, so the rule is exactly 1 cm per 2 kg. The default waist note and the Share-with-Claude text say the same.

## 2.50.1
- Waist tab: a summary card above the site cards shows the weekly average weight, how far it has moved from the baseline weight, and the waist allowance that gives (the same weight the badges use).

## 2.51.0
- Settings has a new Waist Rules card: change the waist allowance (kg gained per 1 cm, default 2) and the maximum waist gain (default +4 cm). Each change asks "Are you sure?" first, then for the new number. The badges, allowance lines, summary card and Share-with-Claude text all use your values, and they are kept in backups.

## 2.52.0
- Body parts: the per-part "Units" link is replaced by a per-part target ("Set target" / "Target 40 cm"). The target is drawn as a dashed line on that part's chart and shows in the legend; leave it empty to remove it. For arms, forearms, thighs and calves it applies to both sides. The "All units" switch is unchanged. Targets are kept in backups and appear in the Share-with-Claude export.

## 2.53.0
- Two new default exercises, each with its own mascot drawing in dark and light mode: Push-Up (Plus) (primary Mid Chest; secondary Front Delts, Triceps, Rotator Cuff, Abs) and Hanging Leg Raise (Obliques) (primary Obliques and Lower Abs; secondary Upper Abs, Hip Flexors, grip). Existing libraries get both once; coaching cues and notes are left for you to add.

## 2.53.1
- Rest bell stays in step with the timer: it is placed on the audio clock only once the audio is really running, is re-pinned if the audio clock drifts from the real clock or when you come back to the app, and rings straight away if it has fallen behind. Adding or removing time and starting a new timer all re-pin it.
- Bell sound: the same bell, now three clearly separate hits (0.45 s apart) with a faint keep-awake tone beforehand so the phone speaker does not swallow the first one. Vibration follows the same three-hit rhythm.

## 2.54.0
- Android app: the rest bell is now rung by the phone itself at the exact end of the timer (an exact alarm), so it works with the screen locked, another app in front, or Spotify playing (the music ducks while the bell rings, then returns). It vibrates in the same three-hit rhythm. Adding or removing time and starting a new timer re-schedule it. If the phone refuses, the app falls back to the in-app bell. The iPhone/web version is unchanged.
