import fs from 'node:fs';
const API = 'http://localhost:8080/api';
const call = async (path, method = 'GET', token, body) => {
  const res = await fetch(API + path, { method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) } });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`);
  return res.json();
};

if (process.argv[2] !== 'check') {
  const s = await call('/eval/session', 'POST');
  const base = `/boards/${s.board_id}/objects`;
  const { id } = await call(base, 'POST', s.owner_token, { type: 'sticky', x: 0, y: 0, w: 100, h: 100, text: 'save me' });
  for (let x = 1; x <= 210; x++) await call(`${base}/${id}`, 'PATCH', s.owner_token, { x });
  fs.writeFileSync('test/last.json', JSON.stringify({ base, token: s.owner_token }));
  console.log('Saved. Now restart sync.');
} else {
  const { base, token } = JSON.parse(fs.readFileSync('test/last.json'));
  console.log((await call(base, 'GET', token)).objects);
}