import os
import sys
import paramiko

HOST = '51.210.43.53'
USER = 'ubuntu'
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REMOTE_BASE = '/home/ubuntu/chryso'

FILES = [
    'sql/044_create_document_templates.sql',
    'scripts/run_044_migration.js',
    'lib/sanitizeDocumentHtml.js',
    'lib/documentPageCss.js',
    'hooks/useAuthenticatedBlobUrl.js',
    'services/documentTemplates.js',
    'services/emailService.js',
    'pages/api/admin/document-templates/index.js',
    'pages/api/admin/document-templates/[id].js',
    'pages/api/admin/document-templates/[id]/send.js',
    'pages/api/user/assigned-documents/index.js',
    'pages/api/user/assigned-documents/[id].js',
    'pages/api/user/assigned-documents/[id]/pdf.js',
    'pages/api/user/document-catalog.js',
    'pages/api/admin/document-requests/index.js',
    'pages/api/admin/document-requests/[id].js',
    'components/DocumentPageEditor.jsx',
    'components/DocumentPageEditor.module.css',
    'components/DocumentSignaturePad.jsx',
    'components/AssignedDocumentsPanel.jsx',
    'components/DocumentShopModal.jsx',
    'components/DocumentSignModal.jsx',
    'components/RequiredDocumentGate.jsx',
    'pages/admin/creer-document.jsx',
    'components/AdminSidebar.jsx',
    'pages/documents.jsx',
    'pages/_app.jsx',
    'components/PrestationsTable.jsx',
    'pages/api/user/me.js',
    'pages/api/user/change-password.js',
    'sql/045_add_pickup_address_to_users.sql',
    'scripts/run_045_migration.js',
    'pages/api/auth/login.js',
    'pages/api/admin/users.js',
    'pages/api/admin/users/[id].js',
    'pages/api/user/garde-du-jour.js',
    'constants/disponibiliteActivities.js',
    'services/userStore.js',
    'components/LoginForm.jsx',
    'components/RoleSelector.jsx',
    'components/CreateUserModal.jsx',
    'components/UserValidation.jsx',
    'components/UserTable.jsx',
    'components/UserSidebar.jsx',
    'components/GardeDuJourPanel.jsx',
    'components/DispatcherRgpdNotice.jsx',
    'pages/support.jsx',
    'pages/index.jsx',
    'pages/dashboard.jsx',
    'pages/profile.jsx',
    'pages/documents.jsx',
    'pages/account-pending.jsx',
    'pages/invoices.jsx',
    'pages/dispatcheur.jsx',
]


def ensure_dir(sftp, remote_dir):
    parts = remote_dir.strip('/').split('/')
    path = ''
    for part in parts:
        path += '/' + part
        try:
            sftp.stat(path)
        except FileNotFoundError:
            sftp.mkdir(path)


def main():
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(HOST, username=USER, timeout=30)

    sftp = client.open_sftp()
    for rel in FILES:
        local_path = os.path.join(BASE, rel.replace('/', os.sep))
        if not os.path.exists(local_path):
            print(f'Skip (absent): {rel}')
            continue
        remote_path = f'{REMOTE_BASE}/{rel}'
        ensure_dir(sftp, os.path.dirname(remote_path).replace('\\', '/'))
        print(f'Upload: {rel}')
        sftp.put(local_path, remote_path)
    sftp.close()

    cmd = (
        'set -e; cd /home/ubuntu/chryso; '
        'node scripts/run_045_migration.js; '
        'npm run build; '
        'pm2 restart chryso; '
        'sleep 2; '
        'pm2 describe chryso | head -20'
    )
    print('Remote:', cmd)
    stdin, stdout, stderr = client.exec_command(cmd, get_pty=True, timeout=420)
    while True:
        line = stdout.readline()
        if not line:
            break
        if isinstance(line, bytes):
            line = line.decode('utf-8', errors='replace')
        sys.stdout.buffer.write(line.encode('utf-8', errors='replace'))
        sys.stdout.flush()
    err = stderr.read()
    if isinstance(err, bytes):
        err = err.decode('utf-8', errors='replace')
    if err.strip():
        sys.stdout.buffer.write(err.encode('utf-8', errors='replace'))
    exit_code = stdout.channel.recv_exit_status()
    client.close()
    sys.exit(exit_code)


if __name__ == '__main__':
    main()
