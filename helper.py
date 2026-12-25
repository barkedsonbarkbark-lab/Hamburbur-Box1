from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

from storage import add_log

SYSTEM_PROMPT = (
    "You are HamburburBox Helper, an assistant for an Animal Company invention editor and Workshop. "
    "Be friendly and concise. Explain how to import valid game invention JSON, organize Workshop builds, "
    "remix with attribution, and create courier orders. Do not claim a delivery reached the game unless "
    "a connected game bridge has confirmed it. Do not help create lag machines, crash builds, griefing tools, "
    "or bypass another player's room permissions."
)


def local_answer(question: str, history: list[dict] | None = None) -> str:
    model = os.environ.get("OLLAMA_MODEL", "").strip()
    base = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
    if model:
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        for item in (history or [])[-8:]:
            role = item.get("role")
            content = str(item.get("content", ""))[:2000]
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": question[:4000]})
        request = urllib.request.Request(
            base + "/api/chat",
            data=json.dumps({"model": model, "messages": messages, "stream": False}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=50) as response:
                payload = json.loads(response.read(2 * 1024 * 1024).decode("utf-8"))
            answer = str(payload.get("message", {}).get("content", "")).strip()
            if answer:
                add_log("INFO", "Helper", f"Local Ollama answer generated with model {model}")
                return answer[:6000]
        except (OSError, ValueError, urllib.error.URLError) as exc:
            add_log("WARNING", "Helper", f"Local Ollama unavailable: {exc}")
    text = question.lower().strip()
    if any(word in text for word in ("help", "what can", "commands", "how do i")):
        return (
            "I can help with HamburburBox. Import a valid Animal Company invention JSON in Forge, "
            "save it to your Workshop, remix public builds, or create a PIN-protected Courier order. "
            "Open /logs to inspect live server and Discord bot events. For AI answers, set OLLAMA_MODEL "
            "in .env and run Ollama locally."
        )
    if "courier" in text or "deliver" in text:
        return (
            "Courier orders are created from your own Workshop builds. Choose a build, enter the "
            "recipient's exact in-game display name, and share the four-digit claim PIN. The current "
            "release manages the order and JSON claim; an Animal Company in-game delivery bridge is "
            "not connected yet, so it will not pretend that a bot has spawned the build."
        )
    if "workshop" in text or "remix" in text:
        return (
            "Workshop supports public, unlisted and private builds, search, tags, downloads, likes, "
            "revision history and remix copies. Remixing keeps a link to the original build."
        )
    if "json" in text or "forge" in text or "editor" in text:
        return (
            "Forge imports game invention JSON and Mikeybox-style workspaces containing an active "
            "document root. It shows an editable JSON source and a structural 3D preview. The preview "
            "uses generic shapes until the game's original item models are added; it is not a physics "
            "or in-game rendering emulator."
        )
    return (
        "I'm running in local fallback mode, so I can answer common HamburburBox questions but don't "
        "have a configured language model. Set OLLAMA_MODEL in .env to a model already installed in "
        "Ollama for full local AI replies."
    )
