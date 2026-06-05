# Personal Finance Assistant

## Overview

Personal Finance Assistant is a production-quality MVP for a take-home assessment. It is a Next.js 15 App Router application where users can authenticate with Supabase, import transactions from CSV, upload receipt images, set monthly budgets, detect recurring subscriptions, and ask an AI assistant plain-English questions about spending.

## Features Completed

- Supabase sign up and sign in pages.
- Auth-protected dashboard, transactions, upload, chat, and budgets routes.
- CSV import with Papa Parse, normalization, invalid row reporting, and duplicate-looking row skips.
- Finance dashboard with monthly spend, category chart, recent transactions, budget usage, and recurring charge detection.
- AI chat with intent classification and deterministic database aggregation before OpenAI summarization.
- Receipt image upload to Supabase Storage plus OpenAI vision extraction.
- Monthly category budgets with 80% warning and 100% exceeded states.
- SQL schema with indexes, profile trigger, and Row Level Security policies.

## Architecture

```txt
User -> Next.js UI -> Supabase Auth -> API Routes -> Supabase Postgres/Storage -> AI Router -> OpenAI
```

Client pages use Supabase Auth for sessions and send the bearer token to API routes. API routes verify the user, query only that user's data, and use a server-only Supabase service role key. The service role key is never exposed to client components.

## AI Routing Strategy

Raw transaction history is not sent to the LLM. Chat uses this flow:

1. Classify the user intent locally.
2. Resolve dates and categories where practical.
3. Query Postgres deterministically for aggregates or top-N facts.
4. Send only compact results to OpenAI.
5. Return a concise natural-language answer.

Supported intents include spending by category, biggest purchase, compare periods, summary, cutback suggestions, budget status, recurring charges, simple memory statements, and unknown fallback.

## Large Context Strategy

The app avoids large-context prompts by summarizing data in SQL first. For example, "How much did I spend on groceries last month?" becomes a filtered category/date aggregate, not a prompt containing every transaction.

## Cost and Latency Strategy

Most finance questions send a small JSON facts object to `gpt-4o-mini`. If `OPENAI_API_KEY` is missing or the OpenAI call fails, the app still returns deterministic facts in a readable fallback. Receipt extraction uses OpenAI vision and is the highest-cost path.

## Database Schema

Run [supabase/schema.sql](supabase/schema.sql) in Supabase SQL Editor. It creates:

- `profiles`
- `transactions`
- `budgets`
- `chat_messages`
- `user_memories`
- `receipt_uploads`

It also adds:

- `transactions_user_date_idx`
- `transactions_user_category_idx`
- `budgets_user_category_idx`
- RLS policies so users can only read/write their own rows
- A trigger to create/update a profile on signup

Create a Supabase Storage bucket named `receipts`. This MVP uses public URLs for vision extraction; a production version should use signed URLs and stricter storage policies.

## Edge Cases Handled

- Empty transaction history returns useful empty states and chat guidance.
- Invalid CSV rows are skipped with row-level errors.
- Duplicate-looking rows are skipped within an import.
- Missing categories are normalized to `Uncategorized`.
- Ambiguous chat questions return capability guidance.
- No matching finance data returns honest "not found" answers.
- Budget categories with no transactions show 0% usage.
- OpenAI errors fall back to deterministic facts or extraction failure objects.
- Missing/invalid auth sessions return API errors and protected pages redirect to login.

## Trade-offs and Limitations

- Authentication is handled by Supabase.
- Raw transaction history is not sent to the LLM.
- Finance questions are answered through database aggregation plus AI summarization.
- Receipt extraction uses OpenAI vision.
- Merchant web lookup is intentionally stubbed.
- Anomaly detection is simplified and currently stubbed.
- Recurring detection is heuristic-based.
- Client-side route protection is used for the MVP; production should add middleware.
- Production would use background jobs, stronger categorization, queues, observability, rate limits, signed receipt URLs, and bank API integration.

## What Was Stubbed or Simplified

- Merchant enrichment and web lookup.
- Advanced memory application.
- Anomaly detection.
- Bank connections such as Plaid.
- Background processing for receipt extraction.

## Future Improvements

- Add middleware for server-side protected route redirects.
- Add transaction editing and deletion.
- Add bank API integration.
- Improve category normalization with rules or embeddings.
- Add signed storage URLs and private receipt buckets.
- Add tests, observability, rate limiting, and background jobs.

## Setup Instructions

1. Install dependencies:

```bash
npm install
```

2. Copy environment values:

```bash
cp .env.example .env.local
```

3. Fill in Supabase and OpenAI keys.

4. Run [supabase/schema.sql](supabase/schema.sql) in Supabase SQL Editor.

5. Create a public Supabase Storage bucket named `receipts`.

6. Start the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Environment Variables

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Never expose `SUPABASE_SERVICE_ROLE_KEY` to client components.

## Sample CSV

```csv
date,merchant,amount,category
2026-05-01,Whole Foods,83.21,Groceries
2026-05-02,Netflix,15.99,Subscriptions
2026-05-08,Shell,42.10,Transport
```
