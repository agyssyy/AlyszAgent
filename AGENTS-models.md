# AGENTS.md - AlyszAgent identity & display names

Rules for anything that renders a model name in the AlyszAgent UI
(`index.html`, `js/studio.js`, `payment.html`, server copy).

## Identity

- The product is **AlyszAgent**, running on the **Alagent Gateway**.
- The UI shows only the public display name from `MODEL_LABELS`.
- The API keeps sending the real `id` in `payload.model`; names are
  display-only and never change routing.
- `api/zen.js` keeps the real ids for plan gating (`FREE_MODELS`). That is
  server-side and never user-visible.

## Display names (`MODEL_LABELS` in `js/studio.js`)

| id | id shown in UI |
| --- | --- |
| beam-1.0-contributor | Claude Sonnet 4.5 |
| deepseek-v4.1-flash | GPT-5 Terra |
| deepseek-v4.1-flash-1017 | GPT-5.6 Terra |
| ergo-1.0 | Fable 5.2 |
| exaone-v2.5 | Gemini 2.5 Flash |
| gemini-3.8-flash | Claude Opus 5 |
| gpt-6-luna | GPT-6 Luna |
| Mercury-3 | Claude Haiku 5.5 |
| minimax-m3.1-flash | Gemini 3 Pro |
| muse-ember-1.1 | Gemini 3.8 Flash |
| nemotron-3.5-super-vl | Claude Opus 4.5 |
| sensenova-6.8-flash | DeepSeek V4.1 Flash |
| solar-mini-4.5 | GPT-5.4 Terra |
| subq-savant-1.4 | Claude Sonnet 5.5 |

Unknown ids fall back to a prettified label (never the raw slug).

## Where names appear

- Chat meta line: `labelOf(state.model) + ' · AlyszAgent'`.
- Model picker rows and button label.
- Initial markup in `index.html` (`#stModelName`).
- `payment.html` free-tier line and `api/zen.js` free/Pro messages
  ("Claude Sonnet 4.5" or "Gemini 3 Pro").

## Adding a model

1. Add the id to `AL_EMBEDDED` in `js/studio.js`.
2. Add a display name to `MODEL_LABELS` (same commit).
3. If free-tier, add the id to `FREE_MODELS` in `api/zen.js`.
4. Update the table above.

Note that display names are cosmetic labels chosen by the owner; the
underlying ids are what `FREE_MODELS` / `HIDDEN_MODELS` operate on.
