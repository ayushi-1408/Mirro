import { jsPDF } from 'jspdf';
import * as Y from 'yjs';
import type { Board } from './board';

const esc = (t = '') => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Builds an SVG of the whole board, not just what is on screen. */
function toSvg(board: Board) {
  const shapes = board.shapes().filter(s => s.type !== 'connector')
    .sort((a, b) => Number(b.type === 'frame') - Number(a.type === 'frame'));
  const lines = board.lines();
  const xs = [...shapes.flatMap(s => [s.x, s.x + s.w]), ...lines.flatMap(l => [l.x1, l.x2])];
  const ys = [...shapes.flatMap(s => [s.y, s.y + s.h]), ...lines.flatMap(l => [l.y1, l.y2])];
  if (!xs.length) return null;
  const x = xs.reduce((a, b) => Math.min(a, b)) - 24, y = ys.reduce((a, b) => Math.min(a, b)) - 24;
  const w = xs.reduce((a, b) => Math.max(a, b)) - x + 24, h = ys.reduce((a, b) => Math.max(a, b)) - y + 24;

  const body = shapes.map(s => {
    const fill = s.type === 'sticky' ? '#ffe58a' : s.type === 'frame' || s.type === 'text' ? 'none' : '#fff';
    const stroke = s.type === 'sticky' || s.type === 'text' ? 'none' : '#8a90a6';
    const box = s.type === 'ellipse'
      ? `<ellipse cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" rx="${s.w / 2}" ry="${s.h / 2}"`
      : `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="8"`;
    return `${box} fill="${fill}" stroke="${stroke}"/><text x="${s.x + s.w / 2}" y="${s.y + s.h / 2}" ` +
      `text-anchor="middle" dominant-baseline="middle">${esc(s.text)}</text>`;
  }).join('');
  const links = lines.map(l =>
    `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="#687087" stroke-width="2" marker-end="url(#a)"/>`).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" font-family="sans-serif" font-size="14" fill="#1c2333">` +
    `<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>${links}${body}</svg>`;
  return { svg, w, h };
}

function download(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

const svgUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

export async function exportBoard(board: Board, type: 'svg' | 'png' | 'pdf') {
  const out = toSvg(board);
  if (!out) return;
  if (type === 'svg') return download(svgUrl(out.svg), 'mirro.svg');

  const img = new Image();
  img.src = svgUrl(out.svg);
  await img.decode();
  const scale = Math.min(1, 4000 / Math.max(out.w, out.h));   // browsers limit canvas size
  const canvas = document.createElement('canvas');
  canvas.width = out.w * scale;
  canvas.height = out.h * scale;
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL('image/png');
  if (type === 'png') return download(png, 'mirro.png');

  const pdf = new jsPDF({ unit: 'px', format: [canvas.width, canvas.height],
    orientation: canvas.width > canvas.height ? 'landscape' : 'portrait' });
  pdf.addImage(png, 'PNG', 0, 0, canvas.width, canvas.height);
  pdf.save('mirro.pdf');
}

const TEMPLATES = {
  retro: ['Went well', 'To improve', 'Action items'],
  journey: ['Discover', 'Sign up', 'First use', 'Return'],
};

export function addTemplate(board: Board, name: keyof typeof TEMPLATES) {
  const top = board.shapes().reduce((max, s) => Math.max(max, s.y + s.h), 0) + 80;
  const add = (o: object) =>
    board.objects.set(crypto.randomUUID(), new Y.Map<any>(Object.entries(o)));
  board.undo.stopCapturing();
  board.doc.transact(() => TEMPLATES[name].forEach((title, i) => {
    const x = i * 260;
    add({ type: 'frame', x, y: top, w: 240, h: 360, text: '' });
    add({ type: 'text', x, y: top + 8, w: 240, h: 32, text: title });
    add({ type: 'sticky', x: x + 40, y: top + 60, w: 160, h: 112, text: 'Add a note' });
  }), 'me');
}