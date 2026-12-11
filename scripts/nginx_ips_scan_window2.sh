#!/bin/bash
echo '== TZ =='
date; timedatectl 2>/dev/null | head -5

echo '== IPs 02/Aug/2026 10:0x (if log local/Brussels) =='
grep '02/Aug/2026:10:0' /var/log/nginx/access.log | cut -d' ' -f1 | sort | uniq -c | sort -rn | head -15

echo '== curl around 10:08 =='
grep '02/Aug/2026:10:0[89]' /var/log/nginx/access.log | grep -iE 'curl|env|smtp|mailgun|git' | cut -d' ' -f1,4,7,9 | head -30

echo '== is node port public? =='
ss -tlnp | grep -E ':3000|:80|:443' || netstat -tlnp 2>/dev/null | grep -E ':3000|:80|:443'

echo '== auth log ssh around that time =='
grep -E '2026-08-02T08:|2026-08-02T10:|Aug  2 08:|Aug  2 10:' /var/log/auth.log 2>/dev/null | grep -iE 'Accepted|session opened' | tail -20
