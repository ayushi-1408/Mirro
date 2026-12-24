import { Component, Input, OnDestroy, signal } from '@angular/core';
import type { Board } from './board';
import { API } from './config';

@Component({
  selector: 'app-comments',
  template: `
    <aside class="bar" style="top:76px;left:16px;width:240px;flex-direction:column;align-items:stretch">
      @for (n of notes(); track n.id) { <span class="muted">{{ n.body }}</span> }
      @if (board.selected()) {
        @for (c of comments(); track c.id) {
          <span [style.margin-left.px]="c.parent_id ? 16 : 0"><b>{{ c.name }}</b> {{ c.body }}
            <button (click)="parent = c.id">Reply</button></span>
        }
        <input #t placeholder="Comment, or mention with &#64;name" />
        <button (click)="send(t)">Post</button>
      } @else { <span class="muted">Select a shape to comment</span> }
    </aside>`,
})
export class Comments implements OnDestroy {
  @Input({ required: true }) board!: Board;
  comments = signal<any[]>([]);
  notes = signal<any[]>([]);
  parent?: number;
  private timer = setInterval(() => this.load(), 3000);

  ngOnDestroy() { clearInterval(this.timer); }

  private call(path: string, body?: unknown) {
    return fetch(API + path, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.board.params.get('token')}` } });
  }

  async load() {
    const base = `/boards/${this.board.params.get('board')}/comments`, id = this.board.selected();
    const n = await this.call('/notifications');
    if (n.ok) this.notes.set(await n.json());
    const c = id ? await this.call(`${base}?objectId=${id}`) : null;
    this.comments.set(c?.ok ? await c.json() : []);
  }

  async send(input: HTMLInputElement) {
    if (!input.value.trim()) return;
    await this.call(`/boards/${this.board.params.get('board')}/comments`,
      { objectId: this.board.selected(), body: input.value, parentId: this.parent?.toString() });
    input.value = '';
    this.parent = undefined;
    await this.load();
  }
}