import assert from 'node:assert/strict';
const API = 'http://localhost:8080/api';
const call = (path, method = 'GET', token, body) => fetch(API + path, {
  method, body: body && JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) } });

const s = await (await call('/eval/session', 'POST')).json();
const base = `/boards/${s.board_id}/objects`;
const note = { type: 'sticky', x: 10, y: 20, w: 100, h: 100, text: 'hello' };
const { id } = await (await call(base, 'POST', s.editor_token, note)).json();
assert.equal((await call(`${base}/${id}`, 'PATCH', s.owner_token, { x: 50 })).status, 200);
const { objects } = await (await call(base, 'GET', s.viewer_token)).json();
assert.equal(objects[0].x, 50);
assert.equal(objects[0].text, 'hello');
assert.equal((await call(base, 'POST', s.viewer_token, note)).status, 403);
assert.equal((await call(base, 'POST', s.commenter_token, note)).status, 403);
console.log('All checks passed');