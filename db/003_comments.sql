create table comments (id bigserial primary key, board_id uuid references boards on delete cascade,
  object_id uuid not null, parent_id bigint references comments, author uuid references users,
  body text not null, created_at timestamptz default now());
create table notifications (id bigserial primary key, user_id uuid references users,
  body text not null, created_at timestamptz default now());