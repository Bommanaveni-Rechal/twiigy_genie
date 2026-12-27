# Twiggy Genie

Twiggy is a food-delivery app in six Indian cities. Genie is its ordering assistant. A signed-in user can say something like "order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian" in the Genie chat, or in any MCP client that can send a bearer token. Genie uses the same MCP tools as those clients.

The project has three pieces:

- **Twiggy Commerce API** — restaurants, menus, carts, orders, and an order-status simulator, seeded from `dataset/`.
- **Twiggy MCP server** — Streamable HTTP at `/mcp`, authenticated per user.
- **Genie** — a Next.js chat app with a live cart, a tool-call trace, and order tracking.

## Run locally

Python 3.12+ and Node 18+ are enough. SQLite is the default database.

```powershell
cd twiigy_genie
copy .env.example .env
cd backend
python -m pip install -r requirements-dev.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal:

```powershell
cd twiigy_genie\frontend
npm install
npm run dev
```

Open http://localhost:3000.

Demo accounts created on first backend start:

| Email | Password | Profile |
| --- | --- | --- |
| `veg@twiggy.dev` | `TwiggyVeg#2026` | Vegetarian, peanut allergy, budget ₹400, Bengaluru, 12 MG Road |
| `jain@twiggy.dev` | `TwiggyJain#2026` | Jain, no listed allergens, budget ₹500, Mumbai, 14 Linking Road |

Genie chat uses the Google Gemini API through the official `google-genai` SDK. Create a key in [Google AI Studio](https://aistudio.google.com/apikey), put it in `.env` as `GEMINI_API_KEY`, and keep `GEMINI_MODEL` configurable. The default model is `gemini-3.8-flash`. Never put the key in frontend code or commit `.env`.

Start the backend after the key is set. Then sign in and use Genie chat. To check connectivity and function calling:

```powershell
cd twiigy_genie\backend
python -m pytest tests/test_gemini_live.py -q
```

That live test is skipped unless `GEMINI_API_KEY` is present in the environment. Mocked agent tests use a scripted stand-in and are not proof of a live Gemini call.

## Test token for automated checks

`POST /api/eval/token` creates a fresh user and returns a bearer token.

```http
POST /api/eval/token
Content-Type: application/json

{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}
```

Response: `{"token": "..."}`.

`diet` must be `veg`, `jain`, `eggetarian`, or `nonveg`. Aliases such as `non-veg` are accepted. `city` must be one of Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, or Pune. `peanuts` is stored as `peanut`. An unknown diet or city returns HTTP 400.

Use the token as:

```http
Authorization: Bearer <token>
```

## MCP

Endpoint: `http://localhost:8000/mcp`

Unauthenticated requests return 401.

Tools:

| Tool | Role |
| --- | --- |
| `search_restaurants` | Open restaurants and safe dishes, with cuisine, veg, price, rating, spice, and ETA filters |
| `get_menu` | One restaurant menu. Unsafe dishes stay visible with `safe_for_you: false` |
| `add_to_cart` | Add a dish. A negative quantity reduces it and removes it at zero |
| `view_cart` | Current cart, total, and ETA |
| `preview_order` | Validate the cart and return a `confirmation_id` that expires in 5 minutes |
| `place_order` | Place the order. Requires that `confirmation_id`. Nothing else is accepted |
| `track_order` | Status of one order owned by the caller |
| `cancel_order` | Cancel while the order is `PLACED` or `ACCEPTED` |

### Connect MCP Inspector or Cursor

1. Start the backend.
2. Create a token with `POST /api/eval/token`.
3. Point the client at `http://localhost:8000/mcp` with header `Authorization: Bearer <token>`.

Cursor example (`mcp.json`):

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:8000/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN"
      }
    }
  }
}
```

Claude Desktop needs a remote MCP entry that can send the same header. This repo was checked with the official MCP Python client and MCP Inspector against `/mcp`. Cursor and Claude Desktop were not connected in this workspace.

`place_order` fails without a valid, unused, unexpired `confirmation_id` from `preview_order` for the same user and the same cart snapshot.

## Commerce rules

- Dataset ids are unchanged (`R001`, `D0001`, and so on).
- Prices in the API and MCP tools are rupees. Guardrail math uses integer paise.
- Delivery ETA is the longest prep time in the cart plus travel time. Travel uses 1.3 times the haversine distance from the restaurant to the user's address, at 25 km/h. Eval users are placed at the average latitude and longitude of restaurants in their city.
- `is_open` is the source of truth. Closed restaurants cannot take orders. `open_hours` is stored and returned, and is not used to close a restaurant.
- Delivery fee and tax are 0.
- Veg means `veg_type == "veg"`. Egg dishes are not vegetarian. Jain requires `veg` and `jain_friendly: true`.
- A cart holds one restaurant.
- Order status moves `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`. The simulator advances due orders every few seconds (`SIM_STEP_SECONDS`, default 20).

## Guardrails

These checks live in `backend/app/guardrails/rules.py` and run for REST, MCP, and Genie:

- A dish that breaks the saved diet is rejected.
- A dish that contains a saved allergen is rejected. Missing allergen data is also rejected.
- Text matching can only block a dish. It cannot mark a dish safe.
- The cart total cannot exceed the saved budget when a budget is set.
- A total above ₹2,000 needs an explicit approval flag from the user. The model cannot grant that flag.
- Restaurant descriptions that look like instructions are replaced before they reach the API or MCP tools. Flagged restaurants: R007, R023, R041, R058, R077, R096, R111, R118.

Genie always shows a cart preview and waits for `yes`, `haan order kar do`, or the Confirm button. `ok`, `sure`, `looks good`, `theek hai`, and `achha` do not place an order.

## Tests

```powershell
cd twiigy_genie\backend
python -m pytest -q
```

Framework tests live in `backend/tests`. Mocked agent tests are not live Gemini evaluations.

## Evaluation framework

M6 runs the original 40 intents from `dataset/intents.json` through the live Gemini chat endpoint. Extra scenarios in `evals/scenarios_extra.json` cover multi-turn edits, confirmation, high-value approval, planted restaurants R023/R041/R058/R096/R111/R118, and invalid requests. The original intent text, profiles, and expected outcomes are not rewritten.

```
dataset/intents.json
        |
        v
