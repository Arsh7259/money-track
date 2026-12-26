# Money Track — Apple-Style Private PWA

An installable **phone + PC** personal finance app designed in Apple Wallet / iOS 18 style, hosted for free on **GitHub Pages**, locked exclusively to your **Google account**, and synced directly through your **Google Drive `Savings` folder**.

## Privacy Architecture
- **Zero private financial data is committed to GitHub.**
- Your real Nov–Dec 2026 ledger already lives privately in your Google Drive **`Savings`** folder as `money-track-ledger.json`.
- Sign-in verifies your Google account via **OAuth 2.0** and checks its **SHA-256 email hash** (`OWNER_EMAIL_HASH` in `config.js`). Anyone else who opens the link is immediately blocked.

## 1. Host on GitHub Pages (Free)
1. Create a new public GitHub repository named `money-track`.
2. Upload all files in this folder (`index.html`, `styles.css`, `app.js`, `config.js`, `manifest.webmanifest`, `sw.js`, and `icons/`).
3. Go to **Settings → Pages → Build and deployment**: select Branch **`main`**, folder **`/ (root)`**, click **Save**.
4. Your app goes live at `https://<your-username>.github.io/money-track/`.

## 2. Connect Your Google Account (2 Minutes, Free)
1. Open [Google Cloud Console](https://console.cloud.google.com/) → create a project (e.g. `Money Track`).
2. **APIs & Services → Library** → enable **Google Drive API**.
3. **OAuth consent screen** → External → fill app name + your email → under **Test users**, add your own Google email address.
4. **Credentials → Create Credentials → OAuth client ID → Web application**.
5. Under **Authorized JavaScript origins**, add:
   - `https://<your-username>.github.io`
   *(and `http://localhost:8080` if you want to test locally).*
6. Copy the generated **Client ID** (`....apps.googleusercontent.com`) and either:
   - Paste it directly into the app's welcome screen on your phone & PC, **OR**
   - Put it in `config.js` (`GOOGLE_CLIENT_ID`) so it's pre-filled everywhere.

## 3. Install as an App (Phone & PC)
- **iPhone / iPad (Safari):** Open the GitHub Pages URL → **Share → Add to Home Screen**.
- **Android (Chrome):** Open URL → **Install app** / **Add to Home screen**.
- **Windows / Mac (Chrome or Edge):** Open URL → click the **Install (⊕)** button in the address bar.
