import * as THREE from 'three';
import type { Topic } from '../../../shared/trivia';
import { HOT_POT, TOPIC_INFO } from '../constants/trivia';
import { blob, BONE, drawing, fit, font, INK, LIME, mat, mesh, PANEL, roundBox, ROW } from './parts';
import { drawFace, nameOf, type Person } from './screen';

// The leaderboards of the studio: a tall one beside the big screen (on a phone it comes down on its cables), a flat one
// above the big screen on a phone, and one on the player's own podium

const CROWN = 'M2 8l5 4 5-8 5 8 5-4-2 12H4z';
const TALL = { w: 640, h: 1000 };
const WALL = { w: 2.62, h: 4.1 };

interface Row { who: Person; shown: number; place: number; rank: number | null }

function drawCrown(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.2);
  g.scale(size / 24, size / 24);
  g.translate(-12, -20);
  g.fillStyle = '#FFC93D';
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  const crown = new Path2D(CROWN);
  g.stroke(crown);
  g.fill(crown);
  g.restore();
}

export const byScore = (people: readonly Person[]) => [...people].sort((a, b) => b.score - a.score);
const placeOf = (who: Person, people: readonly Person[]) => people.filter(p => p.score > who.score).length + 1;

export function createBoards(scene: THREE.Scene) {
  let rows: Row[] = [];
  let leader: Person | null = null;
  let run = 0;
  let wide = true;
  const people = () => rows.map(r => r.who);
  const started = () => rows.some(r => r.shown > 0);
  // The rows that move up are drawn last, over the others
  const drawn = () => [...rows].sort((a, b) => a.who.score - b.who.score);

  const rowHeight = () => Math.min(158, 840 / Math.max(1, rows.length));
  const tallHeight = () => 148 + rows.length * rowHeight();
  const tall = drawing(TALL.w, TALL.h, (g, w) => {
    blob(g, 0, 0, w, tallHeight(), 34, PANEL);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = BONE;
    g.font = font(62);
    g.fillText('Standings', 44, 78);
    const height = rowHeight();
    for (const r of drawn()) {
      const y = 140 + r.place * height;
      blob(g, 26, y, w - 52, height - 14, 26, r.who.me ? LIME : ROW);
      const c = y + (height - 14) / 2 + 2;
      const ink = r.who.me ? INK : BONE;
      g.textAlign = 'center';
      g.fillStyle = ink;
      g.font = font(56);
      if (started()) g.fillText(String(r.rank ?? placeOf(r.who, people())), 72, c);
      drawFace(g, r.who, 158, c - 2, Math.min(46, height * 0.36));
      if (r.who === leader) drawCrown(g, 146, c - 38, 54);
      g.fillStyle = ink;
      g.textAlign = 'right';
      g.font = font(60);
      const score = String(Math.round(r.shown));
      g.fillText(score, w - 56, c);
      const space = w - 56 - g.measureText(score).width - 24 - 224;
      g.textAlign = 'left';
      fit(g, nameOf(r.who), space, 50, 600);
      g.fillText(nameOf(r.who), 224, c);
    }
  });

  // Columns from the left to the right, for the wall of a phone and for the podium
  const columns = (g: CanvasRenderingContext2D, w: number, h: number) => {
    blob(g, 0, 0, w, h, 34, PANEL);
    const cell = Math.min(290, (w - 40) / Math.max(1, rows.length));
    const x0 = (w - cell * rows.length) / 2;
    g.textBaseline = 'middle';
    for (const r of drawn()) {
      const x = x0 + r.place * cell;
      const c = x + cell / 2;
      const ink = r.who.me ? INK : BONE;
      blob(g, x + 7, 20, cell - 14, h - 40, 28, r.who.me ? LIME : ROW);
      const size = Math.min(cell * 0.27, h * 0.2);
      const y = 34 + size + h * 0.03;
      drawFace(g, r.who, c + size * 0.42, y, size);
      g.fillStyle = ink;
      g.textAlign = 'center';
      g.font = font(size * 0.95);
      if (started()) g.fillText(`${r.rank ?? placeOf(r.who, people())}.`, c - size * 1.12, y + 4);
      if (r.who === leader) drawCrown(g, c + size * 0.28, y - size * 0.78, size * 1.15);
      g.fillStyle = ink;
      g.font = font(Math.min(cell * (r.shown >= 1000 ? 0.32 : 0.4), h * 0.34));
      g.fillText(String(Math.round(r.shown)), c, h - 24 - h * 0.19);
    }
  };
  const flat = drawing(1400, 340, columns);
  const own = drawing(1024, 340, columns);

  // The other side of a wide studio tells the round and the topic
  const info = drawing(TALL.w, TALL.h, (g, w, h, round: string, topic: Topic | null, pot: number | null) => {
    blob(g, 0, 0, w, h, 34, PANEL);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = BONE;
    g.font = font(62);
    g.fillText('Round', w / 2, 110);
    fit(g, round, w - 90, 190);
    g.fillText(round, w / 2, 262);
    const hot = pot !== null && pot >= HOT_POT;
    blob(g, 60, 410, w - 120, 520, 40, hot ? LIME : ROW);
    const ink = hot ? INK : BONE;
    g.fillStyle = ink;
    if (!topic) { g.font = font(230); g.fillText('?', w / 2, 690); return; }
    g.save();
    // Ten Bowls has no pots
    if (pot === null) g.translate(0, 70);
    g.save();
    g.translate(w / 2 - 108, 440);
    g.scale(9, 9);
    g.strokeStyle = ink;
    g.lineWidth = 1.8;
    g.lineCap = g.lineJoin = 'round';
    g.stroke(new Path2D(TOPIC_INFO[topic].path));
    g.restore();
    g.font = font(70);
    g.fillText(TOPIC_INFO[topic].name, w / 2, 716);
    g.restore();
    if (pot === null) return;
    g.fillStyle = hot ? INK : LIME;
    g.font = font(150);
    g.fillText(String(pot), w / 2, 844);
  });

  function wallScreen(w: number, h: number, map: THREE.Texture) {
    const group = new THREE.Group();
    scene.add(group);
    const frame = mesh<THREE.BufferGeometry, THREE.Material>(roundBox(w + 0.24, h + 0.24, 0.22, 0.22), mat('#1A1E14', 0.35), group, [0, 0, -0.13], false);
    const glass = mesh<THREE.BufferGeometry, THREE.Material>(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, fog: false, transparent: true }), group, [0, 0, 0.01], false);
    return { group, frame, glass };
  }
  const wallTall = wallScreen(WALL.w, WALL.h, tall.texture);
  const wallFlat = wallScreen(7.7, 1.87, flat.texture);
  const wallInfo = wallScreen(WALL.w, WALL.h, info.texture);
  const cables = [-0.9, 0.9].map(x => mesh(new THREE.CylinderGeometry(0.018, 0.018, 12, 6), mat('#4A5538', 0.4), wallTall.group, [x, 0, -0.1], false));

  // The tall board is only as high as its rows
  let height = WALL.h;
  function fitTall() {
    height = (WALL.h * tallHeight()) / TALL.h;
    wallTall.frame.geometry.dispose();
    wallTall.glass.geometry.dispose();
    wallTall.frame.geometry = roundBox(WALL.w + 0.24, height + 0.24, 0.22, 0.22);
    const plane = new THREE.PlaneGeometry(WALL.w, height);
    const uv = plane.attributes.uv!;
    for (let i = 0; i < 4; i++) if (!uv.getY(i)) uv.setY(i, 1 - height / WALL.h);
    wallTall.glass.geometry = plane;
    cables.forEach(c => { c.position.y = height / 2 + 6.1; });
  }

  const redraw = () => {
    tall.redraw();
    if (!wide) flat.redraw();
    own.redraw();
  };

  return {
    wallTall: wallTall.group,
    wallFlat: wallFlat.group,
    wallInfo: wallInfo.group,
    cables,
    own: own.texture,
    get height() { return height; },
    get leader() { return leader; },
    redraw,
    setWide(value: boolean) { wide = value; redraw(); },
    setInfo: (round: string, topic: Topic | null, pot: number | null) => info.redraw(round, topic, pot),
    // A new game, or a view that is opened in the middle of one
    reset(all: readonly Person[], first: Person | null) {
      run += 1;
      const order = byScore(all);
      rows = all.map(who => ({ who, shown: who.score, place: order.indexOf(who), rank: null }));
      leader = first;
      fitTall();
      redraw();
    },
    setLeader(who: Person | null) { leader = who; redraw(); },
    // The scores count up and the rows change places
    async update(ms = 1300) {
      const id = ++run;
      const order = byScore(people());
      const from = rows.map(r => ({ shown: r.shown, place: r.place }));
      const began = performance.now();
      await new Promise<void>(done => {
        const step = () => {
          if (id !== run) { done(); return; }
          const k = Math.min(1, (performance.now() - began) / ms);
          const count = Math.min(1, k * 1.7);
          const move = Math.max(0, (k - 0.4) / 0.6);
          const eased = move * move * (3 - 2 * move);
          rows.forEach((r, i) => {
            const old = from[i]!;
            r.shown = old.shown + (r.who.score - old.shown) * count;
            r.place = old.place + (order.indexOf(r.who) - old.place) * eased;
            r.rank = k < 1 ? Math.round(r.place) + 1 : null;
          });
          redraw();
          if (k < 1) setTimeout(step, 33);
          else done();
        };
        step();
      });
    },
  };
}
