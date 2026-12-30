# WhatsApp rules and costs

Short version: a shop may use an AI bot to serve its own customers on WhatsApp. It has to use the official API, as this project does, and follow the rules below.

This is a summary of Meta's pages as they were in December 2026, not legal advice. Rules and prices change, so read the originals: [Business Messaging Policy](https://whatsappbusiness.com/policy/), [Terms for the WhatsApp Business Platform](https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform), [Pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing).

## What you must do

| Rule | In this project |
|---|---|
| Customers must be able to reach a person quickly | The bot calls your team. **Someone has to look at the inbox.** |
| Free replies only within 24 hours of the customer's last message | The bot never writes later than that. After it you need a template approved by Meta, which this project doesn't send. |
| Only write to people who agreed to it | The bot only answers people who wrote first, with one reminder at most. Don't use it for mass messages. |
| Some products can't be sold on WhatsApp | Alcohol, tobacco, medicines, medical products, weapons, gambling and adult products, among others. Check the policy before you start. |
| WhatsApp data may not be used to train AI models for others | Choose your AI provider with this in mind, see below. |

## What isn't allowed

- **A general AI assistant**, where the AI itself is what you offer. Meta bans that on WhatsApp, with exceptions for some countries. A bot that helps your customers buy from your shop is something else.
- **Unofficial tools** that work through WhatsApp Web or a changed app. Numbers get blocked for that.

If many people block or report you, Meta can limit your number. So keep answers useful, never send spam, and don't write again after someone asked you to stop.

## What it costs

Since 1 October 2026, WhatsApp also charges for normal replies: the first 1,000 delivered messages a month for each number are free, then each one costs a small amount that depends on the country. Without a payment method, replies stop after the free ones. This bot often sends an answer as two or three messages, and each counts.

Messenger and Instagram don't charge for replies.

## The AI you choose

Messages contain names, numbers and addresses, so it matters what the AI provider does with them.

- **Gemini's free tier** isn't suitable for real customers. [Google's terms](https://ai.google.dev/gemini-api/terms) say that it uses free-tier content to improve its products, that people may read it, and that you shouldn't send personal information. With billing turned on, Google says it doesn't use your content that way.
- **Claude** is paid by use. See the [prices](https://platform.claude.com/docs/en/about-claude/pricing) and Anthropic's [commercial terms](https://www.anthropic.com/legal/commercial-terms).

Voice messages are turned into text by Gemini whenever `GEMINI_API_KEY` is set, also if you chose Claude. Leave that key empty if you don't want this.
