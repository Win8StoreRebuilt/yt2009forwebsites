#!/bin/sh
set -e

if [ -z "$WARP_CONF" ]; then
    echo "WARP_CONF is empty, add it in Render's Environment tab"
    exit 1
fi

printf '%s\n\n[http]\nBindAddress = 127.0.0.1:25345\n' "$WARP_CONF" > /tmp/wp.conf
wireproxy -c /tmp/wp.conf -s &
sleep 3

export NODE_USE_ENV_PROXY=1
export HTTP_PROXY=http://127.0.0.1:25345 HTTPS_PROXY=http://127.0.0.1:25345
export NO_PROXY="localhost,127.0.0.1,$YT2009_IP"

exec sh /yt2009/docker-entrypoint.sh "$@"
