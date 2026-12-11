import os
import sys
import paramiko

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

HOST = '51.210.43.53'
USER = 'ubuntu'
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REMOTE_BASE = '/home/ubuntu/chryso'
FILES = [
    'components/DocumentSignModal.jsx',
    'pages/admin/creer-document.jsx',
    'services/emailService.js',
]

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(HOST, username=USER, timeout=30)
sftp = client.open_sftp()
for rel in FILES:
    local_path = os.path.join(BASE, rel.replace('/', os.sep))
    sftp.put(local_path, f'{REMOTE_BASE}/{rel}')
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
    sys.stdout.buffer.write(line.encode('utf-8', 'replace'))
    sys.stdout.flush()
err = stderr.read()
if isinstance(err, bytes):
    err = err.decode('utf-8', 'replace')
if err.strip():
    sys.stdout.buffer.write(err.encode('utf-8', 'replace'))
exit_code = stdout.channel.recv_exit_status()
client.close()
sys.exit(exit_code)
