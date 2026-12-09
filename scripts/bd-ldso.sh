#!/bin/sh
# Canonical bd launcher for this city (WSL/docker-desktop, Alpine/musl host).
#
# bd.bin is a CGO_ENABLED=0 static Go binary (beads v1.4.0-rc.4, schema v74).
# It needs no dynamic loader, so exec it directly. Do NOT route it through
# /root/.local/glibc/lib/ld-linux-x86-64.so.2: the proxy spawns
# `bd db-proxy-child` by re-execing os.Executable() (the .bin path, not this
# shim), and a loader-launched parent makes that child fail with
# "error while loading shared libraries" (exit 127) because the child
# inherits no loader. Direct exec keeps parent and child identical.
exec /root/.local/bin/bd.bin "$@"
