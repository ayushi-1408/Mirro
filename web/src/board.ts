import { WS } from './config';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import { Component, ElementRef, ViewChild, signal } from '@angular/core';
import { Panel } from './panel';
import { Comments } from './comments';

interface Shape {
  id: string; type: string; x: number; y: number; w: number; h: number;
  text?: string; from?: string; to?: string
}
interface Cursor { id: number; name: string; x: number; y: number }

@Component({
  selector: 'app-root',
  imports: [Panel, Comments],
  host: { '(window:keydown)': 'key($event)' },
  template: `
    <svg class="canvas" (pointerdown)="down($event)" (pointermove)="move($event)"
         (pointerup)="up()" (wheel)="wheel($event)">
      <svg:defs>
        <svg:pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"
          [attr.patternTransform]="transform()">
          <svg:circle class="dot" cx="2" cy="2" r="1.5" />
        </svg:pattern>
      </svg:defs>
      <svg:rect width="100%" height="100%" fill="url(#dots)" />
      <svg:g [attr.transform]="transform()">
      <svg:defs>
  <svg:marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8"
    markerHeight="8" orient="auto"><svg:path class="head" d="M0 0L10 5L0 10z" /></svg:marker>
</svg:defs>
@for (l of lines(); track l.id) {
  <svg:line class="link" [class.selected]="selected() === l.id" marker-end="url(#arrow)"
    [attr.x1]="l.x1" [attr.y1]="l.y1" [attr.x2]="l.x2" [attr.y2]="l.y2"
    (pointerdown)="pick($event, l.id)" />
}
        @for (s of visible(); track s.id) {
          <svg:g [attr.class]="'shape ' + s.type + (selected() === s.id || picked().includes(s.id) ? ' selected' : '')"
                 (pointerdown)="grab($event, s)" (dblclick)="startEdit(s)">
            @if (s.type === 'ellipse') {
              <svg:ellipse class="body" [attr.cx]="s.x + s.w / 2" [attr.cy]="s.y + s.h / 2"
                [attr.rx]="s.w / 2" [attr.ry]="s.h / 2" />
            } @else {
              <svg:rect class="body" rx="8" [attr.x]="s.x" [attr.y]="s.y"
                [attr.width]="s.w" [attr.height]="s.h" />
            }
            @if (editing() === s.id) {
              <svg:foreignObject [attr.x]="s.x + 8" [attr.y]="s.y + s.h / 2 - 16"
                                 [attr.width]="s.w - 16" height="32">
                <input #editor class="editor" [value]="s.text ?? ''" aria-label="Shape text"
                  (input)="type(s.id, $event)" (blur)="editing.set('')"
                  (pointerdown)="$event.stopPropagation()" (dblclick)="$event.stopPropagation()"
                  (keydown)="editorKey($event)" />
              </svg:foreignObject>
            } @else {
              <svg:text [attr.x]="s.x + s.w / 2" [attr.y]="s.y + s.h / 2"
                text-anchor="middle" dominant-baseline="middle">{{ s.text }}</svg:text>
            }
          </svg:g>
        }
          @for (s of visible(); track s.id) {
  @if (selected() === s.id) {
    <svg:circle class="handle" r="7" [attr.cx]="s.x + s.w" [attr.cy]="s.y + s.h"
      (pointerdown)="startResize($event, s)" />
  }
}
        @for (c of cursors(); track c.id) {
          <svg:text class="cursor" [attr.x]="c.x" [attr.y]="c.y">▲ {{ c.name }}</svg:text>
        }
      </svg:g>
    </svg>

    <header class="bar top">
      <span class="brand">Mirro</span>
      <div class="group">
        <span class="muted">{{ online() ? 'Connected' : 'Offline' }}</span>
        <button (click)="toggleTheme()">{{ theme() === 'dark' ? 'Light theme' : 'Dark theme' }}</button>
      </div>
    </header>

    <nav class="bar tools">
      @for (t of types; track t.type) { <button (click)="add(t.type)">{{ t.label }}</button> }
      <button (click)="connectFrom.set(selected())">
  {{ connectFrom() ? 'Click a target' : 'Connect' }}
</button>
      <button (click)="undo.undo()">Undo</button>
      <button (click)="undo.redo()">Redo</button>
      <button (click)="remove()">Delete</button>
      <button (click)="reset()" title="Reset view">{{ percent() }}%</button>
    </nav>

    @if (!shapes().length) {
      <p class="empty">Add a sticky note from the toolbar. Drag to pan, scroll to zoom,
        double-click a shape to edit its text.</p>
    }
        <app-comments [board]="self" />
        <app-panel [board]="self" />`,
})
export class Board {
  types = [
    { type: 'sticky', label: 'Sticky note' }, { type: 'rect', label: 'Rectangle' },
    { type: 'ellipse', label: 'Ellipse' }, { type: 'text', label: 'Text' }, { type: 'frame', label: 'Frame' },
  ];
  shapes = signal<Shape[]>([]);
  cursors = signal<Cursor[]>([]);
  selected = signal('');
  online = signal(false);
  theme = signal(localStorage.getItem('theme')
    ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  pan = signal({ x: 0, y: 0 });
  zoom = signal(1);
  drag?: { id?: string; dx: number; dy: number; sx: number; sy: number; moved?: boolean; resize?: boolean; };
  editing = signal('');

  @ViewChild('editor') set editor(el: ElementRef<HTMLInputElement> | undefined) {
    el?.nativeElement.focus();
    el?.nativeElement.select();
  }


  params = new URLSearchParams(location.search);
  doc = new Y.Doc();
  self: Board = this;
  picked = signal<string[]>([]);

  objects = this.doc.getMap<Y.Map<any>>('objects');
  private provider?: WebsocketProvider;
  undo = new Y.UndoManager(this.objects, { trackedOrigins: new Set(['me']) });

  constructor() {
    document.documentElement.dataset['theme'] = this.theme();
    this.objects.observeDeep(() => this.shapes.set(
      [...this.objects.entries()].map(([id, m]) => ({ ...m.toJSON(), id }) as Shape)));

    const board = this.params.get('board');
    if (!board) return;
    new IndexeddbPersistence(board, this.doc);
    this.provider = new WebsocketProvider('WS', board, this.doc,
      { params: { token: this.params.get('token') ?? '' }, disableBc: true });
    this.provider.on('status', (e: { status: string }) => this.online.set(e.status === 'connected'));

    const aw = this.provider.awareness;
    aw.setLocalStateField('name', this.params.get('name') ?? 'Guest');
    aw.on('change', () => this.cursors.set([...aw.getStates()]
      .filter(([id, s]) => id !== this.doc.clientID && s['cursor'])
      .map(([id, s]) => ({ id, name: s['name'], ...s['cursor'] }))));
  }

  connectFrom = signal('');

  lines() {
    const byId = new Map(this.shapes().map(s => [s.id, s]));
    const edge = (a: Shape, b: Shape) => {   // where the line leaves shape a
      const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
      const dx = b.x + b.w / 2 - cx, dy = b.y + b.h / 2 - cy;
      const t = Math.min(a.w / 2 / Math.abs(dx || 1), a.h / 2 / Math.abs(dy || 1), 1);
      return { x: cx + dx * t, y: cy + dy * t };
    };
    return this.shapes().filter(s => s.type === 'connector').flatMap(c => {
      if (!c.from && !c.to) return [{ id: c.id, x1: c.x, y1: c.y, x2: c.x + c.w, y2: c.y + c.h }];
      const a = byId.get(c.from!), b = byId.get(c.to!);
      if (!a || !b) return [];   // an end was deleted
      const p = edge(a, b), q = edge(b, a);
      return [{ id: c.id, x1: p.x, y1: p.y, x2: q.x, y2: q.y }];
    });
  }

  pick(e: PointerEvent, id: string) {
    e.stopPropagation();
    this.selected.set(id);
  }

  startResize(e: PointerEvent, s: Shape) {
    e.stopPropagation();
    this.undo.stopCapturing();
    const p = this.point(e);
    this.drag = { id: s.id, resize: true, dx: 0, dy: 0, sx: p.sx, sy: p.sy };
  }

  transform() { return `translate(${this.pan().x},${this.pan().y}) scale(${this.zoom()})`; }
  percent() { return Math.round(this.zoom() * 100); }
  reset() { this.pan.set({ x: 0, y: 0 }); this.zoom.set(1); }

  toggleTheme() {
    this.theme.set(this.theme() === 'dark' ? 'light' : 'dark');
    document.documentElement.dataset['theme'] = this.theme();
    localStorage.setItem('theme', this.theme());
  }

  visible() {
    const p = this.pan(), z = this.zoom();
    const left = -p.x / z, top = -p.y / z, right = left + innerWidth / z, bottom = top + innerHeight / z;
    return this.shapes().filter(s => s.type !== 'connector' && s.x < right && s.x + s.w > left && s.y < bottom && s.y + s.h > top).sort((a, b) => Number(b.type === 'frame') - Number(a.type === 'frame'));
  }

  private change(fn: () => void) { this.doc.transact(fn, 'me'); }

  add(type: string) {
    this.undo.stopCapturing();
    const p = this.pan(), z = this.zoom(), id = crypto.randomUUID();
    const offset = (this.shapes().length % 8) * 24;
    const shape = {
      type,
      x: (innerWidth / 2 - 80 + offset - p.x) / z,
      y: (innerHeight / 2 - 60 + offset - p.y) / z,
      w: 160,
      h: 112,
      text: this.types.find(t => t.type === type)!.label,
    };
    this.change(() => this.objects.set(id, new Y.Map<any>(Object.entries(shape))));
    this.selected.set(id);
  }

  remove() {
    if (!this.selected()) return;
    this.undo.stopCapturing();
    this.change(() => this.objects.delete(this.selected()));
    this.selected.set('');
  }

  key(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement) return;
    if (this.editing()) return;
    if (e.key === 'Delete' || e.key === 'Backspace') this.remove();
  }

