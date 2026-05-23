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

## Connecting your Instagram account

1. Go to [developers.facebook.com](https://developers.facebook.com) → your app → Instagram → API setup with Instagram login
2. Generate a user access token with `instagram_basic` and `instagram_content_publish` scopes
3. Paste it into the app when prompted — it's stored in your browser only, never sent anywhere else

## Tech

React 19 · TypeScript · Vite · no dependencies beyond React