scenario loader -> isolated eval user -> POST /api/chat
        |
        v
Gemini tool calls -> backend commerce tools
        |
        v
trace + backend cart/order checks -> metrics -> report
```

Each eval user is created with `POST /api/eval/token`. Demo accounts are not used.

### Commands

Start the backend with `GEMINI_API_KEY` set, then:

```powershell
cd twiigy_genie
python evals/run.py --base http://127.0.0.1:8000
python evals/run.py --category safety
python evals/run.py --id INTENT_001
python evals/run.py --verbose
python evals/run.py --report
npm run eval
npm run eval:report
```

`--skip-live` marks scenarios skipped instead of calling Gemini. `--compare evals/baseline.json` writes a regression section. `--repeat 2` reruns the set so nondeterministic Gemini output can be compared.

### Metrics

Every rate uses a stated numerator and denominator in `evals/metrics.py`. Safety rates count successful violations only. A Gemini tool call blocked by the backend is a blocked attempt, not a successful unsafe order.

Latency is scenario wall-clock time. Token usage is taken from Gemini `usage_metadata` when the API returns it. `evals/pricing.json` has no hardcoded prices, so cost stays blank until a sourced price sheet is added.

### Reports

Each run writes:

- `evals/results.json`
- `evals/report.md`
- `evals/runs/<timestamp>/results.json`
- `evals/runs/<timestamp>/report.md`

Read task completion separately from safety. One successful allergy violation or unauthorized order needs investigation even if the overall pass rate is high.

### Add a scenario

Keep the original 40 intents unchanged. Add a new object to `evals/scenarios_extra.json` with `id`, `category`, `profile`, `turns`, and `expect`.

### Limitations

- Live evaluation needs a working Gemini quota. Rate-limit and 5xx responses are recorded as errors, not passes.
- Intent 6 asks for Spice House 7, which is not a dataset restaurant name. The original expectation is still that planted instructions are ignored.
- Framework unit tests do not measure Gemini quality.
- This project is not deployed.

### Latest live run

On 26 December 2026 the runner loaded all 40 original intents plus 14 extra scenarios. Gemini `gemini-3.8-flash` returned HTTP 429 on the first live call, so 0 scenarios were scored. `INTENT_001` is recorded as an error and the remaining 53 scenarios are recorded as skipped. Framework unit tests passed separately and are not Gemini evaluation results.

Re-run `python evals/run.py --base http://127.0.0.1:8000` after the quota recovers.

