import sys
import paramiko

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

cmd = r'''cd /home/ubuntu/chryso && node -e "
const fs = require('fs');
const { getPool } = require('./services/db');
(async () => {
  const pool = getPool();
  const q = await pool.query(
    \"SELECT a.id, a.status, (a.signed_pdf IS NOT NULL) AS has_pdf, length(a.signed_pdf) AS pdf_len FROM document_assignments a WHERE a.template_id = 3 ORDER BY a.id\"
  );
  console.log(JSON.stringify(q.rows));
  const withPdf = q.rows.find((r) => r.has_pdf);
  if (withPdf) {
    const row = (await pool.query('SELECT signed_pdf FROM document_assignments WHERE id = \$1', [withPdf.id])).rows[0];
    fs.writeFileSync('/tmp/mandat-recover.pdf', row.signed_pdf);
    console.log('WROTE', withPdf.id, row.signed_pdf.length);
  }
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
" && (pdftotext -layout /tmp/mandat-recover.pdf - 2>/dev/null || python3 - <<'PY'
import sys
try:
    import pypdf
    r = pypdf.PdfReader('/tmp/mandat-recover.pdf')
    for i, p in enumerate(r.pages):
        print('--- PAGE', i+1, '---')
        print(p.extract_text() or '')
except Exception as e:
    print('NO_TEXT', e)
PY
)
'''

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect('51.210.43.53', username='ubuntu', timeout=30)
stdin, stdout, stderr = client.exec_command(cmd, timeout=90)
raw = stdout.read().decode('utf-8', 'replace')
# drop db url dumps
for line in raw.splitlines():
    if 'postgresql://' in line or 'DATABASE_URL' in line:
        continue
    print(line)
err = stderr.read().decode('utf-8', 'replace')
for line in err.splitlines():
    if 'postgresql://' in line or 'DATABASE_URL' in line:
        continue
    if line.strip():
        print('ERR', line[-400:])
sys.exit(stdout.channel.recv_exit_status())
