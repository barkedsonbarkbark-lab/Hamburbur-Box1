# Animal Company native bridge — integration boundary

HamburburBox 0.1.0 implements the web Workshop, JSON validation/storage, remixing, courier order/PIN claims, optional Discord helper, and live logs. It does **not** yet ship a tested native Animal Company courier plugin.

The existing Hamburbur.AC loader is the game-side foundation: `src/Mods/Inventions.cpp` accepts a game item root (`itemID`), `rootItem`, or a workspace `documents[].root`, then calls the game's own `GoopInventionPreviewBuilder.ParseLoadoutItemJson`, `TempStateRoot<GrabbableItemState>`, `FromAPI`, and `PrefabGenerator.SpawnItem` flow. The new web service preserves uploaded JSON instead of rebuilding or guessing those game structures.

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
