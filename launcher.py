from __future__ import annotations

import os
import queue
import subprocess
import sys
import threading
import time
import tkinter as tk
import webbrowser
from pathlib import Path
from tkinter import messagebox, ttk

from storage import add_log, load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv()
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8765"))
URL_HOST = "127.0.0.1" if HOST in ("0.0.0.0", "::") else HOST
BASE_URL = os.environ.get("PUBLIC_BASE_URL", f"http://{URL_HOST}:{PORT}").rstrip("/")
FUNNEL_URL = os.environ.get("PUBLIC_FUNNEL_URL", "https://hamburburbox.taile72e9a.ts.net").strip().rstrip("/")


class HamburburBoxLauncher:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("HamburburBox Launcher")
        self.root.geometry("790x590")
        self.root.minsize(650, 470)
        self.root.configure(bg="#101713")
        self.processes: dict[str, subprocess.Popen] = {}
        self.output_queue: queue.Queue[str] = queue.Queue()
        self.closing = False
        self._styles()
        self._build()
        self.root.protocol("WM_DELETE_WINDOW", self.close)
        self.root.after(120, self._drain_output)
        self._write("Launcher ready. Press Start to run the HamburburBox service.")
        self._status("Stopped", False)

    def _styles(self):
        style = ttk.Style()
        style.theme_use("clam")
        style.configure("TFrame", background="#101713")
        style.configure("TLabel", background="#101713", foreground="#eaf4eb", font=("Segoe UI", 10))
        style.configure("Title.TLabel", font=("Segoe UI", 22, "bold"), foreground="#c2f28f")
        style.configure("Muted.TLabel", font=("Segoe UI", 9), foreground="#91a397")
        style.configure("TButton", padding=(13, 9), font=("Segoe UI", 9, "bold"))

    def _build(self):
        outer = ttk.Frame(self.root, padding=18)
        outer.pack(fill="both", expand=True)
        header = ttk.Frame(outer)
        header.pack(fill="x", pady=(0, 15))
        ttk.Label(header, text="HamburburBox", style="Title.TLabel").pack(anchor="w")
        ttk.Label(header, text="FORGE  /  WORKSHOP  /  COURIER  /  HELPER", style="Muted.TLabel").pack(anchor="w", pady=(2, 0))

        status_row = ttk.Frame(outer)
        status_row.pack(fill="x", pady=(0, 12))
        self.status_label = ttk.Label(status_row, text="● Stopped", foreground="#ff8177")
        self.status_label.pack(side="left")
        self.discord_label = ttk.Label(status_row, text="Discord helper: not configured", style="Muted.TLabel")
        self.discord_label.pack(side="right")

        buttons = ttk.Frame(outer)
        buttons.pack(fill="x", pady=(0, 12))
        self.start_button = ttk.Button(buttons, text="Start HamburburBox", command=self.start_all)
        self.start_button.pack(side="left", padx=(0, 7))
        self.stop_button = ttk.Button(buttons, text="Stop", command=self.stop_all, state="disabled")
        self.stop_button.pack(side="left", padx=7)
        ttk.Button(buttons, text="Open dashboard", command=lambda: webbrowser.open(BASE_URL)).pack(side="left", padx=7)
        ttk.Button(buttons, text="Open Funnel", command=lambda: webbrowser.open(FUNNEL_URL)).pack(side="left", padx=7)
        ttk.Button(buttons, text="Open /logs", command=lambda: webbrowser.open(BASE_URL + "/logs")).pack(side="left", padx=7)
        ttk.Button(buttons, text="Open .env", command=self.open_env).pack(side="right")

        info = ttk.Frame(outer)
        info.pack(fill="x", pady=(0, 9))
        ttk.Label(info, text=f"Local dashboard: {BASE_URL}").pack(side="left")
        ttk.Label(info, text=f"Funnel: {FUNNEL_URL}", style="Muted.TLabel").pack(side="right")

        ttk.Label(outer, text="PROCESS OUTPUT", style="Muted.TLabel").pack(anchor="w", pady=(5, 6))
        log_frame = ttk.Frame(outer)
        log_frame.pack(fill="both", expand=True)
        self.output = tk.Text(log_frame, bg="#09100b", fg="#cfe2d0", insertbackground="#c2f28f", relief="flat", wrap="word", font=("Consolas", 9), padx=11, pady=10)
        scroll = ttk.Scrollbar(log_frame, command=self.output.yview)
        self.output.configure(yscrollcommand=scroll.set, state="disabled")
        self.output.pack(side="left", fill="both", expand=True)
        scroll.pack(side="right", fill="y")

        footer = ttk.Frame(outer)
        footer.pack(fill="x", pady=(12, 0))
        ttk.Label(footer, text="Server logs are also saved to logs/hamburburbox.log", style="Muted.TLabel").pack(side="left")
        ttk.Button(footer, text="Write test event", command=self.test_event).pack(side="right")
        if os.environ.get("DISCORD_BOT_TOKEN", "").strip():
            self.discord_label.configure(text="Discord helper: configured")

    def _write(self, text: str):
        self.output.configure(state="normal")
        self.output.insert("end", text.rstrip() + "\n")
        self.output.see("end")
        self.output.configure(state="disabled")

    def _status(self, text: str, online: bool):
        self.status_label.configure(text=f"● {text}", foreground="#a4ec78" if online else "#ff8177")
        active = any(process.poll() is None for process in self.processes.values())
        self.start_button.configure(state="disabled" if active else "normal")
        self.stop_button.configure(state="normal" if active else "disabled")

    def _spawn(self, name: str, script: str):
        env = os.environ.copy()
        env["PYTHONUTF8"] = "1"
        env["PYTHONIOENCODING"] = "utf-8"
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        process = subprocess.Popen(
            [sys.executable, "-u", str(ROOT / script)],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            creationflags=creationflags,
        )
        self.processes[name] = process
        threading.Thread(target=self._read_output, args=(name, process), daemon=True).start()
        self._write(f"[{name}] Process started (PID {process.pid})")
        add_log("INFO", "Launcher", f"Started {name} process with PID {process.pid}")

    def _read_output(self, name: str, process: subprocess.Popen):
        try:
            if process.stdout:
                for line in process.stdout:
                    clean = line.rstrip()
                    if clean:
                        self.output_queue.put(f"[{name}] {clean}")
        except Exception as exc:
            self.output_queue.put(f"[{name}] Output reader error: {exc}")
        code = process.wait()
        self.output_queue.put(f"[{name}] Process exited with code {code}")
        try:
            add_log("WARNING" if code else "INFO", "Launcher", f"{name} process exited with code {code}")
        except Exception:
            pass
        self.output_queue.put("__STATUS__")

    def _drain_output(self):
        while True:
            try:
                item = self.output_queue.get_nowait()
            except queue.Empty:
                break
            if item == "__STATUS__":
                active = any(p.poll() is None for p in self.processes.values())
                self._status("Running" if active else "Stopped", active)
            else:
                self._write(item)
        if not self.closing:
            self.root.after(120, self._drain_output)

    def start_all(self):
        server = self.processes.get("Server")
        if server and server.poll() is None:
            webbrowser.open(BASE_URL)
            return
        self._spawn("Server", "app.py")
        self._status("Starting", True)
        self.root.after(1100, lambda: webbrowser.open(BASE_URL))
        if os.environ.get("DISCORD_BOT_TOKEN", "").strip():
            bot = self.processes.get("Discord")
            if not bot or bot.poll() is not None:
                self._spawn("Discord", "discord_bot.py")
        else:
            self._write("[Discord] Not started: add DISCORD_BOT_TOKEN to .env to enable the Discord helper.")
        self._write(f"Open {BASE_URL}/logs for live application and Discord events.")

    def stop_all(self):
        for name, process in list(self.processes.items()):
            if process.poll() is None:
                self._write(f"Stopping {name}…")
                process.terminate()
        deadline = time.time() + 4
        for process in self.processes.values():
            if process.poll() is None:
                try:
                    process.wait(timeout=max(0.1, deadline - time.time()))
                except subprocess.TimeoutExpired:
                    process.kill()
        self._status("Stopped", False)
        self._write("All processes stopped.")

    def open_env(self):
        path = ROOT / ".env"
        if not path.exists():
            example = ROOT / ".env.example"
            if example.exists():
                path.write_text(example.read_text(encoding="utf-8"), encoding="utf-8")
            else:
                path.write_text("# HamburburBox settings\n", encoding="utf-8")
        if os.name == "nt":
            os.startfile(path)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(path)])
        else:
            subprocess.Popen(["xdg-open", str(path)])

    def test_event(self):
        add_log("INFO", "Test", "Launcher test event: live /logs stream is working")
        self._write("[Test] Wrote a test event to the live log database.")

    def close(self):
        active = any(p.poll() is None for p in self.processes.values())
        if active and not messagebox.askyesno("Stop HamburburBox?", "The server is still running. Stop all processes and close the launcher?"):
            return
        self.closing = True
        if active:
            self.stop_all()
        self.root.destroy()


def main():
    root = tk.Tk()
    HamburburBoxLauncher(root)
    root.mainloop()


if __name__ == "__main__":
    main()
