# Instagram setup (free)

SpotBot reads Instagram data through Meta's official **Instagram Graph API → Business Discovery**.
It is free; you only need your own Instagram professional account and a Meta developer app.

## What it can and can't do

| Available | Not available |
|---|---|
| Profile, bio, follower / following / post counts | Personal (non-business) accounts |
| Last ~20 posts with like and comment counts and timestamps | Comment **text** (so the comment signal is skipped for Instagram) |
| Any public **Business** or **Creator** account | Posts whose owner hid like counts (they're skipped) |

Rate limit: roughly 200 calls per hour per token. One SpotBot scan = one call.

---

## 1. Make your Instagram account a professional account

Instagram app → **Settings** → **Account type and tools** → **Switch to professional account** →
pick **Business** or **Creator**. Any small account works; it only acts as the "viewer".

## 2. Connect it to a Facebook Page

1. Create a Facebook Page if you don't have one (facebook.com → Pages → Create new Page).
2. Page **Settings** → **Linked accounts** → **Instagram** → **Connect account** and log in.

## 3. Create a Meta developer app

1. Go to <https://developers.facebook.com> → **My Apps** → **Create App**.
2. Use case: **Other** → app type **Business** → give it a name (e.g. "SpotBot").
3. In the app dashboard, add the **Instagram** product and choose
   **API setup with Facebook login** (not "Instagram login" — Business Discovery only works
   through Facebook login).
4. Leave the app in **Development mode**. That's enough for your own server: you are the app
   admin, so no App Review is needed.
5. From **App settings → Basic**, note the **App ID** and **App Secret**.

## 4. Get a short-lived token

1. Open the **Graph API Explorer**: <https://developers.facebook.com/tools/explorer>
2. Top right: select your app → **User or Page: Get User Access Token**.
3. Tick these permissions: `instagram_basic`, `instagram_manage_insights`, `pages_show_list`,
   `pages_read_engagement`. If your Page belongs to a Meta business portfolio, also tick `ads_read`.
   (If one isn't in the list, add it to the app first: **Use cases → Instagram → Permissions and features**.)
4. Click **Generate Access Token** and approve the popup (choose your Page and Instagram account).

> **Shortcut for steps 5–7:** run `node backend/scripts/instagram-token.mjs`. It asks for the App ID,
> App Secret and short token, then does the exchange, finds the account ID, tests it and saves both
> values to `backend/.env`.

## 5. Make it long-lived

Short tokens last ~1 hour. Exchange it (paste in a browser, replacing the 3 values):

```
https://graph.facebook.com/v23.0/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=SHORT_TOKEN
```

The response has a new `access_token` that lasts **~60 days**.

**Optional — a token that doesn't expire:** call this with the long-lived token and use the
`access_token` of your Page from the response (Page tokens made from a long-lived user token
don't expire):

```
https://graph.facebook.com/v23.0/me/accounts?access_token=LONG_LIVED_TOKEN
```

If scans later fail with "Authentication failed", the token expired — repeat steps 4–5.

## 6. Find your Instagram business account ID

In the Graph API Explorer (with your token), run:

```
me/accounts
```

Copy your Page's `id`, then run:

```
PAGE_ID?fields=instagram_business_account
```

The `instagram_business_account.id` value (a long number) is your
**INSTAGRAM_BUSINESS_ACCOUNT_ID**.

## 7. Test it

Replace the two values and open in a browser — you should see Nike's follower count:

```
https://graph.facebook.com/v23.0/IG_ACCOUNT_ID?fields=business_discovery.username(nike){followers_count,media_count}&access_token=TOKEN
```

## 8. Add to SpotBot

In `backend/.env` locally, and in **Render → Environment** for production:

```
INSTAGRAM_ACCESS_TOKEN=your_token
INSTAGRAM_BUSINESS_ACCOUNT_ID=your_ig_account_id
```

Restart the backend. The Instagram option in the scan form turns on automatically
(the form asks `GET /api/public/config` which platforms are available).

## Troubleshooting

| Error in the scan | Meaning |
|---|---|
| "not found, or it is a personal account" | The handle doesn't exist or isn't a Business/Creator account |
| "Authentication failed …" | Token expired or missing permissions — redo steps 4–5 |
| "Application does not have permission for this action" | The token is missing `instagram_manage_insights` (or `ads_read` for a Page in a business portfolio) |
| "rate limit reached" | Over ~200 calls/hour; the scan retries automatically |
| "Not enough public data" | The account has no posts with visible like counts |
