# AGENTS.md - AlyszAgent identity & display names

Rules for anything that renders a model name in the AlyszAgent UI
(`index.html`, `js/studio.js`, `js/hero.js`, `payment.html`, docs).

## Identity

- The product is **AlyszAgent**, running on the **Alagent Gateway**.
- The UI never shows a raw model slug (`deepseek-v4.1-flash-1017`,
  `gpt-6-luna`, `ergo-1.0`, ...). Only display names from `MODEL_LABELS`.
- The API request still sends the real id in `payload.model`; labels are
  display-only and must never change routing.
- `api/zen.js` keeps the real ids for plan gating (`FREE_MODELS`,
  `HIDDEN_MODELS`). That is server-side and never user-visible.

## Display names (`MODEL_LABELS` in `js/studio.js`)

| id | display |
| --- | --- |
| beam-1.0-contributor | Beam 1.0 |
| deepseek-v4.1-flash | Alysz Flash |
| deepseek-v4.1-flash-1017 | Alysz Flash Pro |
| ergo-1.0 | Fable 5.2 |
| gemini-3.8-flash | Gemini 3.8 Flash |
| gpt-6-luna | GPT-6 Luna |
| Mercury-3 | Mercury 3 |
| minimax-m3.1-flash | MiniMax 3.1 Flash |
| nemotron-3.5-super-vl | Nemotron 3.5 Super VL |
| subq-savant-1.4 | SubQ Savant 1.4 |

Unknown ids fall back to a prettified label (`wibble-2.0-beta` -> `Wibble-2.0 Beta`),
never the raw slug.

## Where names appear

- Chat meta line under each bot bubble: `labelOf(state.model) + ' · AlyszAgent'`.
- Model picker rows and the button label: `labelOf(...)`.
- Initial markup in `index.html` (`#stModelName`): a display name, not a slug.
- Error cards should point to display names ("Beam 1.0", "MiniMax 3.1 Flash").

## Adding a model

1. Add the id to `AL_EMBEDDED` in `js/studio.js`.
2. Add a display name to `MODEL_LABELS` (the same commit).
3. If it is free-tier, add the id to `FREE_MODELS` in `api/zen.js`.
4. Update the table above.
