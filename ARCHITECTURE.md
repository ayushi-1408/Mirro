# Architecture
```mermaid
flowchart LR
  Web[Angular canvas] -- WebSocket, Yjs --> Sync[Node sync server]
  Web -- REST --> API[Spring Boot API]
  API -- internal HTTP --> Sync
  Sync --> DB[(PostgreSQL)]
  API --> DB
  Sync -- prompt --> LLM[Gemini]
```

## Conflicts
Each object is a Y.Map. Edits to different fields both survive. Concurrent edits to one field resolve to the same value on every client. Offline edits are kept in IndexedDB and merged on reconnect.

## Storage
Each change is appended to board_updates. At 200, they are merged with the latest snapshot into a new row in board_snapshots. Loading reads the latest snapshot plus later updates. Restore writes the old state as a new edit.

## Undoable AI
The result is one Yjs transaction. It records created ids and moved positions in a shared array, so any editor can undo it. Notes moved since are left where they are.

## Security
The API checks the role on each request. The sync server drops writes from read-only sockets.

## Trade-offs
AI runs in the sync server instead of a separate worker. There is one sync instance. Plain SQL is used instead of JPA.