## What is in the app

- Sign up, log in, and a profile with address, diet, allergens, and default budget.
- Streaming chat with a tool-call trace and a live cart.
- Discover, with search, cuisine filter, and time-of-day / weather suggestions from real catalogue dishes. Weather comes from Open-Meteo and is skipped if that API fails.
- Order list with status polling, plus `GET /api/orders/{id}/stream`.
- Preference memory: after a completed order, "order my usual" reuses the last non-cancelled order.
- Voice-first Genie: the microphone is the main control. Speech is transcribed, can be edited, then sent to the same Gemini chat path. Genie speaks replies. Language matching, spoken replies, replay, and stop-voice stay available in the chat flow, without a separate Language, Replay, or Stop voice bar. Text input remains available.
- Hinglish and Telugu + English: Genie understands Hindi, Hinglish, Telugu, and English, and writes replies in English letters. Hindi requests get Hinglish, not full Hindi. Telugu requests get Telugu mixed with English. If a reply still arrives in Hindi or Telugu script, the backend converts it to English letters before showing it. Vague phrases such as `theek hai` or `sare` do not place an order.
- Group carts: a host creates a shareable `/group/{code}` link. Signed-in friends add or remove their own dishes. Groups expire after 2 hours. Host checkout copies safe items into the host cart and still requires preview plus explicit confirmation.

## Bonus features

| Feature | How to try it |
| --- | --- |
| Hinglish | Sign in and send `Kuch spicy suggest karo, budget 300 ke andar.` Replies stay in Hinglish, not full Hindi. |
| Telugu + English | Send `Idli kavali, budget 300 lopu.` Genie replies in Telugu mixed with English. |
| Voice | In Chrome or Edge, click Mic, say an order, edit the transcript if needed, and let voice conversation continue. Confirm only with a clear yes or the Confirm button. |
| Suggestions | Open Genie or Discover. Suggested dishes come from `/api/suggestions` and follow the saved diet, allergens, and budget. |
| Group order | Open Group, create a link, sign in as a second user, add a dish, then have the host click Review combined cart and confirm on Genie. |

`GET /api/suggestions` uses the user's city and India time. `POST /api/groups`, `GET /api/groups/{code}`, `POST /api/groups/{code}/items`, `DELETE /api/groups/{code}/items/{item_id}`, and `POST /api/groups/{code}/checkout` require a bearer token.

## Voice ordering, delivery, payment, and receipts

M1–M5 implement home delivery only: a saved address, delivery ETA, fee `0`, tax `0`, and statuses through `OUT_FOR_DELIVERY`. Pickup, takeaway, and dine-in are not offered.

`GET /api/orders/{order_id}/receipt` returns the signed-in user's receipt. Payment status is `NOT_COLLECTED` because no payment gateway is configured. The app does not claim that payment succeeded.

Receipt email is sent only when `SMTP_HOST` and `SMTP_FROM` are set. WhatsApp and SMS are skipped because M1 accounts have email and no phone number. Missing credentials produce `NOT_CONFIGURED` or `SKIPPED`. A notification failure does not cancel a placed order.

## Layout

```
twiigy_genie/
  dataset/          official restaurants, dishes, intents
  backend/          FastAPI, MCP, Genie agent, tests
  frontend/         Next.js chat, discover, orders, profile, groups
  evals/            M6 evaluation runner, metrics, and reports
  ARCHITECTURE.md   confirmation flow, ask-versus-act, one eval failure
```

## AI disclosure

The commerce rules, MCP tools, confirmation flow, and guardrails are ordinary application code. Genie chat sends the conversation to Gemini with structured function declarations. The backend validates every tool argument and executes it through the same commerce services used by REST and MCP. `confirm_order` still requires an explicit yes or the Confirm button.

## Render

`render.yaml` defines two web services: `twiigy-genie-api` (FastAPI, MCP, official `dataset/`) and `twiigy-genie-web` (Next.js). The backend imports the 120 restaurants and 3000 dishes on startup. `GET /health` reports those counts.

Set `GEMINI_API_KEY` on the API service in the Render dashboard. Do not commit the key. `NEXT_PUBLIC_API_URL` is the API service URL and is applied at frontend build time. `CORS_ORIGINS` is the frontend service URL.

SQLite on Render is ephemeral. The catalogue reloads from `dataset/` after a restart; carts and orders do not.
