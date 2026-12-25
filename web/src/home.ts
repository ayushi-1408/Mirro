import { Component, signal } from '@angular/core';
import { API } from './config';

@Component({
  selector: 'app-root',
  template: `
    <main class="home">
      @if (!token) {
        <section class="card">
          <h1>Mirro</h1>
          <p class="muted">{{ join ? 'Sign in or create an account to open the shared board.'
            : 'A whiteboard your team can use together.' }}</p>
          <div class="tabs">
            <button type="button" [class.on]="mode() === 'login'" (click)="switch('login')">Sign in</button>
            <button type="button" [class.on]="mode() === 'register'" (click)="switch('register')">Create account</button>
          </div>
          <form (submit)="submit($event)">
            @if (mode() === 'register') {
              <label>Username
                <input name="name" required pattern="[A-Za-z0-9_.]+" autocomplete="username" />
                <small class="muted">Letters, numbers, dot or underscore. Used for mentions.</small>
              </label>
            }
            <label>Email
              <input name="email" type="email" required autocomplete="email" placeholder="you&#64;example.com" />
            </label>
            <label>Password
              <input name="password" [type]="show() ? 'text' : 'password'" required minlength="8"
                [autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'" />
              <small class="muted">At least 8 characters.</small>
            </label>
            <button type="button" (click)="show.set(!show())">{{ show() ? 'Hide' : 'Show' }} password</button>
            <button class="primary" [disabled]="busy()">
              {{ busy() ? 'Please wait…' : mode() === 'login' ? 'Sign in' : 'Create account' }}
            </button>
          </form>
          @if (busy()) { <p class="muted">The first request can take a minute while the server wakes up.</p> }
          <p role="alert">{{ message() }}</p>
        </section>
      } @else {
        <section class="card">
          <h1>Hi, {{ name }}</h1>
          <button (click)="signOut()">Sign out</button>
          @for (w of workspaces(); track w.id) {
            <h3>{{ w.name }}</h3>
            <input #b placeholder="New board name" />
            <button class="primary" [disabled]="busy()" (click)="createBoard(b.value, w.id); b.value = ''">Create board</button>
          }
          <h3>Your boards</h3>
          @for (x of boards(); track x.id) {
            <p><button (click)="open(x.id)">{{ x.name }} →</button> <span class="muted">{{ x.role }}</span>
              @if (x.role === 'owner') {
                <select #r><option>editor</option><option>commenter</option><option>viewer</option></select>
                <button (click)="share(x.id, r.value)">Copy share link</button>
              }</p>
          } @empty { <p class="muted">No boards yet. Create your first one above.</p> }
          <input #ws placeholder="New workspace name" />
          <button (click)="createWorkspace(ws.value); ws.value = ''">Add workspace</button>
          <p role="status">{{ busy() ? 'Loading…' : message() }}</p>
        </section>
      }
    </main>`,
})
export class Home {
  token = sessionStorage.getItem('token');
  name = sessionStorage.getItem('name');
  join = new URLSearchParams(location.search).get('join');
  mode = signal<'login' | 'register'>('login');
  show = signal(false);
  busy = signal(false);
  message = signal('');
  workspaces = signal<any[]>([]);
  boards = signal<any[]>([]);

  constructor() {
    document.documentElement.dataset['theme'] = localStorage.getItem('theme') ?? 'light';
    if (this.join) this.mode.set('register');
    if (this.token) this.load();
  }

  switch(mode: 'login' | 'register') { this.mode.set(mode); this.message.set(''); }

  private async call(path: string, body?: unknown) {
    this.busy.set(true);
    try {
      const res = await fetch(API + path, {
        method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
        headers: { 'Content-Type': 'application/json', ...(this.token && { Authorization: `Bearer ${this.token}` }) } });
      if (res.status === 401 && this.token) this.signOut();
      if (!res.ok) throw new Error(
        res.status === 401 ? 'Wrong email or password.'
        : res.status === 409 ? 'That email already has an account. Try signing in.'
        : res.status === 400 ? 'Please check your details.'
        : `Something went wrong (${res.status}). Please try again.`);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } catch (e) {
      this.message.set(e instanceof TypeError ? 'Cannot reach the server. Wait a moment and try again.'
        : (e as Error).message);
      throw e;
    } finally {
      this.busy.set(false);
    }
  }

  async submit(e: Event) {
    e.preventDefault();
    this.message.set('');
    const data = Object.fromEntries(new FormData(e.target as HTMLFormElement));
    const s = await this.call(`/auth/${this.mode()}`, data);
    sessionStorage.setItem('token', s.token);
    sessionStorage.setItem('name', s.name);
    location.reload();
  }

  async load() {
    if (this.join) {
      await this.call(`/join/${this.join}`, {}).catch(() => {});
      history.replaceState(null, '', location.pathname);
    }
    this.workspaces.set(await this.call('/workspaces'));
    this.boards.set(await this.call('/boards'));
  }

  signOut() { sessionStorage.clear(); location.href = location.pathname; }
  async createWorkspace(name: string) {
    if (!name.trim()) return;
    await this.call('/workspaces', { name });
    await this.load();
  }
  async createBoard(name: string, workspaceId: string) {
    await this.call('/boards', { name: name.trim() || 'Untitled', workspaceId });
    await this.load();
  }
  async share(id: string, role: string) {
    const link = await this.call(`/boards/${id}/share`, { role });
    const url = `${location.origin}/?join=${link.token}`;
    await navigator.clipboard.writeText(url);
    this.message.set(`Link copied: ${url}`);
  }
  open(id: string) {
    location.search = new URLSearchParams({ board: id, token: this.token!, name: this.name ?? 'Guest' }).toString();
  }
}