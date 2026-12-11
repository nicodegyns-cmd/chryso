module.exports = {
  apps: [
    {
      name: 'chryso',
      cwd: '/home/ubuntu/chryso',
      script: 'node_modules/next/dist/bin/next',
      // Bind localhost only — public access must go through nginx (sets X-Real-IP).
      // Listening on *:3000 let scanners bypass nginx; Edge then logged IP as 127.0.0.1.
      args: 'start -H 127.0.0.1 -p 3000',
      interpreter: 'node',
      node_args: '-r dotenv/config',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
}
