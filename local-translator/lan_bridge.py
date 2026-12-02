#!/usr/bin/python3
"""Apple-signed /usr/bin/python3 TCP bridge from Mac LAN IP:8787 to 127.0.0.1:8787."""
import os
import select
import socket
import subprocess
import threading


def detect_lan_ip() -> str:
    env_ip = os.getenv("NOVELVOICE_LAN_HOST", "").strip()
    if env_ip:
        return env_ip
    for iface in ("en0", "en1"):
        try:
            out = subprocess.check_output(["/usr/sbin/ipconfig", "getifaddr", iface], text=True, stderr=subprocess.DEVNULL).strip()
            if out:
                return out
        except Exception:
            pass
    raise SystemExit("Could not detect LAN IP on en0/en1")


def pipe(a: socket.socket, b: socket.socket) -> None:
    try:
        while True:
            r, _, _ = select.select([a, b], [], [], 120.0)
            if not r:
                break
            for s in r:
                data = s.recv(65536)
                if not data:
                    return
                (b if s is a else a).sendall(data)
    except OSError:
        pass
    finally:
        for s in (a, b):
            try:
                s.close()
            except OSError:
                pass


def handle(client: socket.socket, target_port: int) -> None:
    try:
        upstream = socket.create_connection(("127.0.0.1", target_port), timeout=5.0)
        upstream.settimeout(None)
        client.settimeout(None)
        pipe(client, upstream)
    except OSError:
        try:
            client.close()
        except OSError:
            pass


def main() -> None:
    lan_ip = detect_lan_ip()
    port = int(os.getenv("PORT", "8787"))
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((lan_ip, port))
    srv.listen(64)
    print(f"[LAN-BRIDGE] Forwarding {lan_ip}:{port} -> 127.0.0.1:{port}", flush=True)
    while True:
        client, _ = srv.accept()
        threading.Thread(target=handle, args=(client, port), daemon=True).start()


if __name__ == "__main__":
    main()
