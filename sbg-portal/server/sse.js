const { revision } = require('./db');
const { RequestError } = require('./http');

const listeners = new Set();

function broadcast() {
  const update = `id: ${revision()}\ndata: ${revision()}\n\n`;
  for (const listener of listeners) {
    if (!listener.write(update)) listener.end();
  }
}

function subscribe(res) {
  if (listeners.size >= 100) throw new RequestError(503, 'The live feed is busy.');
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no'
  });
  res.write(`retry: 3000\nid: ${revision()}\ndata: ${revision()}\n\n`);
  listeners.add(res);
  const heartbeat = setInterval(() => {
    if (!res.write(': keepalive\n\n')) res.end();
  }, 25000);
  heartbeat.unref?.();
  res.on('close', () => {
    listeners.delete(res);
    clearInterval(heartbeat);
  });
  res.on('error', () => res.destroy());
}

function closeSseListeners() {
  for (const listener of listeners) {
    try { listener.end(); } catch {}
  }
  listeners.clear();
}

module.exports = { subscribe, broadcast, closeSseListeners };
