# 3. Connect WhatsApp, Messenger and Instagram

This is the longest step, and Meta moves its buttons now and then. Do only the channels you use. Tokens go in `.dev.vars`, ids go in `shop.config.json`.

## First: the app

1. In [Meta Business Suite](https://business.facebook.com), make a business portfolio if you have none. Fill in the legal name, country and website.
2. At [developers.facebook.com/apps](https://developers.facebook.com/apps), create an app in that portfolio. Choose the use cases for the channels you want: WhatsApp, Messenger, Instagram.
3. Under **App settings → Basic**, copy the **App secret** to `META_APP_SECRET` in `.dev.vars`, and enter the address of your privacy policy.
4. Send it to Cloudflare, or Meta's test in the next steps fails:

   ```bash
   npm run secrets
   ```

Every channel below asks for a **webhook**. It is the same each time:

| Field | Value |
|---|---|
| Callback URL | `https://YOUR-ADDRESS/webhook` |
| Verify token | `META_VERIFY_TOKEN` from `.dev.vars` |

## WhatsApp

1. **The number.** In the app, open **WhatsApp → API Setup** and add your phone number. A number that is used in a normal WhatsApp account has to be removed there first. That deletes its chats, so a separate number is safer.
2. **The ids.** On the same page, copy **Phone number ID** to `channels.whatsapp.phoneNumberId` and **WhatsApp Business Account ID** to `channels.whatsapp.accountId`.
3. **The token.** The one on the API Setup page stops working after some hours. Make a lasting one in **Business settings → System users**:
   - Add a system user with the role Admin.
   - Assign it your app and your WhatsApp account, both with full control.
   - Generate a token for the app that never expires, with `whatsapp_business_messaging` and `whatsapp_business_management`.
   - Put it in `WHATSAPP_TOKEN`.
4. **The webhook.** Under **WhatsApp → Configuration**, enter the callback URL and verify token, and subscribe to `messages`.
5. **Payment.** Add a payment method to the WhatsApp account in Business settings. See [what it costs](whatsapp-rules.md#what-it-costs).
6. **Register the number**, once, with a 6-digit PIN that you choose and keep safe:

   ```bash
   npm run connect -- 123456
   ```

## Messenger

1. In the app, open **Messenger → Messenger API Settings**. Connect your Page and press **Generate** beside it. Put the token in `MESSENGER_TOKEN`.
2. Enter the webhook there, and subscribe your Page to `messages`, `messaging_postbacks`, `messaging_referrals` and `message_echoes`. The last one tells the bot when a person answers in Meta's own inbox.
3. Copy your Page's id (Page → About → Page transparency) to `channels.messenger.pageId`.

**Comments on posts** (optional) need a second token, `FACEBOOK_COMMENT_TOKEN`:

- Give the system user full control of the Page.
- Generate a token that never expires, with `pages_show_list`, `pages_messaging`, `pages_manage_metadata`, `pages_read_engagement`, `pages_read_user_content` and `pages_manage_engagement`.
- Subscribe the webhook to `feed`, and set `comments.enabled` to `true`.

## Instagram

You need a professional Instagram account that is connected to your Page.

1. In the app, open **Instagram → API setup** and choose the login that uses your Facebook business. Give it `instagram_basic`, `instagram_manage_messages` and `instagram_manage_comments`.
2. Generate the token and put it in `INSTAGRAM_TOKEN`. Copy the account id shown there to `channels.instagram.accountId`.
3. Enter the webhook, and subscribe to `messages`, `messaging_postbacks` and `comments`.
4. In the Instagram app, allow access to messages for connected tools (**Settings → Messages and story replies → Message controls**).

## Last: switch it on

```bash
npm run connect
```

```bash
npm run secrets
```

```bash
npm run deploy
```

Then **publish** the app in Meta's dashboard. Until you do, only people with a role in the app can write to the bot. Depending on your account, Meta may first ask for Business Verification or App Review; the dashboard says so.

Next: [Test it and go live](4-go-live.md)