  private point(e: MouseEvent) {
    const sx = e.clientX, sy = e.clientY;
    return { sx, sy, x: (sx - this.pan().x) / this.zoom(), y: (sy - this.pan().y) / this.zoom() };
  }

  wheel(e: WheelEvent) {
    e.preventDefault();
    const p = this.point(e);
    const z = Math.min(4, Math.max(0.1, this.zoom() * (e.deltaY < 0 ? 1.1 : 0.9)));
    this.zoom.set(z);
    this.pan.set({ x: p.sx - p.x * z, y: p.sy - p.y * z });
  }

  startEdit(s: Shape) {
    this.undo.stopCapturing();
    this.editing.set(s.id);
  }

  type(id: string, e: Event) {
    const text = (e.target as HTMLInputElement).value;
    this.change(() => this.objects.get(id)?.set('text', text));
  }

  editorKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
  }

  grab(e: PointerEvent, s: Shape) {
    e.stopPropagation();
    if (e.shiftKey) {
      this.picked.update(a => a.includes(s.id) ? a.filter(i => i !== s.id) : [...a, s.id]);
      return;
    }
    const from = this.connectFrom();
    if (from && from !== s.id) {
      this.undo.stopCapturing();
      const link = { type: 'connector', from, to: s.id, x: 0, y: 0, w: 0, h: 0 };
      this.change(() => this.objects.set(crypto.randomUUID(), new Y.Map<any>(Object.entries(link))));
      this.connectFrom.set('');
      return;
    }
    this.undo.stopCapturing();
    this.selected.set(s.id);
    const p = this.point(e);
    this.drag = { id: s.id, dx: p.x - s.x, dy: p.y - s.y, sx: p.sx, sy: p.sy };
  }

  down(e: PointerEvent) {
    this.picked.set([]);
    this.selected.set('');
    const p = this.point(e);
    this.drag = { dx: p.sx - this.pan().x, dy: p.sy - this.pan().y, sx: p.sx, sy: p.sy };
  }

  move(e: PointerEvent) {
    const p = this.point(e);
    this.provider?.awareness.setLocalStateField('cursor', { x: p.x, y: p.y });
    const d = this.drag;
    if (!d || !e.buttons) return;
    if (!d.moved && Math.hypot(p.sx - d.sx, p.sy - d.sy) < 4) return;
    d.moved = true;
    if (!d.id) return this.pan.set({ x: p.sx - d.dx, y: p.sy - d.dy });
    if (d.resize) {
      const s = this.shapes().find(x => x.id === d.id)!;
      return this.change(() => {
        this.objects.get(s.id)?.set('w', Math.max(40, p.x - s.x));
        this.objects.get(s.id)?.set('h', Math.max(32, p.y - s.y));
      });
    }
    const m = this.objects.get(d.id);
    this.change(() => { m?.set('x', p.x - d.dx); m?.set('y', p.y - d.dy); });
  }

  up() {
    const d = this.drag;
    this.drag = undefined;
    if (!d?.id || d.moved || d.resize) return;
    const s = this.shapes().find(x => x.id === d.id);
    if (s && (s.type === 'text' || s.type === 'sticky')) this.startEdit(s);
  }
}