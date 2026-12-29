- A separate file to call the LLM, minimal and fast interface
- User can set a default model, no default system instructions. User provides the API, but all the endpoints are in the backend, enter sends the message in the frontend, autofocus on page load, stream the message, no pictures for now, parse the output with `vscode/markdown-it-katex`
- User can copy (purely on frontend), edit, branch, and delete any messages by user or bot, user can "retry" for every previous bot message, based on messages before that, user can copy the specific code snippets
  - Delete: Delete means deleting only the one message and not deleting anything else
  - Branch: Branch means duplicating the entire message so far and not having any more relationships
  - Retry: Retrying means first deleting the message, before invoking the LLM again
- All messages are saved on the server with Redis and PSQL, there is only one user with one password authentication, message continues if user closes the browser tab, timeout 120s

## Deploying on Vercel (serverless)

Vercel functions cannot keep a Redis subscription or a background job alive after
the response is sent, so the chat flow streams directly:

- `POST /api/chat` stores the user turn + an empty assistant placeholder in
  Postgres, then streams Gemini's answer back over the same request as SSE
  (`data: "<chunk>"` frames, terminated by `data: [DONE]`) and writes the final
  text to the database when the stream ends.
- `/api/chatstream` (Redis fan-out for a second tab) only works when `REDIS_URL`
  is set, and returns 503 otherwise.
- Postgres is optional. Without `DATABASE_URL` the app still chats; history is
  simply not persisted.
- Every `/api/*` route requires the `x-db-token` header (or `dbToken` query
  param) to match `APP_PASSWORD`. If `APP_PASSWORD` is unset, the gate is open.

Environment variables: `DATABASE_URL`, `APP_PASSWORD`, optional `REDIS_URL`
and `LLM_API_BASE` (override the Gemini endpoint, useful for testing).
