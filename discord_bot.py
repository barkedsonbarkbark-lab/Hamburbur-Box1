from __future__ import annotations

import hashlib
import os
import sys
import time

from storage import add_log, connect, init_db, load_dotenv, utc_now
from helper import local_answer

load_dotenv()
init_db()
TOKEN = os.environ.get("DISCORD_BOT_TOKEN", "").strip()
ADMIN_ID = int(os.environ.get("DISCORD_ADMIN_ID", "0") or 0)
BASE_URL = os.environ.get("PUBLIC_BASE_URL", "http://127.0.0.1:8765").rstrip("/")


def main():
    if not TOKEN:
        print("DISCORD_BOT_TOKEN is not configured. Add it to .env to enable the Discord helper.")
        add_log("WARNING", "Discord", "Discord bot not started: DISCORD_BOT_TOKEN is empty")
        return 2
    try:
        import discord
        from discord import app_commands
    except ImportError:
        print("discord.py is missing. Run START_HAMBURBURBOX.bat to install requirements.")
        return 2

    intents = discord.Intents.default()
    client = discord.Client(intents=intents)
    tree = app_commands.CommandTree(client)

    @client.event
    async def on_ready():
        try:
            synced = await tree.sync()
            add_log("INFO", "Discord", f"Connected as {client.user}; synced {len(synced)} slash commands")
            print(f"Discord helper online as {client.user}; {len(synced)} commands synced")
        except Exception as exc:
            add_log("ERROR", "Discord", f"Command sync failed: {exc}")
            print(f"Command sync failed: {exc}")

    @tree.command(name="help", description="Show HamburburBox commands and links")
    async def help_command(interaction: discord.Interaction):
        embed = discord.Embed(title="HamburburBox Helper", color=0xEBA54B)
        embed.description = (
            "Create Animal Company inventions, publish them to the Workshop and prepare PIN-protected courier claims.\n\n"
            "`/workshop` — open the Workshop\n"
            "`/status` — check the service\n"
            "`/connect` — link your website account\n"
            "`/mybuilds` — list your builds\n"
            "`/ask` — ask the local helper\n"
            "`/logs` — administrator diagnostics"
        )
        embed.url = BASE_URL
        await interaction.response.send_message(embed=embed, ephemeral=True)
        add_log("INFO", "Discord", f"/help used by {interaction.user.id}")

    @tree.command(name="workshop", description="Open HamburburBox")
    async def workshop_command(interaction: discord.Interaction):
        await interaction.response.send_message(f"HamburburBox: {BASE_URL}", ephemeral=True)
        add_log("INFO", "Discord", f"/workshop used by {interaction.user.id}")

    @tree.command(name="status", description="Check HamburburBox service status")
    async def status_command(interaction: discord.Interaction):
        try:
            with connect() as con:
                users = con.execute("SELECT COUNT(*) FROM users").fetchone()[0]
                builds = con.execute("SELECT COUNT(*) FROM inventions").fetchone()[0]
                waiting = con.execute("SELECT COUNT(*) FROM courier_orders WHERE status='waiting'").fetchone()[0]
            description = f"Database: online\nAccounts: {users}\nBuilds: {builds}\nWaiting courier claims: {waiting}"
            await interaction.response.send_message(description, ephemeral=True)
        except Exception as exc:
            add_log("ERROR", "Discord", f"Status query failed: {exc}")
            await interaction.response.send_message("The HamburburBox database could not be read.", ephemeral=True)
        add_log("INFO", "Discord", f"/status used by {interaction.user.id}")

    @tree.command(name="connect", description="Link your HamburburBox account using its 8-digit website code")
    @app_commands.describe(code="The 8-digit code shown in HamburburBox Account settings")
    async def connect_command(interaction: discord.Interaction, code: str):
        clean = "".join(ch for ch in code if ch.isdigit())
        if len(clean) != 8:
            await interaction.response.send_message("Enter the 8-digit code from Account settings.", ephemeral=True)
            return
        code_hash = hashlib.sha256(clean.encode("ascii")).hexdigest()
        try:
            with connect() as con:
                row = con.execute("SELECT user_id,expires_at FROM discord_codes WHERE code_hash=?", (code_hash,)).fetchone()
                if not row or row["expires_at"] < time.time():
                    con.execute("DELETE FROM discord_codes WHERE code_hash=?", (code_hash,))
                    await interaction.response.send_message("That code is invalid or expired. Generate a new one in HamburburBox.", ephemeral=True)
                    return
                existing = con.execute("SELECT id FROM users WHERE discord_id=?", (str(interaction.user.id),)).fetchone()
                if existing and existing["id"] != row["user_id"]:
                    await interaction.response.send_message("This Discord account is already linked to another HamburburBox account.", ephemeral=True)
                    return
                con.execute("UPDATE users SET discord_id=?,discord_name=? WHERE id=?", (str(interaction.user.id), str(interaction.user)[:100], row["user_id"]))
                con.execute("DELETE FROM discord_codes WHERE code_hash=?", (code_hash,))
                user = con.execute("SELECT username FROM users WHERE id=?", (row["user_id"],)).fetchone()
            await interaction.response.send_message(f"Linked successfully to **{user['username']}**.", ephemeral=True)
            add_log("INFO", "Discord", f"Discord user {interaction.user.id} linked to {user['username']}")
        except Exception as exc:
            add_log("ERROR", "Discord", f"Account link failed: {exc}")
            await interaction.response.send_message("The account could not be linked. Check /logs for details.", ephemeral=True)

    @tree.command(name="mybuilds", description="List your HamburburBox Workshop builds")
    async def mybuilds_command(interaction: discord.Interaction):
        with connect() as con:
            user = con.execute("SELECT id,username FROM users WHERE discord_id=?", (str(interaction.user.id),)).fetchone()
            if not user:
                await interaction.response.send_message("Link your account first with Account → Link Discord, then use `/connect CODE`.", ephemeral=True)
                return
            rows = con.execute("SELECT title,visibility,updated_at FROM inventions WHERE owner_id=? ORDER BY updated_at DESC LIMIT 10", (user["id"],)).fetchall()
        if not rows:
            message = "You have no builds yet. Open Forge and import an invention JSON."
        else:
            message = "\n".join(f"• **{row['title']}** — {row['visibility']}" for row in rows)
        await interaction.response.send_message(message, ephemeral=True)
        add_log("INFO", "Discord", f"/mybuilds used by {interaction.user.id}")

    @tree.command(name="ask", description="Ask HamburburBox Helper")
    @app_commands.describe(question="Your HamburburBox question")
    async def ask_command(interaction: discord.Interaction, question: str):
        await interaction.response.defer(ephemeral=True, thinking=True)
        try:
            reply = local_answer(question[:1500])
            await interaction.followup.send(reply[:1900], ephemeral=True)
            add_log("INFO", "Discord", f"/ask used by {interaction.user.id}")
        except Exception as exc:
            add_log("ERROR", "Discord", f"/ask failed: {exc}")
            await interaction.followup.send("Helper failed. Check the live logs.", ephemeral=True)

    @tree.command(name="logs", description="Show recent HamburburBox logs (administrator only)")
    async def logs_command(interaction: discord.Interaction):
        if not ADMIN_ID or interaction.user.id != ADMIN_ID:
            await interaction.response.send_message("You are not allowed to view server logs.", ephemeral=True)
            add_log("WARNING", "Discord", f"Unauthorised /logs attempt by {interaction.user.id}")
            return
        with connect() as con:
            rows = con.execute("SELECT created_at,level,source,message FROM event_logs ORDER BY id DESC LIMIT 8").fetchall()
        lines = [f"{r['created_at']} [{r['level']}] [{r['source']}] {r['message']}" for r in reversed(rows)]
        block = "\n".join(lines) or "No events yet."
        await interaction.response.send_message(f"```text\n{block[:1750]}\n```", ephemeral=True)
        add_log("INFO", "Discord", f"Admin /logs used by {interaction.user.id}")

    try:
        client.run(TOKEN, log_handler=None)
    except Exception as exc:
        add_log("ERROR", "Discord", f"Discord client stopped: {exc}")
        print(f"Discord client stopped: {exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
