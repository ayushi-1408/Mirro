import express from 'express';
import http from 'http';
import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { WebSocketServer } from 'ws';
import * as Y from 'yjs';
import { db, loadState, saveUpdate } from './store';
import { registerFeatures } from './features';
const { setupWSConnection, setPersistence, getYDoc } = require('y-websocket/bin/utils');

// ---- persistence ----
const loaded = new WeakMap<Y.Doc, Promise<void>>();
setPersistence({
  bindState: (boardId: string, doc: Y.Doc) => {
    doc.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin !== 'db') saveUpdate(boardId, u).catch(console.error);
    });
    loaded.set(doc, loadState(boardId)
      .then(list => list.forEach(u => Y.applyUpdate(doc, u, 'db')))
      .catch(console.error));
  },
  writeState: async (_id: string, doc: Y.Doc) => { await loaded.get(doc); },
});

async function openDoc(boardId: string): Promise<Y.Doc> {
  const doc: Y.Doc = getYDoc(boardId);
  await loaded.get(doc);
  return doc;
}

// ---- internal HTTP bridge (only the Spring API knows the secret) ----
const app = express();
app.use(express.json());
app.use('/internal', (req, res, next) => {
  if (req.headers['x-internal-secret'] !== process.env.INTERNAL_SECRET) return void res.sendStatus(401);
  next();
});
const objectsOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('objects');

app.get('/internal/boards/:board/objects', async (req, res) => {
  const all = objectsOf(await openDoc(req.params.board)).toJSON();
  res.json({ objects: Object.entries(all).map(([id, o]) => ({ ...(o as object), id })) });
});
app.post('/internal/boards/:board/objects', async (req, res) => {
  const id = randomUUID();
  objectsOf(await openDoc(req.params.board)).set(id, new Y.Map(Object.entries(req.body)));
  res.json({ id });
});
app.put('/internal/boards/:board/objects/:id', async (req, res) => {
  const doc = await openDoc(req.params.board);
  const obj = objectsOf(doc).get(req.params.id);
  if (!obj) return void res.sendStatus(404);
  // field by field, so edits to different fields never overwrite each other
  doc.transact(() => Object.entries(req.body).forEach(([k, v]) => obj.set(k, v)));
  res.json({ id: req.params.id });
});

// ---- WebSocket for browsers: ws://host:1234/<boardId>?token=... ----
registerFeatures(app, openDoc);
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', async (req, socket, head) => {
  try {
    const url = new URL(req.url!, 'http://x');
    const boardId = url.pathname.slice(1);
    const claims = jwt.verify(url.searchParams.get('token') ?? '', process.env.JWT_SECRET!,
      { algorithms: ['HS256'] }) as jwt.JwtPayload;
    const { rows } = await db.query(
      'select role from board_members where board_id=$1 and user_id=$2', [boardId, claims.sub]);
    if (!rows.length) return void socket.destroy();
    const canWrite = ['owner', 'editor'].includes(rows[0].role);

    wss.handleUpgrade(req, socket, head, conn => {
      if (!canWrite) {
        const on = conn.on.bind(conn);
        // message type 0 = sync; subtype 0 = "send me state". Other sync messages are writes.
        conn.on = ((event: string, fn: (...a: any[]) => void) =>
          on(event, event !== 'message' ? fn : (data: ArrayBuffer) => {
            const b = new Uint8Array(data);
            if (!(b[0] === 0 && b[1] !== 0)) fn(data);
          })) as typeof conn.on;
      }
      setupWSConnection(conn, req, { docName: boardId });
    });
  } catch {
    socket.destroy();
  }
});

server.listen(Number(process.env.PORT ?? 1234), () => console.log('sync started'));