# 1. Your shop's information

Everything the bot knows about your shop is in `shop.config.json`. The easiest way to fill it in is the form:

```bash
npm run form
```

It works without this command too: open `setup/form.html` with a double click, fill it in, and put the downloaded `shop.config.json` in the project folder. Everything works there, except that a website or Google Sheet isn't read at once: the link is noted, and Claude reads it during setup.

## Many products at once

In the form, under **Products**, choose a file or paste a link. You see what was found before anything is saved.

| You have | What to do |
|---|---|
| An Excel (`.xlsx`) or CSV file | Choose it. Exports from Shopify, Google Merchant Center and Meta's catalog work as they are. |
| A Google Sheet | Set it to "Anyone with the link can view" and paste the link |
| Your own website | Paste its link. Shopify and WooCommerce shops are read completely, other sites from their product pages if these have a description for search engines (most shop systems add it). |
| A PDF, a Word file or a photo of a price list | Choose it. The form keeps it for Claude, which reads it when you write "Set up my shop". |
| A messy table, or a website that can't be read | Open this folder in Claude Code and write "Add the products from …" with the name of the file or the link |

A table needs a row with column names. Only `Name` and `Price` are required. [examples/products.csv](../examples/products.csv) shows the rest:

| Column | Notes |
|---|---|
| `Name`, `Price` | Rows without a price are left out and listed for you |
| `Sale price` | Used instead of the price when it is filled in |
| `Description` | Up to 500 characters; the AI reads all of it with every answer |
| `Colour`, `Size`, `Option` | Give each colour or size its own row, with the same name |
| `In stock` | `yes`, `no` or a number. Empty means yes. |
| `Photo`, `Link` | Links that start with `https://` |
| `Other names` | More words customers use, with commas |

**To change prices or stock later**, import the same table or link again. Products with the same name are updated, new ones are added. To also remove products that are no longer there, tick "Remove the products below first".

The same without the form:

```bash
npm run import -- products.xlsx
```

Up to a few hundred products work well. With more, answers get slower and more expensive, because the AI reads the whole list each time. `npm run check` warns you.

## Check it

After every change, check the file. A price without a number or a missing text is found here, before a customer sees it.

```bash
npm run check
```

## Tips for good answers

- **Describe products the way customers ask about them**: size, material, what is in the box, who it is for.
- **Other names** help the bot see what a post or a comment is about. Add local words and spellings.
- **Colours and sizes** are options. Each has its own price and can be out of stock on its own.
- **Another language?** Write the language and the ready-made messages in the form in it. Add how people write your currency in that language too, because the bot uses this to check its prices. For comments, translate `interestWords` and `complaintWords` in the file.
- **Photo links** must start with `https://` and open without logging in. JPG and PNG work on every channel.
- **Rules** are for what the bot must always or never do, such as "Earrings can't be returned."
- What isn't in the file, the bot doesn't know. It then asks your team instead of guessing.

## Settings that are only in the file

| Setting | Meaning |
|---|---|
| `bot.mode` | `"test"`: only the ids in `bot.testers` get answers. `"live"`: everyone does. `"off"`: nobody does. Messages reach the inbox in every mode. |
| `bot.pauseHours` | How long the bot stays silent after someone from your team answered |
| `followUp` | One reminder after `afterHours` hours without an answer, but not between `quietFrom` and `quietUntil` |
| `comments.interestWords`, `complaintWords` | Which comments get an answer, and which go to your team |
| `orders.numberPrefix` | The letters before an order number |
| `shop.customerPhone` | What a phone number looks like in your country. `pattern` is a regular expression. |

In `messages`, words in `{braces}` are filled in by the bot. `orderConfirmed` needs at least `{number}`, `{items}` and `{total}`.

Next: [Put the bot online](2-put-online.md)
