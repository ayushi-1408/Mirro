import { SYNC } from './config';
import { Component, Input, OnInit, signal } from '@angular/core';
import type { Board } from './board';
import { addTemplate, exportBoard } from './export';
@Component({
  selector: 'app-panel',
  template: ` <aside class="bar side">
    <button (click)="ai('cluster')">Cluster notes</button>
    <input #p placeholder="Describe a diagram" />
    <button (click)="ai('diagram', p.value)">Draw diagram</button>
    <button (click)="ai('summary')">Summarise</button>
    <button (click)="undoAi()">Undo AI</button>
    <span class="muted">{{ status() }}</span>
    <button (click)="save()">Save version</button>
    <button (click)="load()">History</button>
    <button (click)="export('png')">Export PNG</button>
    <button (click)="export('svg')">Export SVG</button>
    <button (click)="export('pdf')">Export PDF</button>
    <button (click)="template('retro')">Retro template</button>
    <button (click)="template('journey')">User journey</button>
    @for (v of versions(); track v.id) {
      <button (click)="restore(v.id)">Restore {{ time(v.created_at) }}</button>
    }
  </aside>`,
})
export class Panel implements OnInit {
  export(type: 'svg' | 'png' | 'pdf') {
    exportBoard(this.board, type);
  }
  template(name: 'retro' | 'journey') {
    addTemplate(this.board, name);
  }
  @Input({ required: true }) board!: Board;
  status = signal('');
  versions = signal<{ id: string; created_at: string }[]>([]);

  ngOnInit() {
    const map = this.board.doc.getMap<string>('ai');
    map.observe(() => this.status.set(map.get('status') ?? ''));
  }

  private call(path: string, method = 'GET', body?: unknown) {
    const p = this.board.params;
    return fetch(`${SYNC}/boards/${p.get('board')}${path}`, {
      method,
      body: body ? JSON.stringify(body) : undefined,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.get('token')}` },
    });
  }

  async ai(kind: string, prompt = '') {
    const res = await this.call('/ai', 'POST', { kind, prompt, ids: this.board.picked() });
    if (!res.ok) this.status.set('You need editor access and a board link');
  }

  undoAi() {
    const runs = this.board.doc.getArray<any>('aiRuns');
    if (!runs.length) return;
    const last = runs.get(runs.length - 1);
    this.board.doc.transact(() => {
      last.created.forEach((id: string) => this.board.objects.delete(id));
      Object.entries<any>(last.moved).forEach(([id, m]) => {
        const o = this.board.objects.get(id);
        // only move back notes nobody has moved since
        if (o && o.get('x') === m.to[0] && o.get('y') === m.to[1]) {
          o.set('x', m.from[0]);
          o.set('y', m.from[1]);
        }
      });
      runs.delete(runs.length - 1);
    }, 'me');
  }

  async save() {
    await this.call('/versions', 'POST');
    await this.load();
  }
  async load() {
    const res = await this.call('/versions');
    if (res.ok) this.versions.set(await res.json());
  }
  async restore(id: string) {
    await this.call(`/versions/${id}/restore`, 'POST');
  }
  time(t: string) {
    return new Date(t).toLocaleTimeString();
  }
}
