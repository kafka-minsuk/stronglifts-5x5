# 5×5 StrongLift Web App

Mobile-first StrongLifts 5×5 workout tracker built for iPhone Safari (PWA) with password protection, automatic weight progression, adjustable rest timer with start beep, and automatic Google Sheets logging.

## Features
- **Password Lock Screen**: Verified via SHA-256 hash and remembered on your device (with a Lock button in Settings).
- **5 Customizable Exercises, 5 Circles Each**: Rename any exercise, switch between Weighted (`+2.5 lb` / `+5 lb` Deadlift) and Rep-Goal (Pull-Ups) modes, or add/remove exercises.
- **Start Session Picker**: Choose which exercises to perform today and enter starting weights / Pull-Ups rep goals on initial use.
- **Tap-to-Log & Failure Decrement**: First tap marks full target reps (`5` or Pull-Ups goal) in red; repeated taps step down (`4 → 3 → 2 → 1 → 0 → empty`).
- **Rest Timer & Beep**: Every successful set starts a `1:30` countdown (adjustable in Settings) with a 3-tone start beep at `0:00`.
- **Google Sheets Logging**: Automatically logs Date, Time, Duration, Exercise, Weight, Sets 1–5, Result, and Next Weight to your personal Google Sheet.

## Google Sheets Setup (1 Minute)
1. Open your personal Google Sheet (or create one at https://sheets.new).
2. Click **Extensions → Apps Script**.
3. Copy the contents of `google-apps-script/Code.gs` into `Code.gs` and click **Save**.
4. Click **Deploy → New deployment → Web app**:
   - **Execute as**: Me
   - **Who has access**: Anyone
5. Authorize and copy the generated `https://script.google.com/macros/s/.../exec` URL.
6. Open the 5×5 app → **Settings → Google Sheets Auto-Logging**, paste the URL, click **Save URL**, and tap **Test Sync**.

## Local Development
```bash
npm start
npm test
```
