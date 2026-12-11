import os
import sys
import paramiko

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = '51.210.43.53'
USER = 'ubuntu'
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REMOTE_BASE = '/home/ubuntu/chryso'
FILES = [
    'public/assets/logo-invoice.png',
    'public/assets/logo-sirona-consult.png',
    'scripts/generate_invoice.js',
    'pages/api/admin/prestations/[id].js',
    'pages/api/admin/manual-invoice.js',
    'pages/api/comptabilite/export-single-invoice.js',
    'pages/api/comptabilite/export-all-pdf.js',
]

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(HOST, username=USER, timeout=30)
sftp = client.open_sftp()
for rel in FILES:
    local_path = os.path.join(BASE, rel.replace('/', os.sep))
    remote_path = f'{REMOTE_BASE}/{rel}'
    remote_dir = os.path.dirname(remote_path).replace('\\', '/')
    try:
        sftp.stat(remote_dir)
    except FileNotFoundError:
        stdin, stdout, stderr = client.exec_command(f'mkdir -p {remote_dir}')
        stdout.read()
    sftp.put(local_path, remote_path)
    print('Upload:', rel)
sftp.close()

cmd = 'set -e; cd /home/ubuntu/chryso; npm run build; pm2 restart chryso; sleep 2; pm2 describe chryso | head -8'
stdin, stdout, stderr = client.exec_command(cmd, get_pty=True, timeout=600)
while True:
    line = stdout.readline()
    if not line:
        break
    if isinstance(line, bytes):
        line = line.decode('utf-8', 'replace')
    if 'postgresql://' in line or 'DATABASE_URL' in line:
        continue
    sys.stdout.write(line)
    sys.stdout.flush()
err = stderr.read()
if isinstance(err, bytes):
    err = err.decode('utf-8', 'replace')
for line in err.splitlines():
    if 'postgresql://' in line or 'DATABASE_URL' in line:
        continue
    if line.strip():
        sys.stdout.write(line + '\n')
code = stdout.channel.recv_exit_status()
client.close()
sys.exit(code)
