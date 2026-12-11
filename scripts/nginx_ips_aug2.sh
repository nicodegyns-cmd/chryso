#!/bin/bash
# Top client IPs from nginx around 2026-08-02 10:xx (Europe/Brussels in access log)
for f in /var/log/nginx/access.log /var/log/nginx/access.log.1; do
  [ -f "$f" ] || continue
  echo "== $f =="
  grep '02/Aug/2026:10:' "$f" | awk '{print $1}' | sort | uniq -c | sort -rn | head -20
done

echo '== sample api lines (path redacted to /api/...) =='
for f in /var/log/nginx/access.log /var/log/nginx/access.log.1; do
  [ -f "$f" ] || continue
  grep '02/Aug/2026:10:' "$f" | grep ' /api/' | head -10 | awk '{print $1, $4, $5, $6, $9}'
done
