create table users (id uuid primary key, name text not null);
create table boards (id uuid primary key, name text not null);
create table board_members (
  board_id uuid references boards on delete cascade,
  user_id uuid references users on delete cascade,
  role text not null check (role in ('owner','editor','commenter','viewer')),
  primary key (board_id, user_id));
-- every Yjs change is appended here
create table board_updates (id bigserial primary key, board_id uuid references boards on delete cascade, data bytea not null);
-- compacted full states; old rows can become version history
create table board_snapshots (id bigserial primary key, board_id uuid references boards on delete cascade,
  data bytea not null, created_at timestamptz default now());
create index on board_updates (board_id);
create index on board_snapshots (board_id, id desc);