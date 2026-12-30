# How it works

```mermaid
flowchart LR
  C([Customer]) <--> M[WhatsApp, Messenger, Instagram]
  M -- webhook --> I[src/index.ts]
  I --> D[customer.ts<br/>one per customer]
  D <--> B[brain/<br/>conversation]
  B <--> A[ai/<br/>Claude or Gemini]
  B <--> S[shop/<br/>prices and orders]
  D -- answers --> M
  D --> DB[(Inbox database)]
  D --> N[team/<br/>notifications]
  T([Team]) <--> P[Inbox page] <--> DB
```

## One message, step by step

1. Meta sends the message to `/webhook`. The signature is checked, and Meta gets its answer at once; the work goes on in the background.
2. `channels/` turns it into the same form for every channel.
3. The message goes to the object of that customer (`customer.ts`). Cloudflare runs one such object per customer, so two answers to the same person never overlap.
4. It is saved for the inbox, and the team is notified.
5. The bot waits 4 seconds for more. "Hi" and "price?" get one answer together.
6. `brain/conversation.ts` gives the AI the instructions, the products and the last messages. The AI answers in words, or asks for one of four tools:

   | Tool | What the code does |
   |---|---|
   | `send_photo` | Sends the product's photo |
   | `calculate_total` | Works out the total from your prices |
   | `place_order` | Checks everything, saves the order and sends your confirmation text |
   | `handoff` | Tells the customer and calls the team |

7. The text is checked for wrong prices, cut into short messages and sent.

## What the code makes sure of

The AI writes the sentences. These things don't depend on it:

- **Prices.** An amount that isn't in your price list, your texts or a total from `calculate_total` isn't sent. The AI gets one more try, then a person is called.
- **Orders.** The code sets prices and totals. A made-up name, a wrong phone number, a missing address or something out of stock is refused. The same order twice within 30 minutes is saved once.
- **People come first.** When someone from the team answers, in the inbox or in Meta's own app, the bot is silent for `bot.pauseHours`. If the AI was writing at that moment, its answer is dropped.
- **Nobody is forgotten.** After calling the team, the bot waits 10 minutes. If the customer writes again and nobody has answered, it helps again. If the AI fails, the customer gets the `error` text and the team is called.
- **The 24 hours.** The reminder is never sent outside the time Meta allows, or at night.
- **Comments.** The AI never writes in public. Those texts are yours.

## Telling our own messages from a person's

Messenger and Instagram report every message your account sends, also the bot's. The bot remembers the ids of what it sent, and everything else was written by a person. A message that follows within 10 seconds of the customer's is taken for an automatic reply set up at Meta, so it doesn't silence the bot.

## Where data is kept

| Where | What |
|---|---|
| D1 database | Customers, messages, orders and devices for notifications: `migrations/0001_start.sql` |
| `Customer` object | What the AI remembers of one chat, and its timers |
| `SharedFile` object | Files your team sends on Messenger and Instagram, for 30 days, at an address nobody can guess |

Nothing in the database is deleted by itself. To delete one customer's data on request, remove their rows from `messages`, `orders` and `customers`.

## Making changes

- **Another AI:** write a file like `src/ai/claude.ts` with one function, `answer`, and add it to `src/ai/index.ts`.
- **Another channel:** implement `Channel` from `src/channels/types.ts`, read its webhook into a `ChannelEvent`, and add both to `src/channels/index.ts`.
- **Orders in your own system:** `saveOrder` in `src/customer.ts` is the only place where an order is saved.
- **Colours of the inbox:** at the top of `public/style.css`.
