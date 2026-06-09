# Personal Finance Assistant

## Overview

Personal Finance Assistant is a full-stack AI finance MVP built for a Full Stack AI Engineer take-home assessment. It lets users authenticate, import transaction CSVs, review a finance dashboard, set category budgets, upload receipt images for extraction, detect recurring subscriptions, and ask an AI assistant natural-language questions about spending.

This project prioritizes the hard parts of the assessment: multi-user financial data isolation, AI task routing, large-context handling, cost-aware model usage, and graceful failure handling.

Instead of building a generic chatbot over raw transactions, the assistant uses deterministic database queries first and only asks the LLM to summarize compact results. This makes the system faster, cheaper, safer, and more scalable as user data grows.

## What Works

- Supabase signup and login.
- Server-side middleware protection for dashboard, transactions, upload, chat, voice, and budgets pages.
- CSV transaction import with PapaParse normalization, skipped-row reporting, and duplicate-looking row detection.
- Dashboard with current-month spending, spending by category, recent transactions, budget usage, and recurring subscription detection.
- Transactions table scoped to the authenticated user.
- Monthly category budgets with warning and exceeded states.
- Receipt image upload to Supabase Storage and OpenAI/Groq vision extraction fallback.
- Chat assistant with intent routing, deterministic data queries, compact Groq/OpenAI summarization, and query trace metadata.
- Dedicated voice assistant tab with browser voice input and local Supertonic voice output.
- Supabase schema with tables, indexes, profile trigger, and RLS policies.

## Architecture

```txt
User
-> Next.js 15 App Router UI
-> Supabase Auth
-> Server middleware / API routes
-> Supabase Postgres / Storage
-> AI router
-> Groq, with optional OpenAI fallback
```

Client components use Supabase Auth to obtain a session token. API routes validate that token before performing work. After authentication, server routes may use the Supabase service-role client, but every sensitive query is explicitly scoped to the authenticated user's `user.id`.

## AI Routing Strategy

The AI assistant is intentionally not a raw-data chatbot. It follows this flow:

1. Classify the user's intent locally.
2. Resolve dates, categories, and filters where practical.
3. Query Supabase/Postgres for compact aggregates or top-N facts.
4. Return simple exact answers immediately, or send compact facts to Groq with OpenAI as fallback.
5. Return a natural-language answer with trace metadata.

Supported intents:

```txt
spending_by_category
biggest_purchase
compare_periods
summary
cutback_suggestions
budget_status
recurring_charges
memory_statement
unknown
```

## Why Full Transaction History Is Not Sent To The LLM

A user may have years of financial data. Sending all rows to the model would be slow, expensive, privacy-sensitive, and eventually impossible due to context limits.

This app uses a route-and-query architecture:

1. Classify intent.
2. Resolve dates/categories.
3. Query Postgres for compact aggregates.
4. Send only the minimum required facts to the configured LLM provider.
5. Generate a natural-language answer.

This keeps simple questions fast and cheap while still allowing complex questions to use multi-step reasoning.

## Large Context Strategy

The app treats the database as the source of truth and uses deterministic queries to reduce data before calling the model. For example, "How much did I spend on groceries last month?" becomes a category/date aggregate, not a prompt containing every transaction.

The query trace shown in chat also makes this strategy visible to reviewers.

## Cost And Latency Strategy

- Most finance questions use local classification plus database queries.
- Simple finance answers use deterministic templates and skip the LLM.
- Groq receives small JSON fact objects instead of large transaction histories when the LLM is needed.
- `llama-3.1-8b-instant` is used first for fast plain-English summarization.
- If Groq is unavailable and `OPENAI_API_KEY` is configured, OpenAI is used as the LLM fallback.
- If both LLM providers are unavailable, deterministic facts are returned as a fallback.
- Optional Supertonic voice output runs locally, so spoken answers do not add another cloud AI hop.
- Receipt extraction is the highest-cost path because it uses vision, so it is isolated from normal finance questions.

