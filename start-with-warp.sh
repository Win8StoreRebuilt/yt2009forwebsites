#!/bin/sh
set -e

cat << 'EOF' > /tmp/wireproxy.conf
[Interface]
PrivateKey = KBN7QwR6Hcheh2JmSdtRXXy5iy0huYwp7eO6dS+uxls=
Address = 172.16.0.2/32
DNS = 1.1.1.1

[Peer]
PublicKey = bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=
AllowedIPs = 0.0.0.0/0
Endpoint = 162.159.192.1:2408

[http]
BindAddress = 127.0.0.1:40000
EOF

wireproxy -c /tmp/wireproxy.conf > /tmp/wireproxy.log 2>&1 &
sleep 2

export GLOBAL_AGENT_HTTP_PROXY=http://127.0.0.1:40000
exec sh docker-entrypoint.sh "$@"
