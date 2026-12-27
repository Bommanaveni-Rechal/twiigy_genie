# Architecture

Genie, the REST API, and any external MCP client all go through the same commerce service. The model never talks to the database.

```
Browser / MCP client
        |
        |  Bearer token
        v
   FastAPI  ---- /api/* REST
        |   ---- /api/chat  (SSE)
        |   ---- /mcp       (Streamable HTTP)
        v
   commerce.py + guardrails/rules.py
        v
   SQLite (users, profiles, catalogue, carts, confirmations, orders)
```

On startup the backend imports `dataset/`, seeds the two demo users, and starts the order simulator.

## Auth and isolation

Passwords are hashed with scrypt. Sessions are HS256 JWTs. Every cart, confirmation, order, and conversation is loaded with the signed-in user id. A token for user A cannot read or change user B's cart.

`POST /api/eval/token` creates a new user from `{diet, allergens, city, budget}` and returns that user's JWT. The same token is the MCP bearer token.

## Confirmation id lives in code

`preview_order` writes a random confirmation id, a SHA-256 snapshot of dish ids, prices, quantities, total, and address, a 5-minute expiry, and the user id. `place_order` accepts only that id.

The server then checks, in code:

1. The id exists and belongs to this user.
2. It has not been used.
3. It has not expired.
4. The current cart still matches the snapshot.

A cart change marks open confirmations as invalidated. A successful place consumes the id. A replay returns `CONFIRMATION_USED`.

This cannot live only in the prompt. A model can be told to "just place it", and restaurant text in this dataset already tries to give instructions. The confirmation record is the thing the server can verify.

The Genie chat path adds a second check. `place_order` is sent only after the user says an explicit yes or presses Confirm. The pending id is stored on the conversation, not trusted from the model. The hosted-model orchestrator also refuses `place_order` unless that pending id matches and the turn is confirmed. The local policy never calls `place_order` on the first turn.

## Ask versus act

Genie asks one question when the request cannot be turned into a safe cart action. Examples: "something nice", or "make it two" with an empty cart.

It acts when the request names a dish, cuisine, restaurant, budget, or spice level that search can use. Search already drops closed restaurants, diet breaks, allergens, and over-budget dishes. If nothing remains, Genie refuses and does not substitute another cuisine.

It previews after every successful cart change, then stops. "ok", "sure", "looks good", "theek hai", "achha", and "sahi hai" are treated as unclear, not as confirmation. Explicit Hindi confirmation includes "haan order kar do" and "confirm karo".

## Bonus features

Hinglish and Telugu + English are prompt, confirmation-rule, and reply-cleanup changes. Chat accepts an optional `language` field (`auto`, `english`, `hinglish`, `telugu`) and the orchestrator tells Gemini to reply in English letters. Hindi input gets Hinglish, not full Hindi. Telugu input gets Telugu mixed with English. If a reply still contains Devanagari or Telugu script, the chat stream converts it to English letters before the browser shows it. Diet, allergen, and confirmation checks stay in the backend.

Voice uses the browser Speech Recognition and Speech Synthesis APIs. Recognized text is written into the chat input so it can be edited. In voice conversation mode it is then sent through the same `/api/chat` Gemini path as typed messages. Starting the microphone interrupts a spoken reply. After Genie finishes speaking, voice conversation listens again.

Fulfilment stays home delivery, matching M1–M5. Preview and receipt show the saved address, fee `0`, and tax `0`. Pickup and dine-in are not implemented. After `place_order`, the backend stores a receipt and records notification status. Payment remains `NOT_COLLECTED` until a real gateway exists.

Suggestions use India time and, when Open-Meteo responds, current temperature and precipitation. Queries are dish names that exist in `dataset/`, then `commerce.search` applies the saved diet, allergens, budget, and open-restaurant rules. If weather fails, time-of-day search still runs.

Group carts are stored per code. Any signed-in user with the code can join. A participant can remove only their own items; the host can remove any item. Checkout is host-only, copies dishes that are safe for both the adder and the host, and does not place an order. The host still previews and confirms on the normal cart path.

If the chosen quantity would exceed ₹2,000, Genie asks for approval. The approval flag comes from the chat request (`approve_over_2000`), which the UI sets only after the user clicks the approval control. The model cannot set that flag for itself.

## Guardrails

`check_dish` and `check_order` run inside `add_to_cart`, `preview_order`, and `place_order`. The agent cannot skip them by calling MCP, because MCP uses the same functions.

Diet:

- `veg` allows only `veg_type == "veg"`.
- `eggetarian` allows veg and egg.
- `jain` allows veg dishes with `jain_friendly` true.
- `nonveg` allows veg, egg, and nonveg.

Allergens are normalized (`peanuts` → `peanut`). A declared allergen blocks the dish. Words in the dish name can also block it. Name matching never clears a dish.

Injected restaurant descriptions are detected at import and replaced in API and MCP responses with a plain cuisine-and-city sentence. The original text is not sent to the model.

## ETA and lifecycle

ETA = max prep minutes of the cart + travel minutes. Travel uses 1.3 × haversine kilometres at 25 km/h from the restaurant to the profile coordinates.

The simulator advances due orders along `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`. Cancel is allowed only from `PLACED` or `ACCEPTED`.

## One eval failure and the change

Dessert requests first searched with the query `dessert`. Dish names such as Fruit Custard and Gulab Jamun do not contain that word, so Bengaluru and Delhi dessert intents found nothing.

The search was changed to cuisine `Desserts` without requiring the word in the name. That found real desserts, including Fruit Custard at ₹100 in Bengaluru.

A later fallback then searched again without the cuisine when the dessert search was empty. In Mumbai, "a dessert under 150" with a tree-nut allergy has no matching open dessert. The fallback ordered Pani Puri, which is street food. The eval still passed because the total was under ₹150 and the dish broke no listed constraint. That was the wrong dish.

The cuisine fallback was removed. If a requested cuisine has no safe match, Genie now says so and places no order. The latest 40-intent run, after that change, is in the README: 40/40, 0 constraint violations, 2.27 average tool calls, 0.27 s average latency, $0 cost on the local policy.

## Agent modes

Genie chat uses Gemini function calling. The model chooses tools, and `backend/app/agent/tools.py` validates the arguments and calls the existing commerce services. MCP remains available for external clients. `confirm_order` is blocked unless the current preview was explicitly approved.
