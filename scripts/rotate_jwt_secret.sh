#!/bin/bash
set -e
cd /home/ubuntu/chryso
NEW=$(openssl rand -hex 32)
if grep -q '^JWT_SECRET=' .env; then
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=${NEW}|" .env
else
  echo "JWT_SECRET=${NEW}" >> .env
fi
echo "JWT_SECRET rotated"
pm2 restart chryso