## Security Model

- Supabase Auth handles identity.
- Protected pages are guarded by server-side middleware.
- API routes validate the authenticated user before performing work.
- The service-role key is only used server-side.
- Client-provided `user_id` values are ignored.
- All sensitive queries are explicitly scoped to the authenticated user.
- Supabase RLS policies restrict users to their own records.

## Database Schema

Run [supabase/schema.sql](supabase/schema.sql) in the Supabase SQL Editor.

Tables:

- `profiles`
- `transactions`
- `budgets`
- `chat_messages`
- `user_memories`
- `receipt_uploads`

Indexes:

- `transactions_user_date_idx`
- `transactions_user_category_idx`
- `budgets_user_category_idx`

RLS is enabled on all user-owned tables. Policies use `auth.uid()` so users can only access their own records.

## API Routes

- `GET /api/dashboard`: loads current-month dashboard data for the authenticated user.
- `GET /api/transactions`: lists the authenticated user's transactions.
- `POST /api/upload-csv`: parses and imports CSV rows, forcing `user_id` from the authenticated session.
- `POST /api/receipt`: uploads a receipt image, extracts expense details, and stores extraction metadata.
- `PUT /api/receipt`: saves an extracted receipt as a transaction for the authenticated user.
- `POST /api/chat`: routes a finance question, queries data, and returns an answer plus trace metadata.
- `POST /api/tts`: sends an assistant answer to a local Supertonic server and returns generated audio.
- `GET /api/budgets`: returns budget usage for the authenticated user.
- `POST /api/budgets`: upserts a category budget, forcing `user_id` from the authenticated session.

## Query Trace

Each assistant answer includes an optional trace showing:

- Intent classification
- Data source used
- Date range
- Filters
- Rows scanned
- Whether raw transactions were sent to the LLM

This makes the assistant explainable and demonstrates that the system uses deterministic database queries before model calls.

Example:

```json
{
  "intent": "spending_by_category",
  "dataSource": "transactions",
  "dateRange": {
    "start": "2026-05-01",
    "end": "2026-05-31"
  },
  "filters": {
    "category": "groceries"
  },
  "rowsScanned": 42,
  "llmInputPolicy": "aggregate_only",
  "rawTransactionsSentToLLM": false
}
```

## CSV Import Handling

CSV rows are normalized into:

```ts
{
  date: string;
  merchant: string;
  amount: number;
  category: string;
  source: "csv";
  raw: Record<string, unknown>;
}
```

The importer handles missing dates, missing merchants, invalid amounts, missing categories, odd date formats where practical, invalid CSV files, and duplicate-looking rows within an import.

## Receipt Extraction

Receipt images are uploaded to a Supabase Storage bucket named `receipts`. The image URL is sent to OpenAI vision for extraction, with Groq used as a fallback when `GROQ_API_KEY` and a vision-capable `GROQ_VISION_MODEL` are configured:

```ts
{
  merchant: string | null;
  date: string | null;
  total: number | null;
  category: string | null;
  confidence: number;
}
```

The user reviews extracted data before saving it as a transaction. If extraction fails or fields are incomplete, the app returns useful errors and avoids silently saving bad data.

## Voice Output

Assistant answers can be read aloud with Supertonic while Groq remains the reasoning provider. Start the local Supertonic HTTP server before using the speaker button in chat:

```bash
pip install "supertonic[serve]"
supertonic serve --host 127.0.0.1 --port 7788
```

The app calls Supertonic's OpenAI-compatible `/v1/audio/speech` endpoint through `POST /api/tts`, so the browser never needs direct access to the local TTS server.

Voice output timing is logged on the server as `[tts timing]`. Supertonic returns a complete WAV after synthesis, so playback starts after the audio file is generated instead of streaming from the first token.

## Budget Tracking

Budgets are stored by user and category. Current-month transaction totals are compared against each category's monthly limit.

