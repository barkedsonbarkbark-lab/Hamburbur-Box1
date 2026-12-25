# HamburburBox roadmap

## 0.1.0 — Runnable foundation

- Windows desktop launcher with start/stop, dashboard, `/logs`, environment editor and process output.
- Python web service, SQLite storage, account registration and login.
- Forge JSON import, root validation, source editor and structural 3D preview.
- Workshop public/unlisted/private visibility, search, tags, download, likes, remix and revisions.
- PIN-protected web Courier orders and claims.
- Optional Discord slash bot with one-time account linking.
- Private SSE log stream and persistent rotating text log.

## 0.2 — Real Forge editor

- Load the exact Animal Company item/model catalogue for a supported game build.
- Accurate geometry, item transforms, move/rotate/scale gizmos, selection and parent-child hierarchy.
- Create root + child structures from known game items.
- Workspace import/export, multi-invention scenes, backups, undo/redo and autosave.
- Save each component's native invention JSON without changing fields the game expects.

## 0.3 — Workshop community

- Build cards with screenshots, categories, 1–5 tags and source-game build metadata.
- Public discovery, favourites, creator profiles and moderation queue.
- Revision compare/restore, coauthor permissions and audit history.
- Abuse protections: upload limits, JSON validation, item-count limits, rate limits and reporting.

## 0.4 — In-game Courier bridge

- Port a reviewed native adapter into the current Hamburbur.AC NDK project.
- Authenticate a game client to this server with per-account credentials.
- Match orders to verified game identities, then allow an explicit recipient claim.
- Deliver the original JSON through the existing `Inventions::Spawn` / native loader path.
- Confirm room join, recipient identity, spawn result and delivery state.
- Enforce tested item-count, file-size, cooldown and safety rules.

## 0.5 — Discord and collaboration

- Optional Discord OAuth website login or existing one-time `/connect` flow.
- Better helper knowledge with local Ollama, context from public documentation and user-owned builds.
- Websocket-backed live co-editing with ownership/collaborator roles.
- Timeline actor editor only after safe courier animation support is verified.

## Definition of done for a public release

- Unit and integration tests pass on clean Windows and Linux installs.
- Backup/restore, account recovery and access-control tests pass.
- Game-side delivery tested on a private room and supported game build.
- No unbounded spawning, lag devices, crash builds or unmoderated public delivery.
- HTTPS, secret rotation, upload validation, rate limiting, moderation and clear privacy notices are deployed.
