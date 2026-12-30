# Problems

Run `npm run check` first: it finds most of them. To see what the online bot is doing right now, run `npx wrangler tail`.

## Meta

| What you see | Usual reason |
|---|---|
| Meta doesn't accept the webhook | `META_VERIFY_TOKEN` isn't the same on both sides, or it wasn't sent with `npm run secrets` |
| Nothing arrives in the inbox | `npm run connect` wasn't run, the app isn't published, or the ids in `shop.config.json` are wrong. Deploy after changing them. |
| `wrangler tail` shows 401 for `/webhook` | `META_APP_SECRET` is wrong or belongs to another app |
| Messages arrive, but there is no answer | `bot.mode` is `"test"` and you aren't in `bot.testers`, or the bot is turned off in that chat |
| Code 190 | The token expired or was replaced. Make a new one that never expires. |
| Code 10 or 200 | The token lacks a permission, or the app isn't published |
| Code 131047 | More than 24 hours since the customer's last message |
| Code 131042 or 141006 | WhatsApp needs a payment method |
| Code 133010 | The WhatsApp number isn't registered: `npm run connect -- YOUR-PIN` |
| Messenger answers you, but not customers | Use the token from **Messenger API Settings**, not a system user's |

## Importing products

| What you see | Usual reason |
|---|---|
| "The first row must have the column names" | Name the columns `Name` and `Price` |
| Rows were left out | They have no price, or a text instead of one. The message names each row. |
| "No products could be read" from a website | The site doesn't describe its products for programs, or blocks them. Export a file there, or ask Claude Code. |
| The prices are in another currency | The website sells in that currency. Correct the prices in a table and import that. |
| WhatsApp doesn't show a photo | It isn't a JPG or PNG |

## The AI

| What you see | Usual reason |
|---|---|
| Answers start with "[Demo answers]" | `AI_PROVIDER` is still `"demo"` |
| Every chat gets the `error` text | The API key is missing or wrong, or the account has no credit. The reason is shown in the inbox. |
| It calls the team too often | The answer isn't in your information. Add it to the products or the FAQ. |
| It doesn't understand voice messages | `GEMINI_API_KEY` isn't set |

## The inbox

| What you see | Usual reason |
|---|---|
| "INBOX_PASSWORD is not set" | Run `npm run keys`, then `npm run secrets` |
| No notifications on an iPhone | They work only after adding the page to the Home Screen from Safari |
| "Notifications are not set up" | `VAPID_PRIVATE_JWK` is missing: `npm run keys`, then `npm run secrets` |
| An old photo doesn't open | Meta keeps files only for a limited time |

To change the inbox password, write a new `INBOX_PASSWORD` in `.dev.vars` and run `npm run secrets`. Everyone has to log in again.
