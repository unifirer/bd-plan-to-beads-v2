#!/bin/sh
# Scoped shim template: exec the sibling .bin directly.
#
# The proxied bd binary is static (CGO_ENABLED=0), so no LD_LIBRARY_PATH /
# glibc loader is needed or wanted. Setting LD_LIBRARY_PATH here would be
# inherited by the db-proxy-child re-exec and can break it on this
# Alpine/musl host, whose /lib64 ld-linux is only a gcompat stub.
exec "$0.bin" "$@"
