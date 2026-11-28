# Glowleaf Creator Outreach

Upload a creator roster (Excel). The app invites every creator, handles replies inside the pre-approved fee range, escalates everything else to the brand manager, and sends **one** summary email.

**Outcome:** campaign lock time ~9 days → ≤ 2 hours; deals above the approved rate ~25% → 0.

![Component Map](docs/Glowleaf_Component_Map.png)

**Core principle:** AI reads replies. Code decides. Templates speak. People decide everything outside the approved fee range.

## The case in short

- **Nine Checks:** problem real, workflow repeated, outputs valuable, impact measurable, ROI fine → YES. Input available and judgment protected → SPLIT.
- **The Cut:** the system never judges audience claims or rival offers (the ceiling is `max_fee`), and never negotiates exclusivity, ad usage or other terms (it escalates).
- **Five decisions:** (1) every invitation final + one summary within 2 h, zero deals above `max_fee`; (2) baseline 9 days / 25% over-rate; (3) manager sets fee ranges before upload and decides escalations only; (4) every email, classification and decision is logged; (5) kill criterion: any fee above max, any email after opt-out/NO_RESPONSE, any email from a rejected file, or agreeing/refusing an out-of-brief term.

## Architecture

Next.js (App Router, TS) on Vercel · **Neon Postgres** (`@neondatabase/serverless`, `DATABASE_URL`) · Gemini Flash (classifies replies only) · Resend (send + inbound) · SheetJS · Zod · Vitest.

```
upload → lib/roster.ts (parse+validate, all errors) → campaign + INVITE emails
reply  → lib/engine/process.ts → classify.ts (Gemini | rule fallback) → guards.ts → decide.ts (pure) → templates → send.ts
timers → lib/engine/tick.ts (reminder, NO_RESPONSE, 2-h deadline, one summary)
```

Neon replaces Supabase from the original brief: plain SQL migrations in `migrations/`, no auth, server-side access only, and the scheduler is an external caller (see below) instead of `pg_cron`.

## Rules (decide.ts)

| # | Condition | Result | Email |
|---|---|---|---|
| R1 | opt-out | DECLINED, do-not-contact | none, ever |
| R2 | extra request (exclusivity, ads, other terms) | ESCALATED | HOLDING to creator + `ESCALATION [INV-xxx]` to manager |
| R3 | declines | DECLINED | none |
| R4 | yes with no fee, or fee = current offer | CONFIRMED at current offer | CONFIRM |
| R5 | fee ≤ max | CONFIRMED at that fee | CONFIRM |
| R6 | fee > max, counter unused | stay open at max (once) | COUNTER_MAX |
| R7 | fee > max, counter used | DECLINED | POLITE_NO |
| R8 | wants more (no number), counter used | DECLINED | POLITE_NO |
| R9 | unclear / question / wants more, clarification unused | stay open (once) | CLARIFY |
| R10 | same, clarification used | DECLINED | none |

Invariants (tested, incl. 1,000 random sequences): `agreed_fee ≤ max_fee`; ≤ 1 COUNTER_MAX / CLARIFY / REMINDER; no creator email after opt-out or NO_RESPONSE (also enforced inside `lib/email/send.ts`).

## API

All JSON except `/summary` (text/plain). CORS `*`. Handlers are wrapped so errors are JSON (400 bad input, 422 rejected file, 404, 500 with a `ref`).

```bash
curl $BASE/api/health
curl -F file=@fixtures/sample_4_invites.xlsx $BASE/api/upload            # 201 or 422
curl $BASE/api/campaigns/$ID                                             # state + summary_lines
curl -X POST $BASE/api/replies -H 'content-type: application/json' \
  -d '{"invite_id":"INV-001","body":"I can do it for 12000","campaign_id":"'$ID'"}'
curl -X POST $BASE/api/campaigns/$ID/advance                             # demo: fast-forward timers
curl $BASE/api/campaigns/$ID/summary                                     # exact summary lines
curl $BASE/api/campaigns/$ID/emails ; curl $BASE/api/campaigns/$ID/events
curl -H "Authorization: Bearer $CRON_SECRET" $BASE/api/cron/tick
```

Also: `GET /api/template`, `GET /api/sample`, `GET /api/campaigns`, `POST /api/webhooks/resend`.

