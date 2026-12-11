import os
import sys
import paramiko

HOST = '51.210.43.53'
USER = 'ubuntu'
PASSWORD = os.environ.get('DEPLOY_SSH_PASSWORD', '')
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REMOTE_BASE = '/home/ubuntu/chryso'

FILES = [
    'components/AdminPrestationsSummary.jsx',
    'components/PrestationsTable.jsx',
    'pages/api/admin/prestations/[id].js',
]

def main():
    if not PASSWORD:
        print('DEPLOY_SSH_PASSWORD manquant', file=sys.stderr)
        sys.exit(1)

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(HOST, username=USER, password=PASSWORD, timeout=30)

    sftp = client.open_sftp()
    for rel in FILES:
        local_path = os.path.join(BASE, rel.replace('/', os.sep))
        if not os.path.exists(local_path):
            print(f'Skip (absent): {rel}')
            continue
        remote_path = f'{REMOTE_BASE}/{rel}'
        print(f'Upload: {rel}')
        sftp.put(local_path, remote_path)
    sftp.close()

    stdin, stdout, stderr = client.exec_command(
        'cd chryso && npm run build && pm2 restart chryso',
        get_pty=True,
    )
    out = stdout.read().decode('utf-8', errors='replace')
    err = stderr.read().decode('utf-8', errors='replace')
    sys.stdout.buffer.write(out.encode('utf-8', errors='replace'))
    if err.strip():
        sys.stdout.buffer.write(err.encode('utf-8', errors='replace'))

    exit_code = stdout.channel.recv_exit_status()
    client.close()
    sys.exit(exit_code)

if __name__ == '__main__':
    main()
