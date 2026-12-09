#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-${SSL_DOMAIN:-}}"
EMAIL="${2:-}"

if [ -z "$DOMAIN" ] || [ -z "$EMAIL" ]; then
    echo "Usage: bash scripts/init-letsencrypt.sh <domain> <email>"
    echo "Example: bash scripts/init-letsencrypt.sh lenterabelajar.smapluspgri.sch.id admin@smapluspgri.sch.id"
    exit 1
fi

echo "==> 1. Ensuring nginx-proxy is running on port 80 for ACME challenge..."
docker compose up -d nginx-proxy

echo "==> 2. Requesting Let's Encrypt certificate for ${DOMAIN}..."
docker compose run --rm --entrypoint certbot certbot certonly \
    --webroot \
    -w /var/www/certbot \
    --email "$EMAIL" \
    --agree-tos \
    --no-eff-email \
    --non-interactive \
    -d "$DOMAIN"

echo "==> 3. Recreating nginx-proxy and app with HTTPS enabled..."
SSL_DOMAIN="$DOMAIN" docker compose up -d --force-recreate nginx-proxy app

echo ""
echo "HTTPS is now active for https://${DOMAIN}"
echo "Make sure your .env file contains:"
echo "  SSL_DOMAIN=\"${DOMAIN}\""
echo "  NEXTAUTH_URL=\"https://${DOMAIN}\""
