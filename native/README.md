# Animal Company native bridge — integration boundary

HamburburBox has a web Courier request queue: an owner uploads an invention JSON file and supplies the recipient name and target room code. Each queued request stores the original JSON and the fixed return room `BURGERBOT`. The current native library still does **not** consume this queue or perform room switching and delivery.

The existing Hamburbur.AC loader is the game-side foundation: `src/Mods/Inventions.cpp` accepts a game item root (`itemID`), `rootItem`, or a workspace `documents[].root`, then calls the game's own `GoopInventionPreviewBuilder.ParseLoadoutItemJson`, `TempStateRoot<GrabbableItemState>`, `FromAPI`, and `PrefabGenerator.SpawnItem` flow. The new web service preserves uploaded JSON instead of rebuilding or guessing those game structures.

## Required native courier behavior

A native courier client still needs to be implemented and tested. Its intended flow is:

1. Poll the owner's queued delivery requests over HTTPS using a per-account bridge credential.
2. Join the supplied target room using the game's own authenticated room/session manager; never create a room if the requested room does not exist.
3. Check the recipient's live `NetPlayer.DisplayName()` against the requested name and wait for up to 120 seconds.
4. Save the original room/session state before switching. After a successful spawn or timeout, return to the original room when possible; the first web UI currently requests `BURGERBOT` as the return room.
5. On the Unity/game update thread, pass the downloaded invention JSON into the existing invention parser and spawn path. Do not write to Unity objects from a network worker thread.
6. Report `spawned`, `timed_out`, `rejected` or `failed` to the service. A web queue status is not proof of a spawn.

The current upstream project has `Inventions::Spawn(filename)` for local files and tracks nearby `NetPlayer` objects, but the inspected source does not expose a room join/leave adapter. A supported Animal Company game build and its actual network-manager method signatures are required before room switching can be implemented safely.

## Intended bridge contract

A future in-game module should:

1. Authenticate to the owner's HamburburBox instance with a per-account bridge credential, never a hard-coded shared secret.
2. Poll a pending courier claim for the authenticated recipient.
3. Re-check the recipient identity and item-count / build limits in the game client.
4. Pass the original invention document to the existing `Inventions::Spawn` path on the Unity/game update thread.
5. Report `accepted`, `spawned`, `rejected` or `failed`, with a short reason and no player voice/audio data.
6. Stop polling on room leave and reject expired or already-consumed claims.

The current `/api/courier/claim` endpoint is an account-level PIN claim that returns the original JSON and explicitly says that it is not proof of an in-game spawn. Do not treat it as a connected courier. The web service deliberately does not pretend to have game-side room access or verified game identity.

## Validation work still required

- Port the bridge into the current Hamburbur.AC Android NDK project.
- Confirm the exact supported game build and item-count limits.
- Test ordinary inventions, nested children, stuck children and multi-invention workspaces on a private test room.
- Verify disconnect, duplicate claim, expiry and malformed JSON behavior.
- Keep destructive/lag/crash builds blocked by server validation and in-game limits.
