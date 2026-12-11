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
    'components/DocumentPageEditor.jsx',
    'scripts/_restore_mandat.js',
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

cmds = [
    ('restore', 'cd /home/ubuntu/chryso && node scripts/_restore_mandat.js'),
    ('build', 'set -e; cd /home/ubuntu/chryso; npm run build; pm2 restart chryso; sleep 2; pm2 describe chryso | head -8'),
]
exit_code = 0
for name, cmd in cmds:
    print('===', name, '===')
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
    if code != 0:
        exit_code = code
        break
client.close()
sys.exit(exit_code)
