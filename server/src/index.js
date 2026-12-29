import { createApp } from './app.js';

const { app, db, config } = createApp();

const server = app.listen(config.port, config.host, (err) => {
  if (err) {
    console.error(`[EduDesk] Nie można uruchomić serwera: ${err.message}`);
    process.exit(1);
  }
  console.log(`[EduDesk] Serwer działa na http://${config.host}:${config.port} (tryb: ${config.nodeEnv})`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
