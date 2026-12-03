// pm2 process file for the single Ubuntu VPS (see docs/ops/RUNBOOK.md).
// Assumed layout: /var/www/istudent/{backend,frontend}. Override with STUDENTLY_ROOT=/other/path.
// Start:   pm2 start ecosystem.config.js --env production && pm2 save
// Reload:  pm2 restart studently-backend / studently-web   (never pm2 scale: ONE backend instance only)
//
// The backend keeps in-process job runners (fina, bulk-send, hifzi, miqat, weather, cron), so it
// must stay at instances: 1, exec_mode: 'fork'. Env vars come from backend/.env (dotenv), not from here.
const ROOT = process.env.STUDENTLY_ROOT || '/var/www/istudent';
const LOGS = process.env.STUDENTLY_LOG_DIR || '/var/log/studently';

module.exports = {
  apps: [
    {
      name: 'studently-backend',
      cwd: `${ROOT}/backend`,
      script: 'app.js', // requires ./dist/app.js (run `npm run build` first)
      exec_mode: 'fork',
      instances: 1,
      autorestart: true, // an uncaught exception exits 1 on purpose: the supervisor must restart it
      min_uptime: '10s',
      max_restarts: 20,
      restart_delay: 2000,
      kill_timeout: 12000, // app drains for 10s on SIGTERM, then pm2 sends SIGKILL at 12s
      max_memory_restart: '1G',
      time: true,
      merge_logs: true,
      out_file: `${LOGS}/backend.out.log`,
      error_file: `${LOGS}/backend.err.log`,
      env: { NODE_ENV: 'development' },
      env_production: { NODE_ENV: 'production', PORT: 5000 },
    },
    {
      name: 'studently-web',
      cwd: `${ROOT}/frontend`,
      script: 'server.js', // custom Next server; runs in dev mode unless NODE_ENV=production
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      min_uptime: '10s',
      max_restarts: 20,
      restart_delay: 2000,
      kill_timeout: 5000,
      max_memory_restart: '1G',
      time: true,
      merge_logs: true,
      out_file: `${LOGS}/web.out.log`,
      error_file: `${LOGS}/web.err.log`,
      env: { NODE_ENV: 'development' },
      env_production: { NODE_ENV: 'production', PORT: 3000, HOST: '127.0.0.1' },
    },
  ],
};
