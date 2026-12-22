# Habits

A personal habit tracker for [lordofblackwood](https://github.com/lordofblackwood). Check in daily, meet weekly targets, and climb the same divisions as the gym tracker.

Your habits, names, and check-in history stay in your browser. Optional reminders use a separate Web Push sender. Use Configure to export a backup or import one on another device. Browser data can be cleared, so export a backup periodically. Data is separate for each browser and device.

## Your starting routine

| Habit | Weekly target |
| --- | ---: |
| Gym | 4 |
| Bible reading | 7 |
| Agpeya | 7 |
| Daily walk | 7 |
| Running | 3 |
| Writing | 1 |
| Creative pursuit | 1 |

Open Configure to rename, reorder, add, archive, restore, or change a habit and its weekly target. Schedule changes preserve completed weeks, so your history keeps the target that applied at the time.

## Automatic Gym and Running check-ins

Open **Powerlevel → Sync** and copy the connection code used by your workout apps. In the installed Habits app, open **Configure → Powerlevel**, paste it and choose **Connect Powerlevel**. Pair Accessory Lift Tracker with that same code for treadmill runs. Each installed copy of Habits needs to be connected once.

Habits checks for synced history when it opens, returns to the foreground or reconnects. **Sync now** checks on demand. After logging offline, open the workout tracker online so it can upload its history, then return to Habits.

- Auto Bulgarian, Accessory Lift Tracker, Away Strength, Smolov SBD and Weekly AMRAP supply training dates. Logged strength attempts count for Gym. Skips and planned exercises earn no credit.
- A successful run with positive minutes in Accessory Lift Tracker counts for Running. A mixed session checks both habits. Each habit counts at most once per local activity date.
- Missing dates are filled from available history using the same rules as manual check-ins. Archived intervals stay empty. Imported dates update progress and division scores without teaching reminders the time of the sync.
- You can still check days manually. Undo keeps a date unchecked through future syncs until you check it again. A workout deletion or disconnection does not erase check-ins. Undo the day in Habits to remove it.

Habits reads encrypted Powerlevel history on the device and keeps only the habit check-ins. It never writes to the workout service. Keep your connection code private. It is stored separately in this browser, outside habit backups. **Disconnect** removes the code from Habits without changing other trackers.

## Divisions

Your division reflects consistency over the last **12 full weeks**, excluding the current week. Each habit contributes equally: its completed check-ins divided by its target, capped at 100%. Daily habits do not outweigh weekly habits. Start at **Unranked** until your first check-in.

| Division | Score from |
| --- | ---: |
| Iron | 0% |
| Bronze | 15% |
| Silver | 30% |
| Gold | 45% |
| Platinum | 60% |
| Emerald | 70% |
| Diamond | 85% |
| Master | 95% |
| Grandmaster | 98% |
| Challenger | 100% |

Iron through Diamond have four subdivisions, **IV → III → II → I**, with LP showing your progress within the subdivision. Master, Grandmaster, and Challenger stand on their own.

## Install and use offline

After opening the app once while connected, it can run offline. In Chrome or Edge, use the browser's install option. On iPhone or iPad, open it in Safari, choose Share, then Add to Home Screen. Updates are downloaded in the background and the app offers a reload when one is ready. Check-ins are saved before reloading.

## Run locally

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npm run preview
```

The production build generates an offline cache containing every built asset, including fonts. Use the production preview to test installation and offline behavior. The service worker is scoped to this app and only removes its own old caches.

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` tests, builds, and deploys `main` using the official GitHub Pages actions. In the repository's **Settings → Pages**, set the deployment source to **GitHub Actions**.

The intended address is [lordofblackwood.github.io/habit-divisions](https://lordofblackwood.github.io/habit-divisions/). All asset and manifest paths are relative, so the app also works under a different Pages subdirectory. No secrets are required.

Deployment setup follows the [Vite GitHub Pages guide](https://vite.dev/guide/static-deploy.html#github-pages). Offline installation and updates follow the [service worker lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers).

## Optional habit reminders

Enable reminders in Configure. On iPhone, install Habits on the Home Screen first and enable notifications from the installed app. New same-day check-ins record local clock minutes. Old backups still work. Backfilled dates and undone completions do not train reminders. With three observations and at least two within a 30-minute window, the app schedules a nudge 15 minutes before the most common window starts. It skips checked days, archived habits and weeks where the target is met.

Each device sends its push subscription, opaque habit identifiers, the local reminder schedule and timezone to the service. Names stay on the device. The app queues 28 days while online. The sender extends that schedule in the last synced timezone until the app supplies new timing or cancels a habit. Reopening online reconciles offline edits. Tied windows retain the established start time. Turn reminders off in Configure to delete the device schedule.

The default Pages build uses the [GitHub Actions sender](https://github.com/lordofblackwood/habits-push-sender). In Configure, create a fine-grained token limited to that sender repository with Secrets read/write permission, enter it on your device, then tap Enable reminders. Pair devices one at a time. The token stays in this browser profile, which shares its origin with other Pages apps under the same owner. Habit backups exclude it. Replace an expired token in Configure. GitHub checks roughly every five minutes and may run late. Reminders expire when their habit window begins.

An optional alternative sender is a separate Node 24 service in `push/`. Use its Dockerfile with a private persistent volume at `/data` for subscriptions, jobs and the VAPID key. It defaults to the GitHub Pages app origin. For local tests, set `DATA_DIR` to a temporary directory and `APP_ORIGIN` to the preview origin. Run `npm ci && node --test server.test.js` inside `push/`. Set the Pages build variable `HABITS_PUSH_URL` to the sender's HTTPS origin and run the normal Pages build.
