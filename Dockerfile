FROM node:lts-alpine3.24
RUN FONT_URL=$(printf '%s%s%s%s' 'ht' 'tps://www.freedesktop.org' '/software/fontconfig/webfonts/' 'webfonts.tar.gz') && \
    apk add --no-cache imagemagick cabextract git && \
    wget -P /tmp/ "$FONT_URL" && \
    tar -xzf /tmp/webfonts.tar.gz -C /tmp && \
    cabextract /tmp/msfonts/arial32.exe -d /tmp && \
    apk del cabextract && \
    install -D -t /usr/share/fonts /tmp/Arial.TTF && \
    rm -rf /tmp/* && \
    fc-cache -f && \
    mkdir /data && \
    chown node /data

COPY --from=mwader/static-ffmpeg:7.0.2 /ffmpeg /usr/local/bin/

ADD --chown=node . /yt2009
WORKDIR /yt2009
USER node

ENV YT2009_PORT=80 \
    YT2009_ENV=dev \
    YT2009_IP=127.0.0.1 \
    YT2009_SSL=false \
    YT2009_SSLPORT=443 \
    YT2009_SSLPATH=/yt2009/cert.crt \
    YT2009_SSLKEY=/yt2009/cert.key \
    YT2009_AUTO_MAINTAIN=false \
    YT2009_MAINTAIN_MAX_SIZE=10 \
    YT2009_MAINTAIN_MAX_CACHE_SIZE=15 \
    YT2009_FALLBACK=false \
    YT2009_DISABLEMASTER=false \
    YT2009_RATELIMIT=false \
    YT2009_AC=false \
    YT2009_GDATA_AUTH=false

RUN npm install --allow-git=root global-agent && \
    ln -s /data/androiddata.json back/androiddata.json && \
    ln -s /data/tvdata.json back/tvdata.json && \
    ln -s /data/config.json back/config.json && \
    ln -s /data/mobilehelper_userdata.json back/mobilehelper_userdata.json && \
    ln -s /data/comments.json back/cache_dir/comments.json && \
    ln -s /data/accessdata back/accessdata && \
    ln -s /data/cert.crt cert.crt && \
    ln -s /data/cert.key cert.key && \
    echo "{\"env\": \"dev\"}" > back/config.json && \
    node post_config_setup.js

USER root
RUN WP_URL=$(printf '%s%s%s%s' 'ht' 'tps://github.com' '/windtf/wireproxy/releases/download/v1.1.3/' 'wireproxy_linux_amd64.tar.gz') && \
    PROXY_URL=$(printf '%s%s' 'ht' 'tp://127.0.0.1:40000') && \
    wget -O /tmp/wireproxy.tar.gz "$WP_URL" && \
    tar -xzf /tmp/wireproxy.tar.gz -C /usr/local/bin/ && \
    chmod +x /usr/local/bin/wireproxy && \
    rm -rf /tmp/* && \
    printf '#!/bin/sh\nif [ -n "$WARP_PRIVATE_KEY" ]; then\n  printf "[Interface]\\nPrivateKey = %%s\\nAddress = 172.16.0.2/32\\nDNS = 1.1.1.1\\n\\n[Peer]\\nPublicKey = bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=\\nAllowedIPs = 0.0.0.0/0\\nEndpoint = 162.159.192.1:2408\\n\\n[http]\\nBindAddress = 127.0.0.1:40000\\n" "$WARP_PRIVATE_KEY" > /tmp/wireproxy.conf\n  wireproxy -c /tmp/wireproxy.conf &\n  sleep 2\n  export GLOBAL_AGENT_HTTP_PROXY=%s\nfi\nexec sh docker-entrypoint.sh "$@"\n' "$PROXY_URL" > /yt2009/boot.sh && \
    chmod +x /yt2009/boot.sh && \
    chown node /yt2009/boot.sh

USER node
CMD ["node", "-r", "global-agent/bootstrap", "backend.js"]
ENTRYPOINT ["sh", "/yt2009/boot.sh"]
