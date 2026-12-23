import net from 'node:net';
import tls from 'node:tls';
import { after } from 'node:test';
import assert from 'node:assert/strict';
let attempts = 0;
function blocked() {
  attempts++;
  throw new Error('Network disabled in offline tests');
}
net.Socket.prototype.connect = blocked;
tls.connect = blocked;
globalThis.fetch = blocked;
after(() => assert.equal(attempts, 0, 'unexpected network attempts'));
