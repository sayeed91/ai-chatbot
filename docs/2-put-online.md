# 2. Put the bot online

The bot runs on Cloudflare Workers. You need a [free account](https://dash.cloudflare.com/sign-up).

**1. Log in.** A browser page opens and asks for your permission.

```bash
npx wrangler login
```

**2. Give it a name.** In `wrangler.jsonc`, change `"name": "ai-chatbot"` to your shop's name in small letters, such as `"rose-shop-bot"`. It becomes part of the address.

**3. Make the database.**

```bash
npx wrangler d1 create ai-chatbot
```

Copy the `database_id` it shows into `wrangler.jsonc`, in place of `PASTE-YOUR-DATABASE-ID`.

**4. Choose the AI.** In `wrangler.jsonc`, set `AI_PROVIDER` to `"claude"` or `"gemini"`. Run `npm run keys` if you haven't yet, then put your API key in `.dev.vars`:

| AI | Where to get the key | Line in `.dev.vars` |
|---|---|---|
| Claude | <https://platform.claude.com> → API keys | `ANTHROPIC_API_KEY` |
| Gemini | <https://aistudio.google.com> → API keys | `GEMINI_API_KEY` |

Read [what to know about Gemini's free tier](whatsapp-rules.md#the-ai-you-choose) before you use it for real customers. Voice messages always need a Gemini key; without one the bot asks the customer to write.

**5. Deploy.** The first time, Cloudflare asks you to choose a `workers.dev` address.

```bash
npm run deploy
```

```bash
npm run secrets
```

**6. Look at it.** Open `https://YOUR-ADDRESS/try/` and chat with your bot. The password is `INBOX_PASSWORD` in `.dev.vars`.

After a change in `shop.config.json` or `wrangler.jsonc`, run `npm run deploy` again. After a change in `.dev.vars`, run `npm run secrets`.

Next: [Connect WhatsApp, Messenger and Instagram](3-connect-meta.md)
