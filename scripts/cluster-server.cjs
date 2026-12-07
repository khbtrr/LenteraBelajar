const cluster = require('node:cluster');
const os = require('node:os');
const path = require('node:path');

const requestedWorkers = Number(process.env.WEB_CONCURRENCY);
const defaultWorkers = Math.min(Math.max(os.availableParallelism ? os.availableParallelism() : os.cpus().length, 1), 4);
const workerCount = Number.isInteger(requestedWorkers) && requestedWorkers > 0 ? requestedWorkers : defaultWorkers;

if (workerCount <= 1 || !cluster.isPrimary) {
  require(path.join(process.cwd(), 'server.js'));
} else {
  let shuttingDown = false;
  console.log(`[cluster] Master ${process.pid} starting ${workerCount} Next.js workers`);

  for (let i = 0; i < workerCount; i++) {
    cluster.fork();
  }

  cluster.on('exit', (worker, code, signal) => {
    if (shuttingDown) return;
    console.error(`[cluster] Worker ${worker.process.pid} exited (code=${code}, signal=${signal}). Restarting...`);
    cluster.fork();
  });

  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[cluster] Received ${signal}, shutting down workers...`);
    for (const id of Object.keys(cluster.workers || {})) {
      const worker = cluster.workers[id];
      if (worker) worker.kill(signal);
    }
    setTimeout(() => process.exit(0), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
