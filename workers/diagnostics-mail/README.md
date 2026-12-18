# Diagnostics mail Worker

Receives the studio's **Send to support** request and emails the diagnostic bundle (as a JSON attachment) to `help@project6581.com` through Cloudflare Email Sending.

## One-time setup

1. Email Routing forwards `help@project6581.com` to Edward's inbox (done in Cloudflare → Email → Email Routing).
2. Turn on Email Sending for `project6581.com` (Cloudflare → Email → Email Sending, or `npx wrangler email sending enable project6581.com`). The sender is `diagnostics@project6581.com`.
3. From this folder: `npx wrangler deploy`. The `routes` entry serves it at `https://diagnostics.project6581.com`, which is the endpoint in `src/diagnostics-mail.js`.

## Request

`POST /` with JSON `{"message": string, "replyTo"?: string, "bundle": string}` from `https://funkatron.github.io`. `bundle` is the JSON text of the diagnostic bundle.

| Status | `error` | Meaning |
| --- | --- | --- |
| 200 | none | Sent; `messageId` returned |
| 400 | `message-required`, `message-too-long`, `bundle-required`, `bundle-not-json`, `reply-address-invalid`, `bad-request` | Request rejected |
| 403 | `origin-not-allowed` | Not called from the studio's origin |
| 413 | `bundle-too-large` | Bundle over 4 MiB |
| 429 | `rate-limited` | More than 3 sends a minute from one IP address |
| 502 | `send-failed` | Email Sending refused the message |

## Limits and privacy

- The recipient is fixed in code and in the `send_email` binding; a request cannot change it.
- The worker logs only the error code of a failed send, never the message or bundle.
- The bundle can include the browser's user agent, device details and the studio's saved settings. The dialog says so before anything is sent.
