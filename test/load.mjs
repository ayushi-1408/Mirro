const API = 'http://localhost:8080/api';
const s = await (await fetch(`${API}/eval/session`, { method: 'POST' })).json();
const url = `${API}/boards/${s.board_id}/objects`;
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${s.owner_token}` };
for (let i = 0; i < 2000; i += 20) {
  await Promise.all(Array.from({ length: 20 }, (_, j) => fetch(url, { method: 'POST', headers,
    body: JSON.stringify({ type: 'sticky', x: ((i + j) % 50) * 180, y: Math.floor((i + j) / 50) * 130,
      w: 160, h: 112, text: `Note ${i + j}` }) })));
}
console.time('load');
const { objects } = await (await fetch(url, { headers })).json();
console.timeEnd('load');
console.log(objects.length, `http://localhost:4200/?board=${s.board_id}&token=${s.owner_token}`);