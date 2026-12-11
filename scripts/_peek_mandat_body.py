import sys
import paramiko

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

cmd = r'''cd /home/ubuntu/chryso && node -e "
const { getPool } = require('./services/db');
(async () => {
  const pool = getPool();
  const row = (await pool.query(\"SELECT html_content FROM document_templates WHERE id = 3\")).rows[0];
  const h = String(row.html_content || '');
  const redacted = h.replace(/data:image\\/[^\\\"']+/g, '[img]');
  const bodyM = redacted.match(/<div[^>]*class=\\\"[^\\\"]*doc-body[^\\\"]*\\\"[^>]*>([\\s\\S]*)<\\/div>\\s*(?:<div[^>]*class=\\\"[^\\\"]*doc-footer|\$)/i);
  const body = bodyM ? bodyM[1] : redacted;
  const text = body.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\\s+/g, ' ').trim();
  const idx = text.indexOf('Donn');
  console.log(JSON.stringify({
    totalLen: h.length,
    redactedLen: redacted.length,
    bodyLen: body.length,
    bodyStyle: (redacted.match(/<div[^>]*class=\\\"[^\\\"]*doc-body[^\\\"]*\\\"[^>]*>/i) || [''])[0].slice(0, 400),
    overflowCount: (redacted.match(/overflow\\s*:\\s*hidden/gi) || []).length,
    heightCount: (redacted.match(/height\\s*:\\s*[^;\\\"']+/gi) || []).slice(0, 8),
    bodyTextLen: text.length,
    after05: text.slice(Math.max(0, idx), idx + 400),
    tailRedacted: redacted.replace(/\\s+/g, ' ').slice(-700),
    lastTags: (redacted.match(/<\\/?[a-zA-Z0-9]+/g) || []).slice(-25),
  }, null, 2));
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
"'''

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect('51.210.43.53', username='ubuntu', timeout=30)
stdin, stdout, stderr = client.exec_command(cmd, timeout=60)
print(stdout.read().decode('utf-8', 'replace'))
err = stderr.read().decode('utf-8', 'replace')
# strip any accidental db url lines
for line in err.splitlines():
    if 'DATABASE_URL' in line or 'postgresql://' in line or 'password' in line.lower():
        continue
    if line.strip():
        print('ERR', line[-300:])
sys.exit(stdout.channel.recv_exit_status())
