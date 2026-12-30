# AI Chatbot for WhatsApp, Messenger and Instagram

An open-source AI sales assistant for small online shops. It answers your customers on **WhatsApp, Facebook Messenger and Instagram**, takes orders, and calls a person when one is needed. Your team follows everything in one shared inbox, on a phone or computer.

It works with **Claude** or **Gemini**, uses Meta's official APIs, and runs on your own **Cloudflare Workers** account.

You describe your shop in a form. No programming is needed for that.

[How it works](docs/how-it-works.md) · [WhatsApp rules and costs](docs/whatsapp-rules.md) · [Problems](docs/problems.md)

![The team inbox: a customer asked for a notebook, ordered it and got a confirmation](docs/images/inbox.jpg)

## What it does

| | |
|---|---|
| **Answers questions** | From your own products, prices, stock and FAQ. It reads photos and, with a Gemini key, voice messages. |
| **Speaks your customers' language** | The texts are in English and can be changed to any language. The AI answers in the language a customer writes. |
| **Takes orders** | Works out the total in code, asks for name, phone and address, and sends a confirmation with an order number. |
| **Never invents a price** | Every amount the AI writes is checked against your price list before it is sent. |
| **Calls a person** | For complaints, changes and anything it doesn't know. When someone from your team answers, the bot steps back. |
| **Answers comments** | Optional: a private message with the price, and a short public answer that you wrote yourself. |
| **One inbox** | All channels, orders, notes and notifications. It can be installed on a phone like an app. |

## Try it in five minutes

You need [Node.js](https://nodejs.org) 22.18 or newer. No account and no key: a demo shop with simple built-in answers is included.

```bash
npm install
npm run keys
npm run dev
```

Open <http://localhost:8787/try/> and write as a customer, for example `mug?`. The password is `INBOX_PASSWORD` in the file `.dev.vars`. The inbox is at <http://localhost:8787/inbox/>.

## Make it yours

**1. Fill in the form.** It opens in your browser and saves your shop in `shop.config.json`.

```bash
npm run form
```

![The shop form](docs/images/form.jpg)

**Have hundreds of products?** Don't type them. Give the form an Excel or CSV file, a PDF, a photo of your price list, a Google Sheet, or the link of your own website. It fills in names, prices, photos, sizes and stock, or lets Claude read what it can't. [How it works](docs/1-your-shop.md#many-products-at-once)

![Adding many products from a file or a link](docs/images/import.jpg)

**2. Let Claude do the setup.** Open this folder in [Claude Code](https://claude.com/claude-code) and write:

> Set up my shop

Claude checks your information, puts the bot online and guides you through the steps that only you can do, such as logging in to Meta. It follows [CLAUDE.md](CLAUDE.md).

**Or do it by hand**, one guide at a time:

1. [Your shop's information](docs/1-your-shop.md)
2. [Put the bot online](docs/2-put-online.md)
3. [Connect WhatsApp, Messenger and Instagram](docs/3-connect-meta.md)
4. [Test it and go live](docs/4-go-live.md)

## What you need

| | For | Cost |
|---|---|---|
| [Cloudflare](https://dash.cloudflare.com/sign-up) account | Running the bot | Has a free plan |
| [Claude](https://platform.claude.com) or [Gemini](https://aistudio.google.com) API key | The AI | Paid by use. Read [about Gemini's free tier](docs/whatsapp-rules.md#the-ai-you-choose) first. |
| [Meta developer](https://developers.facebook.com) app | WhatsApp, Messenger, Instagram | Free to create. [WhatsApp charges for messages](docs/whatsapp-rules.md#what-it-costs). |

## What is where

```text
shop.config.json    your shop: products, prices, delivery, texts      ← you change this
wrangler.jsonc      which AI to use, and the database
.dev.vars           passwords and tokens, only on your computer

setup/              the shop form
scripts/            the npm commands
  import/           reads products from Excel, CSV and websites
public/             the inbox and the test chat
src/
  index.ts          the front door: webhooks and pages
  customer.ts       one object per customer: connects all the parts
  brain/            the conversation: when to answer, what the AI may do
  ai/               Claude, Gemini and the demo answers
  shop/             prices, products and orders
  channels/         WhatsApp, Messenger and Instagram
  comments.ts       comments on posts
  inbox/, team/     the inbox, and notifications for your team
test/               tests for the rules above
```

| Command | What it does |
|---|---|
| `npm run form` | Opens the shop form |
| `npm run import -- products.xlsx` | Adds products from a table, or from a link |
| `npm run check` | Finds mistakes in your settings and lists what is still to do |
| `npm run keys` | Makes the passwords and keys nobody has to invent |
| `npm run dev` | Runs everything on your computer |
| `npm test`, `npm run typecheck` | Checks the code |
| `npm run secrets` | Sends `.dev.vars` to Cloudflare, encrypted |
| `npm run deploy` | Puts the bot online |
| `npm run connect` | Checks the Meta tokens and switches on the messages |

## Privacy

Customers' names, numbers, addresses and messages are kept in **your** Cloudflare account. Messages, photos and voice notes also go to the AI provider you choose. Tell your customers so in your privacy policy, and follow the law of your country. Your passwords and tokens belong in `.dev.vars` only; Git ignores that file.

## Limits

- One installation runs one shop.
- The bot takes orders but no payments, and it isn't connected to a courier or a shop system.
- Stock isn't counted: set `inStock` to `false` when something runs out, or import your table again, then deploy.
- The inbox has one shared password, without separate users.

## License

[MIT](LICENSE). This project is not made by or connected with Meta, Anthropic, Google or Cloudflare.
