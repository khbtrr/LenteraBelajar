#!/bin/sh
set -eu

CERT_DIR="/etc/letsencrypt/live/${SSL_DOMAIN:-}"

render_config() {
    if [ -n "${SSL_DOMAIN:-}" ] && [ -f "${CERT_DIR}/fullchain.pem" ] && [ -f "${CERT_DIR}/privkey.pem" ]; then
        echo "[nginx-proxy] SSL certificate found for ${SSL_DOMAIN}. Enabling HTTPS."
        envsubst '${SSL_DOMAIN}' < /etc/nginx/templates/ssl.conf.template > /etc/nginx/conf.d/default.conf
    else
        echo "[nginx-proxy] No SSL certificate found (SSL_DOMAIN='${SSL_DOMAIN:-}'). Running in HTTP mode."
        cp /etc/nginx/templates/http.conf /etc/nginx/conf.d/default.conf
    fi
}

render_config

# Periodically reload nginx to pick up renewed Let's Encrypt certificates
(
    while :; do
        sleep 6h
        render_config
        nginx -t >/dev/null 2>&1 && nginx -s reload || true
    done
) &

exec nginx -g "daemon off;"
