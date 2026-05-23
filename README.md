# Insta Preview

Preview your Instagram grid before you post. Drag drafts into position, see how they'll look alongside your existing posts.

**Live:** https://gleearl.github.io/insta-preview-web/

## Features

- **Online mode** — connect via Instagram Graph API token to load your real posts automatically
- **Offline mode** — manually upload photos from your device, no Instagram account needed
- **Multi-account** — switch between accounts, each with their own drafts and posts
- **Drag to reorder** — drag draft tiles to try different grid arrangements
- **Full-screen viewer** — tap any tile to view it full-size, move or remove drafts from there

## Local development

```bash
npm install
npm run dev
```

## Connecting Instagram

To load your real posts you need an Instagram access token:

1. Go to [developers.facebook.com](https://developers.facebook.com) and create an app (type: **Business**)
2. Add the **Instagram** product
3. Go to **Instagram → API setup with Instagram login**
4. Connect your account and click **Generate token**
5. Paste the token into the app via your account name → **Add Account → Online**

> Your Instagram account must be a **Professional account** (Business or Creator) for the media API to work. You can switch for free in the Instagram app under **Settings → Account type and tools**.

Tokens are stored securely on-device and never sent anywhere except Instagram's API.

## Tech

| | |
|---|---|
| Framework | React 19 |
| Language | TypeScript 5.9 |
| Build tool | Vite 6 |
| Styling | Plain CSS |
| Dependencies | React only |
| Deployment | GitHub Pages via GitHub Actions |
