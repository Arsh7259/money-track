/**
 * Public-safe configuration for Money Track (safe to host on GitHub Pages).
 * ZERO personal financial numbers or plain-text email addresses live here.
 *
 * Once you create a free Google Cloud OAuth 2.0 Web Client ID, paste it below
 * (or enter it right inside the app's sign-in screen — saved per device).
 */
window.MONEY_TRACK_CONFIG = {
  // Paste your Google OAuth Web Client ID, e.g. "1234567890-abc.apps.googleusercontent.com"
  GOOGLE_CLIENT_ID: '823581459282-es9d9c1b6s9hrmqme7mp48hamcefvpbd.apps.googleusercontent.com',

  // SHA-256 hash of the ONLY Google account allowed to unlock this app.
  // Nobody else can sign in or view your data (even with the link).
  OWNER_EMAIL_HASH: 'fb85b2c73936d567eae2800e204bcf8f10e195ce64eeb62c5d3c32547b436cdc',

  // Your private Google Drive "Savings" folder ID & synced ledger file name
  DRIVE_FOLDER_ID: '15GQ6jzMm6vd0QGWn-WnftbywOXxxyv5i',
  LEDGER_FILENAME: 'money-track-ledger.json',

  // Full Drive scope so the app immediately reads/updates the pre-uploaded ledger in Savings
  GOOGLE_SCOPE: 'openid email profile https://www.googleapis.com/auth/drive',
};
