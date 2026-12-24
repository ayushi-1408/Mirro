import { Component, signal } from '@angular/core';
import { API } from './config';
@Component({
  selector: 'app-root',
  template: `
    <main style="max-width:480px;margin:48px auto;padding:16px;height:100vh;overflow:auto">
      <h1>Mirro</h1>
      @if (!token) {
        <input #n placeholder="Username (for new accounts)" /> <input #e placeholder="Email" />
        <input #p type="password" placeholder="Password (8+ characters)" />
        <button (click)="auth('login', n.value, e.value, p.value)">Sign in</button>
        <button (click)="auth('register', n.value, e.value, p.value)">Create account</button>
      } @else {
        <input #w placeholder="Workspace name" />
        <button (click)="createWorkspace(w.value)">Add workspace</button>
        <input #b placeholder="Board name" />
        @for (x of workspaces(); track x.id) {
          <button (click)="createBoard(b.value, x.id)">Create in {{ x.name }}</button>
        }
        @for (x of boards(); track x.id) {
          <p><button (click)="open(x.id)">{{ x.name }}</button> {{ x.role }}
            @if (x.role === 'owner') {
              <select #r><option>editor</option><option>commenter</option><option>viewer</option></select>
              <button (click)="share(x.id, r.value)">Share link</button>
            }</p>
        }
      }
      <p>{{ message() }}</p>
    </main>`,
})
export class Home {
  token = sessionStorage.getItem('token');
  workspaces = signal<any[]>([]);
  boards = signal<any[]>([]);
  message = signal('');

  constructor() { if (this.token) this.load(); }

  private async call(path: string, body?: unknown) {
    const res = await fetch(API + path, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { 'Content-Type': 'application/json', ...(this.token && { Authorization: `Bearer ${this.token}` }) } });
    if (!res.ok) {
      this.message.set(`Request failed (${res.status}). If you were signed in, close the tab and sign in again.`);
      throw new Error(path);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async auth(kind: string, name: string, email: string, password: string) {
    const s = await this.call(`/auth/${kind}`, { name, email, password });
    sessionStorage.setItem('token', s.token);
    sessionStorage.setItem('name', s.name);
    location.reload();
  }
  async load() {
    const join = new URLSearchParams(location.search).get('join');
    if (join) await this.call(`/join/${join}`, {});
    this.workspaces.set(await this.call('/workspaces'));
    this.boards.set(await this.call('/boards'));
  }
  async createWorkspace(name: string) { await this.call('/workspaces', { name }); await this.load(); }
  async createBoard(name: string, workspaceId: string) {
    await this.call('/boards', { name: name || 'Untitled', workspaceId });
    await this.load();
  }
  async share(id: string, role: string) {
    const link = await this.call(`/boards/${id}/share`, { role });
    this.message.set(`${location.origin}/?join=${link.token}`);
  }
  open(id: string) {
    location.search = new URLSearchParams({ board: id, token: this.token!, name: sessionStorage.getItem('name')! }).toString();
  }
}