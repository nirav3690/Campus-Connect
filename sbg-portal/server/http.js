const { readFile, realpath, stat } = require('node:fs/promises');
const path = require('node:path');
const config = require('./config');

class RequestError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

function sendJSON(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
}

function redirect(res, location, headers = {}) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...headers });
  res.end();
}

function encodeCsvCell(value) {
  const cell = String(value ?? '');
  const guarded = /^[\s]*[=+@-]|^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
  return `"${guarded.replaceAll('"', '""')}"`;
}

function sendCSV(res, filename, columns, rows) {
  const body = [columns, ...rows].map(row => row.map(encodeCsvCell).join(',')).join('\r\n');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename.replaceAll('"', '')}"`,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJSON(req, limit = 16384) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Send JSON to this endpoint.');
  }
  if (Number(req.headers['content-length']) > limit) throw new RequestError(413, 'This request is too large.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'This request is too large.');
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid object');
    return parsed;
  } catch {
    throw new RequestError(400, 'The request body must be a JSON object.');
  }
}

function textField(body, field, limit, { required = false, label = field } = {}) {
  const value = body[field] ?? '';
  if (typeof value !== 'string' || value.trim().length > limit || (required && !value.trim())) {
    throw new RequestError(422, `Enter a valid ${label} (maximum ${limit} characters).`);
  }
  return value.trim();
}

function linkField(body, field) {
  const value = textField(body, field, 600);
  if (!value) return '';
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new RequestError(422, `Enter a complete ${field} URL.`);
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new RequestError(422, `Use an HTTP or HTTPS ${field} URL.`);
  }
  return url.href;
}

function dayField(value) {
  if (!/^20\d\d-\d{2}-\d{2}$/.test(value)) throw new RequestError(422, 'Choose a valid event date.');
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RequestError(422, 'Choose a valid event date.');
  }
  return value;
}

function resolveOrigin(req) {
  if (config.publicOrigin) return config.publicOrigin;
  const proto = config.trustProxy && req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https' ? 'https' : 'http';
  return `${proto}://${req.headers.host}`;
}

async function serveStaticFile(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new RequestError(405, 'Method unavailable.');
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  const ext = path.extname(name).toLowerCase();
  let target;
  try {
    if (config.staticFiles.has(name)) {
      target = path.join(config.root, name);
    } else if (/^assets\/[\w./-]+$/.test(name) && ['.png', '.jpeg', '.jpg', '.webp', '.avif', '.gif', '.svg'].includes(ext)) {
      target = await realpath(path.resolve(config.root, name));
      const relative = path.relative(await realpath(config.assetsRoot), target);
      if (relative.startsWith('..') || path.isAbsolute(relative)) target = null;
    }
    if (!target || !(await stat(target)).isFile()) throw new Error('File unavailable');
    const file = await readFile(target);
    res.writeHead(200, {
      'Content-Type': config.mimeTypes[ext] || 'application/octet-stream',
      'Content-Length': file.length,
      'Cache-Control': 'no-cache'
    });
    res.end(req.method === 'HEAD' ? undefined : file);
  } catch {
    throw new RequestError(404, 'This file is unavailable.');
  }
}

module.exports = {
  RequestError,
  sendJSON,
  redirect,
  sendCSV,
  readJSON,
  textField,
  linkField,
  dayField,
  resolveOrigin,
  serveStaticFile
};