- Below 80%: normal
- 80% to 99%: warning
- 100% or more: exceeded

## Recurring Subscription Detection

Recurring charges are detected heuristically by grouping similar merchants and amounts with repeated monthly cadence. This is deliberately simple for the MVP but makes subscription detection visible on the dashboard and in chat.

## Edge Cases Handled

- Empty transaction history.
- Invalid CSV files and invalid rows.
- Duplicate-looking imported rows.
- Missing categories.
- Ambiguous or unsupported finance questions.
- No matching spending data.
- Budget category with no matching transactions.
- Receipt extraction failure or incomplete extraction.
- OpenAI API failure fallback.
- Missing or invalid Supabase sessions.
- Authenticated-user scoping for all sensitive API work.

## Trade-offs And Limitations

- No Plaid or real bank API integration.
- Merchant web lookup is stubbed.
- Receipt image URLs are simplified for the MVP.
- Anomaly detection is basic.
- Recurring subscriptions use heuristics.
- Categorization is basic.
- No background jobs yet.
- No production observability yet.

## What Was Intentionally Simplified

- CSV and receipt processing run inside request/response routes.
- Receipt storage uses public URLs for vision extraction in the MVP.
- The memory system only stores simple preference statements.
- Category matching uses basic text matching.
- Chat classification is rule-based to keep the routing explainable.
- Tests are not yet included; verification relies on linting, type-checking, and production build.

## Future Production Improvements

- Add Plaid or bank API integration.
- Move CSV and receipt processing to background jobs.
- Add queue-based AI workflows.
- Add merchant enrichment.
- Add stronger anomaly detection.
- Add audit logs.
- Add rate limiting.
- Add OpenTelemetry/logging.
- Add encrypted storage for sensitive finance metadata.
- Add signed URLs for receipt images.

## Setup Instructions

1. Clone the repo.
2. Install dependencies.

```bash
npm install
```

3. Create `.env.local`.

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
GROQ_API_KEY=
GROQ_MODEL=llama-3.1-8b-instant
GROQ_VISION_MODEL=
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
OPENAI_VISION_MODEL=gpt-4o-mini
LLM_TIMEOUT_MS=8000
SUPERTONIC_BASE_URL=http://127.0.0.1:7788
SUPERTONIC_MODEL=supertonic-3
SUPERTONIC_VOICE=M1
SUPERTONIC_RESPONSE_FORMAT=wav
SUPERTONIC_SPEED=1.08
SUPERTONIC_LANG=en
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

4. Run the Supabase schema from [supabase/schema.sql](supabase/schema.sql).
5. Create a Supabase Storage bucket named `receipts`.
6. Start the app.

```bash
npm run dev
```

7. Open:

```txt
http://localhost:3000
```

## Environment Variables

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
GROQ_API_KEY=
GROQ_MODEL=llama-3.1-8b-instant
GROQ_VISION_MODEL=
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
OPENAI_VISION_MODEL=gpt-4o-mini
LLM_TIMEOUT_MS=8000
SUPERTONIC_BASE_URL=http://127.0.0.1:7788
SUPERTONIC_MODEL=supertonic-3
SUPERTONIC_VOICE=M1
SUPERTONIC_RESPONSE_FORMAT=wav
SUPERTONIC_SPEED=1.08
SUPERTONIC_LANG=en
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Never expose `SUPABASE_SERVICE_ROLE_KEY` in client components, browser logs, screenshots, or committed files.

## Sample Data

Sample files are included under [sample-data](sample-data):

- [transactions.csv](sample-data/transactions.csv): valid transactions across May and June 2026.
- [bad-transactions.csv](sample-data/bad-transactions.csv): invalid and duplicate-looking rows for importer testing.
- [receipt-example-notes.md](sample-data/receipt-example-notes.md): notes for receipt upload testing.

## Verification

The project should pass:

```bash
npm run lint
npm run type-check
npm run build
```
