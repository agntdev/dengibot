# Finance Tracker Bot — Bot specification

**Archetype:** finance

**Voice:** professional and concise — write every user-facing message, button label, error, and empty state in this voice.

Telegram bot for quick personal finance logging with auto-suggested categories and Google Sheets sync. Users log incomes/expenses via natural messages (e.g. '-250 кофе'), get category suggestions, and view summaries. All entries are automatically appended to a shared Google Sheet.

> This is the complete contract for the bot. Implement EVERY entry point, flow, feature, integration, and edge case below. The completeness review checks the bot against this document after each build pass.

## Primary audience

- individual users
- Telegram-first finance trackers

## Success criteria

- Entries stored with auto-suggested categories
- Google Sheet sync works reliably
- Quick-add parsing accuracy >85%

## Entry points

Every feature must be reachable from the bot's command/button surface (button-first; only /start and /help are slash commands).

- **/start** (command, actor: user, command: /start) — Open main menu with quick-add instructions
- **/add** (command, actor: user, command: /add) — Open guided form for manual entry creation
- **/summary** (command, actor: user, command: /summary) — Show financial summary for last 7 days
- **Edit category** (button, actor: user, callback: entry:edit_category) — Correct category suggestion for last entry

## Flows

### Quick add
_Trigger:_ user message

1. Parse amount/sign from message
2. Detect category via NLP
3. Show category suggestion with correction button
4. Store entry with auto-suggested category

_Data touched:_ Entry

### Manual add
_Trigger:_ /add

1. Show form fields
2. Collect amount/type
3. Collect note/tags
4. Select category

_Data touched:_ Entry

### Summary view
_Trigger:_ /summary

1. Aggregate entries by tag/category
2. Show totals in user's currency

_Data touched:_ Entry

### Sheet sync
_Trigger:_ entry creation

1. Format entry as CSV row
2. Append to Google Sheet

_Data touched:_ Entry

## Owner-supplied settings

The OWNER provides these; they are collected in chat and injected into the environment at deploy. Read each one from the environment where it is used (`ctx.env.<KEY>` / `env.<KEY>` on Cloudflare Workers; `process.env.<KEY>` only as a Node/harness fallback — never the sole read). Do NOT invent your own way of learning the value, do NOT ask for it in a bot message, and do NOT hardcode a default.

- **GOOGLE_SHEET_ID** — Target Google Sheet for entry exports
  - may be UNSET at runtime: the bot must still start, and the feature needing GOOGLE_SHEET_ID must say so plainly instead of failing.
- **GOOGLE_CREDENTIALS** — Service account credentials for Sheets API
  - may be UNSET at runtime: the bot must still start, and the feature needing GOOGLE_CREDENTIALS must say so plainly instead of failing.

Your behavioral specs run WITHOUT these values, so no spec may depend on one.

## Data entities

Durable data (must survive a restart) uses the toolkit's persistent store, never in-memory maps.

An entity that merely NAMES an owner-supplied setting above (an admin chat, an API account) is not something to store or discover — read it from the environment.

- **Entry** _(retention: persistent)_ — User financial transaction
  - fields: date, amount, note, tags, category, location, entry_id
- **Category** _(retention: persistent)_ — Predefined expense/income categories with overrides
  - fields: name, user_overrides
- **User Profile** _(retention: persistent)_ — User preferences and metadata
  - fields: telegram_id, currency, timezone

## Integrations

- **Telegram** (required) — Bot API messaging
- **Google Sheets API** (required) — Entry storage and export
Call external APIs against their real contract (correct endpoints, ids, params); credentials from env. Do not fake responses.

## Owner controls

- Configure Google Sheet destination
- Manage base categories
- Set currency defaults

## Permissions & privacy

- Entries stored in Google Sheet with user consent
- Telegram ID used for preference storage
- No third-party data sharing

## Edge cases

- Ambiguous amount parsing (ask clarifying question)
- Google Sheets API rate limits
- Invalid category overrides

## Required tests

- End-to-end quick-add flow with category correction
- Sheet sync after 100 entries
- Currency formatting in summaries

## Assumptions

- User provides Google Sheet access
- Default currency is RUB
- No bank sync needed