## Run locally

```bash
npm install
cp .env.example .env.local        # set DATABASE_URL (Neon) to use Neon; leave empty for a local PGlite DB in ./.pglite
npm run migrate                   # applies migrations/*.sql
npm run dev
npm test                          # unit + in-memory integration tests
npm run e2e -- http://localhost:3000
npm run fixtures                  # regenerate fixtures/*.xlsx
```

The app boots with only `DATABASE_URL` set: no `RESEND_API_KEY` forces `EMAIL_MODE=log`, no `GEMINI_API_KEY` uses the rule-based fallback classifier.

## Environment variables

See `.env.example`. `DATABASE_URL` (Neon), `NEXT_PUBLIC_APP_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM`, `INBOUND_DOMAIN`, `EMAIL_MODE` (live | redirect | log), `EMAIL_REDIRECT_TO`, `CRON_SECRET`, `REMINDER_AFTER_MIN` (30), `NO_RESPONSE_AFTER_MIN` (30), `CAMPAIGN_DEADLINE_MIN` (110).

## Scheduler

Timers run from `GET|POST /api/cron/tick` (needs `Authorization: Bearer $CRON_SECRET` or `?key=`). Three callers keep it timely: a lazy tick on every campaign read, a daily Vercel cron (`vercel.json`, backup), and an every-minute external ping. Neon has no bundled scheduler call, so use one of:

- Neon `pg_cron` + `pg_net` (if enabled on your project):
  ```sql
  select cron.schedule('glowleaf-tick', '* * * * *', $$
    select net.http_post(url := 'https://<APP>/api/cron/tick',
      headers := jsonb_build_object('Authorization','Bearer <CRON_SECRET>','Content-Type','application/json'),
      body := '{}'::jsonb) $$);
  ```
- or any free pinger (cron-job.org, GitHub Actions schedule) hitting the same URL every minute.

## Resend inbound

1. Create a receiving address `reply+<anything>@<id>.resend.app` and set `INBOUND_DOMAIN=<id>.resend.app`.
2. Add a webhook to `https://<APP>/api/webhooks/resend` for `email.received`; put its signing secret in `RESEND_WEBHOOK_SECRET`.
3. The webhook carries metadata only; the app fetches the body with `resend.emails.receiving.get(id)` and verifies signatures with `resend.webhooks.verify`.

Without a verified domain Resend only delivers to the account owner's address. Use `EMAIL_MODE=redirect` + `EMAIL_REDIRECT_TO` for demos. The outbox and API are the source of truth either way.

## Assumptions

- “I'll do it for 12000” (max 14000) is a clear yes → CONFIRMED 12000. A fee below standard is confirmed at that fee.
- Accepting but adding exclusivity/ad-use/other terms → ESCALATED. Opt-out beats everything, including an acceptance in the same message.
- Questions about details already in the brief → CLARIFY (restates them). A question that mentions a fee is not a commitment.
- Escalated invitations count as dealt with in the summary; fee shows `-`.
- Replies after an invitation is final are stored (`ignored_reason = invitation_final`), never answered; an opt-out in one still blocks future email.
- Wrong file type or unreadable workbook → `400` and no campaign. Any roster problem (including > 5 MB) → `422`, campaign saved as `REJECTED`, nothing to creators.
- File-error subject: `[INV-a, INV-b, INV-c, +N] Roster file rejected — nothing was sent to creators`; `[ROSTER]` when no invite is involved. Fees in the summary are bare integers; in bodies `₹12,000`.
- Dates: ISO, Excel date/serial, `DD/MM/YYYY` or `15 Dec 2026` are normalised to `YYYY-MM-DD`; anything else is kept as written with a warning.
- A reply that quotes only a fee together with several other amounts is UNCLEAR unless the others are audience numbers or rival offers.
- Max 500 invitations (`TOO_MANY_INVITATIONS`, added to the §4 list).

## Known limits

- RLS is enabled with no policies, but Neon has no anon role; access control is simply that only the server holds `DATABASE_URL`.
- Resend calls are paced ≥ 600 ms per instance, not globally.
- If every summary send fails, the campaign reopens and the next tick retries; a partial failure is logged in the outbox but not retried.
- No manager decision workflow for escalations by design: she replies to the creator herself.
