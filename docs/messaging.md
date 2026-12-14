# FAKT on Telegram and WhatsApp

People send FAKT a message, a link, a voice note or a screenshot in a chat. FAKT replies with a short note that it is checking, then the answer: the label in words, one plain sentence, what it heard or read (for voice notes and pictures), and a link to the full report with every source.

It uses the same check as the website: the same limits, caps, sources and rules. Chat ids are never stored or logged; a one-way hash keys the rate limit. Only private chats are answered.

## What you need first

- The site deployed on a public **https** address (`PUBLIC_BASE_URL`). Chat apps cannot reach `localhost`.
- For voice notes and pictures: `TRANSCRIBE_MODEL` and `VISION_MODEL` set (see `.env.example`).

## Telegram (about 5 minutes)

1. In Telegram, message **@BotFather**, send `/newbot`, and pick a name and a username ending in `bot`.
2. Put the token it gives you in the host's settings as `TELEGRAM_BOT_TOKEN`, and the username (without @) as `TELEGRAM_BOT_USERNAME`.
3. Make a secret: `openssl rand -hex 24`, and set it as `TELEGRAM_WEBHOOK_SECRET`.
4. Deploy, then run `bun run telegram:webhook` once, with the same variables set. It prints "Webhook set to …".
5. Send your bot "hi", then a claim.

## WhatsApp (Meta Cloud API, from an hour to a few days)

1. At developers.facebook.com, create an app of type **Business** and add the **WhatsApp** product.
2. Under WhatsApp > API Setup, note the **Phone number ID**. For the demo you can use Meta's test number and add up to 5 recipient phones.
3. Create a **permanent token**: Business Settings > System users > add one, give it the app with `whatsapp_business_messaging`, and generate a token. The 24-hour token on the API Setup page will stop working.
4. App settings > Basic: copy the **App secret**.
5. Set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_DISPLAY_NUMBER`, and a `WHATSAPP_VERIFY_TOKEN` you make up (16+ characters). Deploy.
6. WhatsApp > Configuration > Webhook: callback URL `https://<your site>/api/whatsapp`, verify token = your `WHATSAPP_VERIFY_TOKEN`. Verify, then subscribe to **messages**.
7. Message the number from an allowed phone.

A real (non-test) number needs Meta business verification, which can take days. Start that early if WhatsApp must be live for the demo.

## Security

- Telegram updates must carry the secret header; anything else gets a 404.
- WhatsApp bodies must carry Meta's `X-Hub-Signature-256` for the app secret; anything else gets a 401.
- Files are downloaded only from Telegram's or Meta's own hosts, capped in size, never stored, and identified by content.
- Replies are plain text with link previews off.
- Retried webhooks are recognised by message id and not checked twice. Only a hash of the id is kept, for one hour.
- Messages sent more than an hour ago are ignored, so an old signed webhook body cannot be replayed (Meta's signature has no timestamp).
- The WhatsApp verify token and the Telegram secret are compared in constant time. With a secret unset, the webhook answers 404.
- Each chat can send about 12 messages in a burst, then one every 5 seconds; messages over that get no reply. Checks have their own, tighter per-chat limit and the daily spend caps still apply.
- The bot token is never logged or printed. `bun run telegram:webhook` hides network errors because they would contain the token's URL.
- A report made from a chat holds the checked text (or transcript) like any other report, under the same retention. A chat user has no creator token, so cannot delete it from the chat.
