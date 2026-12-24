import { Pool } from 'pg';
import * as Y from 'yjs';

export const db = new Pool({ connectionString: process.env.DATABASE_URL });
const COMPACT_AFTER = 200;

/** Board state = latest snapshot + all updates saved after it. */
export async function loadState(boardId: string): Promise<Uint8Array[]> {
  // one statement, so compaction cannot slip between two reads
  const { rows } = await db.query(
    `(select data from board_snapshots where board_id=$1 order by id desc limit 1)
     union all (select data from board_updates where board_id=$1)`, [boardId]);
  return rows.map(r => r.data);
}

export async function saveUpdate(boardId: string, update: Uint8Array) {
  await db.query('insert into board_updates(board_id,data) values($1,$2)', [boardId, Buffer.from(update)]);
  const { rows } = await db.query('select count(*)::int as n from board_updates where board_id=$1', [boardId]);
  if (rows[0].n >= COMPACT_AFTER) await compact(boardId);
}

/** Merge old snapshot + updates into a new snapshot, atomically. */
async function compact(boardId: string) {
  const c = await db.connect();
  try {
    await c.query('begin');
    await c.query('select pg_advisory_xact_lock(hashtext($1))', [boardId]);
    const ups = (await c.query('select id,data from board_updates where board_id=$1', [boardId])).rows;
    if (ups.length) {
      const snap = (await c.query(
        'select data from board_snapshots where board_id=$1 order by id desc limit 1', [boardId])).rows;
      const merged = Y.mergeUpdates([...snap, ...ups].map(r => r.data));
      await c.query('insert into board_snapshots(board_id,data) values($1,$2)', [boardId, Buffer.from(merged)]);
      await c.query('delete from board_updates where id = any($1::bigint[])', [ups.map(r => r.id)]);
    }
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}