# Bet Tracker (iPhone)

A home-screen web app for tracking bets. Scan a ticket, mark each leg won,
lost or void, and watch your bank, safe harbour, units and weekly bank growth.
Everything is stored on your phone. Nothing is sent anywhere.

## 1. Put it online (one time, free)

An iPhone can only install a web app from a secure (https) web address. The
simplest free host is GitHub Pages:

1. Make a free account at github.com.
2. Click **+** → **New repository**. Name it `bet-tracker`, set it to
   **Public** and click **Create repository**.
3. Click **uploading an existing file**. Drag in everything **inside** this
   `iphone-app` folder (`index.html`, `app.js`, `calc.js`, `parser.js`,
   `styles.css`, `sw.js`, `manifest.webmanifest`, `README.md` and the `icons`
   folder), then click **Commit changes**.
4. Go to **Settings** → **Pages**. Under *Branch*, choose `main` and `/ (root)`,
   then **Save**. After a minute the page shows your address, something like
   `https://yourname.github.io/bet-tracker/`.

The app's code is public this way, but your bets aren't: they're stored only
on your phone. Don't upload your backup files or
`bet-tracker-import-from-mac.json` to GitHub.

## 2. Install it on your iPhone

1. Open your address in **Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open **Bet Tracker** from the home screen. From then on, always open it
   from there. The home-screen app keeps its own data, separate from Safari.

It works offline after the first open.

## 3. Make the "Scan Bet" shortcut

In the **Shortcuts** app, tap **+** and add these actions in order:

1. **Take Photo**
2. **Extract Text from Image** (it picks up the photo automatically)
3. **Copy to Clipboard** (it picks up the text)
4. **Show Notification**, with the text: `Ticket copied. Open Bet Tracker → + Bet → Paste scanned ticket`

Name it **Scan Bet**. Then, for quick access, do one of these:

- Tap the shortcut's name → **Add to Home Screen**, or
- **Settings → Accessibility → Touch → Back Tap → Double Tap → Scan Bet**, or
- **Settings → Action Button → Shortcut → Scan Bet** (on iPhones that have one).

**Scanning a ticket:** run Scan Bet and photograph the ticket. Open Bet
Tracker, tap **+ Bet**, then **Paste scanned ticket**. Tap **Paste** if iPhone
asks. Check the filled-in form and tap **Save bet**.

**Other ways in:**

- In the **+ Bet** sheet, tap the text box and choose **Scan Text** to read a
  ticket with the camera directly.
- For a screenshot from a bookmaker's app, open it in Photos, press on the
  text, choose **Select All** → **Copy**, then **Paste scanned ticket**.

The scanner is tuned for TAB paper tickets and handles common app layouts.
Always check stake, odds and legs before saving.

## 4. Bring over your bets from the Mac tracker

`bet-tracker-import-from-mac.json` (in the Punting folder) holds your $500
starting bank and the 2 bets from the old Mac tracker. AirDrop it to your
iPhone and save it to Files. Then in Bet Tracker go to **Settings** →
**Restore from backup** and choose it.

## How the numbers work

- **Bank:** deposits − withdrawals − safe harbour moves + betting profit.
  Stakes on running bets are still counted in the bank and shown as "in play".
- **Safe harbour:** money moved out of the bank to protect it. Moving money in
  or out isn't a win or a loss.
- **Weekly bank growth:** profit from bets settled that week ÷ bank at the
  start of the week. Deposits, withdrawals and safe harbour moves are left
  out. A bet counts in the week you mark it settled.
- **Units:** stake ÷ your unit size, fixed when the bet is saved. Changing
  unit size later doesn't change old bets.
- **Bet result:** comes from the legs. Any lost leg means a lost bet. A void
  leg drops out and the odds become the product of the other legs. Every leg
  void means the stake is refunded.
- **Bonus bets:** the stake doesn't come out of the bank, and a win pays
  stake × (odds − 1).
- **Cash out:** enter the amount. Profit is the amount minus the stake.
- **Weekly loss limit (Settings):** shows a warning at 80% and a stop banner
  at 100%.

## Backups

Your data lives only on your phone. If you delete the home-screen app, it's
gone. Use **Settings → Save backup** every so often and save the file to
iCloud Drive.

## Updating the app

After changing any file, open `sw.js` and bump `VERSION` (for example
`bt-1` → `bt-2`). Upload the changed files to GitHub again. The phone picks up
the new version the next time the app is opened with signal.
