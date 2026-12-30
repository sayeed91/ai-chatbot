# 4. Test it and go live

A new shop starts in **test mode**: every message reaches the inbox, but the bot answers only the people you name.

**1. Name yourself as a tester.** Write to your shop from your own phone. Open the chat in the inbox and press its name at the top to see the customer id. Add it in `shop.config.json`, then run `npm run deploy`.

```json
"bot": { "mode": "test", "testers": ["8801XXXXXXXXX"], "pauseHours": 12 }
```

**2. Go through this list**, on every channel you connected:

- [ ] Ask for the price of three products. Are they right?
- [ ] Ask something that isn't in your information. Does the bot call the team instead of guessing?
- [ ] Ask for a discount.
- [ ] Send a photo and a voice message.
- [ ] Place an order. Check the total, the delivery charge, and the order in the inbox.
- [ ] Answer from the inbox. Does the bot stop?
- [ ] Press "Turn bot on". Does it continue?

**3. Turn on notifications** in the inbox, under Settings. On an iPhone, first add the page to the Home Screen from Safari. For alerts in Telegram, make a bot with [@BotFather](https://t.me/BotFather), then fill in `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` and run `npm run secrets`.

**4. Go live.** Set `bot.mode` to `"live"` and run `npm run deploy`.

Read the chats every day in the first week. Whenever an answer is weak, add the missing fact to your products, FAQ or rules.

**To stop the bot at once**, set `bot.mode` to `"off"` and deploy. For one chat, press "Turn bot off" in the inbox.
