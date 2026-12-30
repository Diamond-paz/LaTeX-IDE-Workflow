/* A web page anywhere can try to open a WebSocket on this computer. It must not
   reach the ink service, which reads and writes files and opens them. */
'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const { startServer } = require('./helpers');

/** The status of the answer to a connection from a page of `origin`: 101 if it is accepted */
const connectFrom = (port, origin) => new Promise((resolve, reject) => {
  const req = http.request({
    host: '127.0.0.1',
    port,
    headers: {
      Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13',
      ...(origin === undefined ? {} : { Origin: origin }),
    },
  });
  req.on('error', reject);
  req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
  req.on('upgrade', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
  req.end();
});

test('programs and pages of this computer may connect, other pages may not', async (t) => {
  const { port } = await startServer(t);
  for (const origin of [undefined, 'http://127.0.0.1:52413', 'http://localhost:3000', 'http://[::1]:8080', 'https://localhost']) {
    assert.equal(await connectFrom(port, origin), 101, `${origin}`);
  }
  for (const origin of [
    'https://example.com', 'http://example.com:41937', 'http://127.0.0.1.example.com', 'http://localhost.example.com', 'http://192.168.1.5',
    'http://example.com#127.0.0.1', 'https://127.0.0.1@example.com', 'null', 'file://', '',
  ]) {
    assert.equal(await connectFrom(port, origin), 403, `"${origin}"`);
  }
});
