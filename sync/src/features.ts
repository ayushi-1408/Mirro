import type { Express, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import * as Y from 'yjs';
import { db } from './store';

async function llm(instruction: string, data: unknown): Promise<any> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ generationConfig: { responseMimeType: 'application/json' },
        contents: [{ parts: [{ text: `${instruction}\nInput: ${JSON.stringify(data)}` }] }] }) });
    const body: any = await res.json();
    return JSON.parse(body.candidates[0].content.parts[0].text);
  } catch (e) { console.error('LLM failed, using fallback', e); return null; }
}

async function run(doc: Y.Doc, kind: string, prompt: string, ids: string[]) {
  const status = doc.getMap('ai'), objects = doc.getMap<Y.Map<any>>('objects');
  status.set('status', `AI ${kind}: thinking…`);
  const all = [...objects.entries()].map(([id, m]) => ({ ...m.toJSON(), id }) as any);
  const picked = all.filter(o => o.type === 'sticky' && (!ids.length || ids.includes(o.id)));
  let out: any;
  if (kind === 'cluster') {
    out = await llm('Group notes into themes. JSON: {"themes":[{"title":"","ids":[""]}]}',
      picked.map(o => ({ id: o.id, text: o.text })));
    if (!Array.isArray(out?.themes)) {
      const groups: Record<string, string[]> = {};
      picked.forEach(o => (groups[String(o.text).split(' ')[0].toLowerCase()] ??= []).push(o.id));
      out = { themes: Object.entries(groups).map(([title, ids]) => ({ title, ids })) };
    }
  } else if (kind === 'diagram') {
    out = await llm('Design a diagram, max 10 nodes. JSON: {"nodes":[{"id":"","label":""}],"edges":[{"from":"","to":""}]}', prompt);
    if (!Array.isArray(out?.nodes)) {
      const labels = /url|short/i.test(prompt) ? ['Client', 'API', 'ID generator', 'Database']
        : ['Client', 'API', 'Service', 'Database'];
      out = { nodes: labels.map(l => ({ id: l, label: l })),
        edges: labels.slice(1).map((l, i) => ({ from: labels[i], to: l })) };
    }
  } else {
    const notes = all.map(o => o.text).filter(Boolean);
    out = await llm('Summarise this whiteboard. JSON: {"summary":"","actions":[""]}', notes)
      ?? { summary: `Board has ${notes.length} items`, actions: notes.filter(t => /todo|fix|add/i.test(t)) };
  }

  const created: string[] = [], moved: Record<string, { from: number[]; to: number[] }> = {};
  const top = Math.max(0, ...all.map(o => (o.y || 0) + (o.h || 0))) + 80;
  const add = (o: object) => {
    const id = randomUUID();
    objects.set(id, new Y.Map<any>(Object.entries(o)));
    created.push(id);
    return id;
  };
  doc.transact(() => {   // one transaction: everyone sees the whole result at once
    if (kind === 'cluster') {
      out.themes.forEach((t: any, col: number) => {
        const notes = (t.ids ?? []).filter((id: string) => picked.some(p => p.id === id) && !moved[id]);
        const x = col * 220;
        add({ type: 'text', text: String(t.title), x, y: top, w: 200, h: 32 });
        add({ type: 'frame', text: '', x, y: top + 40, w: 200, h: notes.length * 128 + 16 });
        notes.forEach((id: string, row: number) => {
          const m = objects.get(id)!, to = [x + 20, top + 56 + row * 128];
          moved[id] = { from: [m.get('x'), m.get('y')], to };
          m.set('x', to[0]); m.set('y', to[1]);
        });
      });
    } else if (kind === 'diagram') {
      const map = new Map<string, string>();
      out.nodes.slice(0, 10).forEach((n: any, i: number) => map.set(n.id, add({ type: 'rect',
        text: String(n.label), x: (i % 4) * 240, y: top + Math.floor(i / 4) * 180, w: 160, h: 80 })));
      (out.edges ?? []).forEach((e: any) => {
        if (map.has(e.from) && map.has(e.to))
          add({ type: 'connector', from: map.get(e.from), to: map.get(e.to), x: 0, y: 0, w: 0, h: 0 });
      });
    } else {
      const text = [String(out.summary), 'Action items:', ...(out.actions ?? []).map((a: any) => `• ${a}`)];
      text.flatMap(t => t.match(/.{1,60}(\s|$)|.{1,60}/g) ?? [])
        .forEach((line, i) => add({ type: 'text', text: line.trim(), x: 0, y: top + i * 32, w: 520, h: 30 }));
    }
    doc.getArray('aiRuns').push([{ created, moved }]);
    status.set('status', `AI ${kind}: done`);
  });
}

export function registerFeatures(app: Express, openDoc: (id: string) => Promise<Y.Doc>) {
  app.use('/boards', (req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' });
    if (req.method === 'OPTIONS') return void res.sendStatus(204);
    next();
  });
  const guard = (write: boolean, fn: (req: Request, res: Response) => Promise<unknown>) =>
    async (req: Request, res: Response) => {
      try {
        const token = (req.headers.authorization ?? '').replace('Bearer ', '');
        const { sub } = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ['HS256'] }) as jwt.JwtPayload;
        const { rows } = await db.query('select role from board_members where board_id=$1 and user_id=$2',
          [req.params.board, sub]);
        if (!rows.length || (write && !['owner', 'editor'].includes(rows[0].role))) return void res.sendStatus(403);
        await fn(req, res);
      } catch (e) { console.error(e); if (!res.headersSent) res.sendStatus(400); }
    };

  app.post('/boards/:board/ai', guard(true, async (req: any, res) => {
    const doc = await openDoc(req.params.board);
    const { kind, prompt = '', ids = [] } = req.body;
    if (!['cluster', 'diagram', 'summary'].includes(kind)) return res.sendStatus(400);
    res.sendStatus(202);   // reply now, work in the background
    run(doc, kind, String(prompt), ids).catch(e => {
      console.error(e);
      doc.getMap('ai').set('status', 'AI failed, try again');
    });
  }));

  app.get('/boards/:board/versions', guard(false, async (req, res) => {
    const { rows } = await db.query(
      'select id, created_at from board_snapshots where board_id=$1 order by id desc limit 10', [req.params.board]);
    res.json(rows);
  }));
  app.post('/boards/:board/versions', guard(true, async (req: any, res) => {
    const state = Y.encodeStateAsUpdate(await openDoc(req.params.board));
    await db.query('insert into board_snapshots(board_id,data) values($1,$2)', [req.params.board, Buffer.from(state)]);
    res.sendStatus(201);
  }));
  app.post('/boards/:board/versions/:id/restore', guard(true, async (req: any, res) => {
    const { rows } = await db.query('select data from board_snapshots where board_id=$1 and id=$2',
      [req.params.board, req.params.id]);
    if (!rows.length) return res.sendStatus(404);
    const old = new Y.Doc();
    Y.applyUpdate(old, rows[0].data);
    const doc = await openDoc(req.params.board), objects = doc.getMap<Y.Map<any>>('objects');
    doc.transact(() => {   // restore is a new edit, so every browser receives it
      objects.clear();
      old.getMap<Y.Map<any>>('objects').forEach((m, id) =>
        objects.set(id, new Y.Map<any>(Object.entries(m.toJSON()))));
    });
    res.sendStatus(200);
  }));
}