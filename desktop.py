"""Game Explorer's Windows entry point. Only the UI and runtime are bundled."""

from pathlib import Path
import ctypes
from ctypes import wintypes
import hashlib
import json
import multiprocessing
import os
import socket
import sys
import threading
import time
import traceback

HOME = (
    Path(sys.executable if getattr(sys, "frozen", False) else __file__).resolve().parent
)
PROFILE = Path(os.environ["LOCALAPPDATA"]) / "GameExplorerPublic"
TEST = "--smoke-test" in sys.argv
TITLE = "Game Explorer"
PORT = 18867 if TEST else 18866


def save_report(result):
    (PROFILE / "smoke.json").write_text(json.dumps(result), encoding="utf8")


def own_window():
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateEventW.argtypes = (
        ctypes.c_void_p,
        wintypes.BOOL,
        wintypes.BOOL,
        wintypes.LPCWSTR,
    )
    kernel.CreateEventW.restype = wintypes.HANDLE
    kernel.SetEvent.argtypes = (wintypes.HANDLE,)
    kernel.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    suffix = hashlib.sha256(str(PROFILE).lower().encode()).hexdigest()[:16]
    handle = kernel.CreateEventW(
        None, False, False, rf"Local\GameExplorer-{suffix}-{PORT}"
    )
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    if ctypes.get_last_error() == 183:
        kernel.SetEvent(handle)
        return None
    return lambda: kernel.WaitForSingleObject(handle, 400) == 0


def launch():
    wake = own_window()
    if wake is None:
        return
    import uvicorn
    import webview
    import explorer
    import tempfile

    scratch = tempfile.TemporaryDirectory() if TEST else None
    root = Path(scratch.name) if scratch else PROFILE
    explorer.initialize(root, HOME if not TEST else root)
    if not (explorer.DIST / "index.html").is_file():
        raise FileNotFoundError("缺少介面檔案，請重新建置。")
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            sock.bind(("127.0.0.1", PORT))
        except OSError:
            raise RuntimeError(f"本機連接埠 {PORT} 已被使用，請稍後再啟動。") from None
        server = uvicorn.Server(
            uvicorn.Config(
                explorer.app,
                loop="asyncio",
                http="h11",
                ws="none",
                log_config=None,
                access_log=False,
                timeout_graceful_shutdown=2,
            )
        )
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        try:
            deadline = time.monotonic() + 15
            while not server.started:
                if not thread.is_alive() or time.monotonic() > deadline:
                    raise RuntimeError("無法啟動本機遊戲庫服務。")
                time.sleep(0.03)
            webview.settings["ALLOW_FILE_URLS"] = False
            webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
            window = webview.create_window(
                TITLE,
                f"http://127.0.0.1:{PORT}/",
                width=1440,
                height=940,
                min_size=(840, 600),
                maximized=True,
                hidden=TEST,
                background_color="#101117",
                text_select=True,
            )

            def choose_data():
                paths = window.create_file_dialog(webview.FileDialog.FOLDER)
                return paths[0] if paths else None

            explorer.onboarding.picker = choose_data
            done = threading.Event()
            window.events.closed += done.set

            def monitor():
                if TEST:
                    result = {"ready": False}
                    try:
                        end = time.monotonic() + 25
                        while time.monotonic() < end:
                            state = window.evaluate_js("""(() => {
                              const cover=document.querySelector('.poster img');
                              return {wizard:!!document.querySelector('.welcome'),games:Number(document.querySelector('.count')?.textContent||0),
                              loaded:!!cover?.naturalWidth, manager:!!document.querySelector('.mygame'),
                              discover:!!document.querySelector('.recommend'), duration:!!document.querySelector('.duration'), sync:!!document.querySelector('.steamSync'), ai:!!document.querySelector('.aiEntry'), insight:!!document.querySelector('.insight'),
                              preview:!!document.querySelector('.preview')};
                            })()""")
                            if state and (
                                state["wizard"] or (state["games"] and state["manager"])
                            ):
                                result = dict(state, ready=True)
                                break
                            time.sleep(0.2)
                        if "--double-test" in sys.argv:
                            result["second_launch"] = any(wake() for _ in range(30))
                    except Exception:
                        result["error"] = traceback.format_exc()
                    finally:
                        save_report(result)
                        window.destroy()
                    return
                while not done.is_set():
                    if wake() and not done.is_set():
                        user = ctypes.WinDLL("user32")
                        user.FindWindowW.argtypes = (wintypes.LPCWSTR, wintypes.LPCWSTR)
                        user.FindWindowW.restype = wintypes.HWND
                        hwnd = user.FindWindowW(None, TITLE)
                        if hwnd:
                            for func in (user.IsIconic, user.SetForegroundWindow):
                                func.argtypes = (wintypes.HWND,)
                            if user.IsIconic(hwnd):
                                user.ShowWindow(wintypes.HWND(hwnd), 9)
                            user.SetForegroundWindow(hwnd)

            webview.start(
                monitor,
                gui="edgechromium",
                private_mode=TEST,
                storage_path=str(PROFILE / ("TestView" if TEST else "WebView")),
            )
        finally:
            server.should_exit = True
            thread.join(4)


if __name__ == "__main__":
    multiprocessing.freeze_support()
    PROFILE.mkdir(parents=True, exist_ok=True)
    try:
        launch()
    except Exception as exc:
        (PROFILE / "startup.log").write_text(traceback.format_exc(), encoding="utf8")
        if TEST:
            save_report({"ready": False, "error": str(exc)})
        else:
            ctypes.windll.user32.MessageBoxW(
                None, f"{exc}\n\n詳細資料：{PROFILE / 'startup.log'}", TITLE, 0x10
            )
        sys.exit(1)
