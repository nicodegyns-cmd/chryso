#!/bin/bash
echo '== IPs 02/Aug/2026 08:xx UTC (scan window) =='
grep '02/Aug/2026:08:' /var/log/nginx/access.log | cut -d' ' -f1 | sort | uniq -c | sort -rn | head -20

echo '== curl UA sample =='
grep '02/Aug/2026:08:' /var/log/nginx/access.log | grep -i curl | cut -d' ' -f1,4,7,9 | head -25

echo '== unique IPs with curl =='
grep '02/Aug/2026:08:' /var/log/nginx/access.log | grep -i curl | cut -d' ' -f1 | sort | uniq -c | sort -rn | head -10
