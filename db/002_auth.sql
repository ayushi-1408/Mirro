alter table users add column email text unique, add column password_hash text;
create table workspaces (id uuid primary key default gen_random_uuid(), name text not null,
  owner_id uuid references users);
alter table boards add column workspace_id uuid references workspaces;
create table share_links (token uuid primary key default gen_random_uuid(),
  board_id uuid references boards on delete cascade,
  role text not null check (role in ('editor','commenter','viewer')));
  