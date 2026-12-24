import test from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API ?? 'http://localhost:8080/api';
const call = (path, method = 'GET', token, body) => fetch(API + path, {
  method, body: body && JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) } });
const note = { type: 'sticky', x: 0, y: 0, w: 100, h: 100, text: 'a' };

async function setup() {
  const s = await (await call('/eval/session', 'POST')).json();
  return { s, base: `/boards/${s.board_id}/objects` };
}
const list = async (base, token) => (await (await call(base, 'GET', token)).json()).objects;

test('only owners and editors can write', async () => {
  const { s, base } = await setup();
  for (const [role, status] of [['owner', 200], ['editor', 200], ['commenter', 403], ['viewer', 403]])
    assert.equal((await call(base, 'POST', s[`${role}_token`], note)).status, status, role);
});

test('no token and other boards are rejected', async () => {
  const a = await setup(), b = await setup();
  assert.equal((await call(a.base)).status, 401);
  assert.equal((await call(a.base, 'GET', b.s.owner_token)).status, 403);
});

test('50 concurrent creates lose nothing', async () => {
  const { s, base } = await setup();
  await Promise.all(Array.from({ length: 50 }, () => call(base, 'POST', s.editor_token, note)));
  assert.equal((await list(base, s.viewer_token)).length, 50);
});

test('concurrent edits to different fields both survive', async () => {
  const { s, base } = await setup();
  const { id } = await (await call(base, 'POST', s.owner_token, note)).json();
  await Promise.all([
    call(`${base}/${id}`, 'PATCH', s.owner_token, { x: 300 }),
    call(`${base}/${id}`, 'PATCH', s.editor_token, { text: 'b' })]);
  const [obj] = await list(base, s.owner_token);
  assert.deepEqual([obj.x, obj.text], [300, 'b']);
});

test('invalid fields are rejected', async () => {
  const { s, base } = await setup();
  assert.equal((await call(base, 'POST', s.owner_token, { ...note, type: 'star' })).status, 400);
});

test('commenters can comment, viewers cannot', async () => {
  const { s, base } = await setup();
  const { id } = await (await call(base, 'POST', s.owner_token, note)).json();
  const url = `/boards/${s.board_id}/comments`, body = { objectId: id, body: 'Looks good' };
  assert.equal((await call(url, 'POST', s.commenter_token, body)).status, 200);
  assert.equal((await call(url, 'POST', s.viewer_token, body)).status, 403);
});