import sys
import paramiko

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

cmd = r'''cd /home/ubuntu/chryso && node -e "
const { getPool } = require('./services/db');
(async () => {
  const pool = getPool();
  const q = await pool.query(
    \"SELECT id, name, length(html_content) AS n FROM document_templates WHERE name ILIKE '%mandat%' OR html_content ILIKE '%Objet et p%rim%tre%' ORDER BY id DESC LIMIT 8\"
  );
  for (const row of q.rows) {
    const h = (await pool.query('SELECT html_content FROM document_templates WHERE id = \$1', [row.id])).rows[0].html_content || '';
    const text = String(h).replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ').trim();
    const heads = [...String(h).matchAll(/0[1-9][^<]{0,80}/g)].map((m) => m[0].replace(/\\s+/g, ' ').slice(0, 70));
    console.log(JSON.stringify({
      id: row.id,
      name: row.name,
      htmlLen: row.n,
      pageBreaks: (String(h).match(/page-break/g) || []).length,
      hasDocPage: /doc-page/.test(h),
      hasDocBody: /doc-body/.test(h),
      hasOverflow: /overflow\\s*:\\s*hidden/i.test(h),
      hasHeight297: /297mm/.test(h),
      headings: heads.slice(0, 12),
      has06: /06/.test(text),
      has07: /07/.test(text),
      tail: text.slice(-180),
    }));
  }
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
"'''

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect('51.210.43.53', username='ubuntu', timeout=30)
stdin, stdout, stderr = client.exec_command(cmd, timeout=60)
out = stdout.read().decode('utf-8', 'replace')
err = stderr.read().decode('utf-8', 'replace')
print(out)
if err.strip():
    print('ERR', err[-2000:])
sys.exit(stdout.channel.recv_exit_status())
