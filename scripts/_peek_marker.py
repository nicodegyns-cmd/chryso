import sys
import paramiko

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
cmd = r'''cd /home/ubuntu/chryso && node -e "
const { getPool } = require('./services/db');
(async () => {
  const pool = getPool();
  const h = String((await pool.query('SELECT html_content FROM document_templates WHERE id = 3')).rows[0].html_content || '');
  const redacted = h.replace(/data:image\\/[^\\\"']+/g, '[img]');
  const i = redacted.lastIndexOf('Donn');
  console.log('idx', i, 'len', redacted.length);
  console.log(JSON.stringify(redacted.slice(Math.max(0, i - 120), i + 250)));
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
"'''
client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect('51.210.43.53', username='ubuntu', timeout=30)
stdin, stdout, stderr = client.exec_command(cmd, timeout=60)
for line in stdout.read().decode('utf-8', 'replace').splitlines():
    if 'postgresql://' in line or 'DATABASE_URL' in line:
        continue
    print(line)
sys.exit(stdout.channel.recv_exit_status())
