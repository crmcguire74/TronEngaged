import concourse from './concourse.webp';
import * as THREE from 'three';
import type { Engine } from '../engine/engine';
import type { XRManager } from '../engine/xr';
import type { Hud } from './hud';
import { itemValue, type Item, type Menu } from './menu';

const W = 1280, H = 960, PW = 1.7, PH = PW * (H / W);
/** Overhead-map positions relative to the seated head (rig space: -Z ahead, +X right), in metres. */
const MAP_OFFSET: Record<string, [number, number, number] | undefined> = { left: [-0.52, -0.2, -0.66], right: [0.52, -0.2, -0.66], 'far-left': [-0.82, -0.28, -0.3], 'far-right': [0.82, -0.28, -0.3], top: [0, 0.4, -0.95], off: undefined };
interface Rect { x: number; y: number; w: number; h: number; i: number }
/**
 * In-headset UI. DOM overlays do not render inside an immersive session, so menus are drawn to a canvas panel placed in
 * 3D space and operated by controller ray; the HUD is a small panel low in the comfortable field of view.
 */
export class VRPanels {
  private art = new Image();
  private page = 0;
  private gridId = '';
  private gridFocus = -1;
  private canvas = document.createElement('canvas'); private tex: THREE.CanvasTexture; private panel: THREE.Mesh; private dot: THREE.Mesh; private hudMesh: THREE.Mesh; private mapMesh: THREE.Mesh; private m4 = new THREE.Matrix4(); private hudYaw = 0; private hudPlaced = false;
  private rects: Rect[] = []; private dirty = true; private active = false; private ray = new THREE.Raycaster(); private placedFor: object | null = null; private scroll = 0; private o = new THREE.Vector3(); private d = new THREE.Vector3(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  constructor(private engine: Engine, private xr: XRManager, private menu: Menu, private hud: Hud) {
    this.art.onload = () => { this.dirty = true; };
    this.art.src = concourse;
    this.canvas.width = W; this.canvas.height = H; this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.userData.shared = true;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, toneMapped: false })); this.panel.renderOrder = 9000; this.panel.visible = false; this.panel.userData.shared = true; engine.rig.add(this.panel);
    this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, toneMapped: false })); this.dot.renderOrder = 9001; this.dot.visible = false; this.panel.add(this.dot);
    // belt HUD: a low panel that trails the head's yaw with a lag, so it is glanceable but never in the line of sight
    this.hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshBasicMaterial({ map: hud.vrTexture, transparent: true, toneMapped: false, opacity: 0.96 })); this.hudMesh.renderOrder = 8999; this.hudMesh.visible = false; this.hudMesh.userData.shared = true; engine.rig.add(this.hudMesh);
    // overhead map: hangs to the left of the rider, below the sight line, so it is a glance away and never in front
    this.mapMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: hud.mapTexture, transparent: true, toneMapped: false, opacity: 0.97, side: THREE.DoubleSide })); this.mapMesh.renderOrder = 8998; this.mapMesh.visible = false; this.mapMesh.userData.shared = true; engine.rig.add(this.mapMesh);
    const prev = menu.onChange; menu.onChange = () => { prev(); this.dirty = true; };
  }
  get previewAnchor() { return this.panel; }
  /** ▲ ▼ move the highlight along with the list: a list left behind its highlight snaps straight back to it. */
  private turnPage(dir: number) { this.scroll = Math.max(0, this.scroll + dir * 5); this.menu.skip(dir * 5); this.dirty = true; }
  setActive(on: boolean) { this.active = on; this.dirty = true; this.placedFor = null; if (!on) { this.panel.visible = false; this.hudMesh.visible = false; this.mapMesh.visible = false; this.xr.showRays = false; } }

  launch: {sector:string; name:string} | null = null;
  progress = 0;
  private painted = -1; private gone = new THREE.Vector3(); private lostT = 0; private armed: object | null = null; private armT = 0;

  update(dt: number, playing: boolean) {
    if (!this.active) return; const s = this.menu.screen;
    this.hudMesh.visible = playing && !s && this.hud.vrMode === 'belt';
    if (this.hudMesh.visible) {
      const rig = this.engine.rig, head = this.xr.headWorld(this.o), yaw = this.xr.headYaw(); let dy = yaw - this.hudYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (!this.hudPlaced) { this.hudYaw = yaw; this.hudPlaced = true; } else if (Math.abs(dy) > 0.5) this.hudYaw += dy * Math.min(1, dt * 3);
      this.d.set(head.x + Math.sin(this.hudYaw) * 0.78, head.y - 0.62, head.z + Math.cos(this.hudYaw) * 0.78); rig.worldToLocal(this.d); this.hudMesh.position.copy(this.d);
      this.hudMesh.quaternion.setFromEuler(this.e.set(-0.85, this.hudYaw + Math.PI, 0, 'YXZ')).premultiply(this.q.copy(rig.quaternion).invert());
    } else this.hudPlaced = false;
    const seat = this.hud.vrSeat, where = this.hud.mapPlace, mo = MAP_OFFSET[where]; this.mapMesh.visible = playing && !s && (this.hud.vrMode !== 'dash' || this.hud.extraMap) && !!seat && !!mo && this.hud.mode !== 'discs';
    if (this.mapMesh.visible && seat && mo) { this.d.fromArray(mo).applyAxisAngle(THREE.Object3D.DEFAULT_UP, seat.yaw); this.d.x += seat.x; this.d.y += seat.y; this.d.z += seat.z; this.mapMesh.position.copy(this.d); this.o.set(seat.x, seat.y, seat.z); this.mapMesh.quaternion.setFromRotationMatrix(this.m4.lookAt(this.o, this.d, THREE.Object3D.DEFAULT_UP)); }
    const page = s ?? this.launch;
    this.panel.visible = !!page; this.xr.showRays = !!s; if (!page) { this.placedFor = null; this.dot.visible = false; return; }
    // the panel comes back to the player if it is ever out of reach, or has been out of sight for a second
    const at = this.panel.getWorldPosition(this.gone), eye = this.xr.headWorld(this.o), look = this.xr.headYaw(), far = Math.hypot(at.x - eye.x, at.z - eye.z), aside = Math.abs(Math.atan2(Math.sin(Math.atan2(at.x - eye.x, at.z - eye.z) - look), Math.cos(Math.atan2(at.x - eye.x, at.z - eye.z) - look)));
    this.lostT = far > 2.6 || Math.abs(at.y - eye.y) > 1.2 || aside > 1.35 ? this.lostT + dt : 0; const lost = this.lostT > (far > 6 ? 0.1 : 1); if (lost) this.lostT = 0;
    if (lost || (this.placedFor !== page && (this.placedFor === null || !s))) {
      // place the panel at arm's-length-plus in front of where the user is looking, at eye height, in rig space
      const rig = this.engine.rig, head = this.xr.headWorld(this.o), yaw = this.xr.headYaw(), D = 1.45;
      this.d.set(head.x + Math.sin(yaw) * D, head.y - 0.08, head.z + Math.cos(yaw) * D); rig.worldToLocal(this.d); this.panel.position.copy(this.d);
      this.panel.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw + Math.PI).premultiply(this.q.copy(rig.quaternion).invert());
    }
    if (!s && this.launch) {
      this.dot.visible = false;
      if (this.placedFor !== page || this.painted !== this.progress) {
        const c = this.canvas.getContext('2d')!;
        c.clearRect(0,0,W,H);
        c.fillStyle='#020912f5'; c.fillRect(64,310,W-128,340);
        c.save();
        c.textAlign='center'; c.textBaseline='middle';
        c.font='32px "Share Tech Mono", monospace'; c.fillStyle='#54eaff';
        c.fillText(this.launch.sector.toUpperCase(),W/2,388);
        c.fillStyle='white'; c.font='700 60px "Syncopate", sans-serif';
        c.fillText(this.launch.name.toUpperCase(),W/2,476,W-220);
        c.fillStyle='#143749'; c.fillRect(240,570,800,8);
        c.fillStyle='#54eaff'; c.fillRect(240,570,8*this.progress,8);
        c.restore();
        this.tex.needsUpdate=true;
        this.painted=this.progress;
      }
      this.placedFor=page;
      return;
    }
    if (!s) return;
    // straight out of a run the trigger is still the throttle: results take a selection only once it has been let go
    if (this.armed !== s) { this.armed = s; this.armT = s.id === 'results' ? 0.7 : 0; } if (this.armT > 0) this.armT = this.xr.triggerDown ? Math.max(this.armT - dt, 0.05) : this.armT - dt;
    this.placedFor = s;
    // while paused the footer shows live stick readings, so a drifting controller can be seen for what it is
    if (this.showInput) { this.inputT -= dt; if (this.inputT <= 0) { this.inputT = 0.2; this.dirty = true; } }
    if (this.dirty) { this.draw(); this.dirty = false; }
    // controller ray → focus and select
    let hit: THREE.Intersection | null = null, side: 'left' | 'right' = 'right';
    for (const sd of ['right', 'left'] as const) { const h = this.xr.hands[sd]; if (!h.source) continue; h.ray.getWorldPosition(this.o); h.ray.getWorldQuaternion(this.q); this.d.set(0, 0, -1).applyQuaternion(this.q); this.ray.set(this.o, this.d); const r = this.ray.intersectObject(this.panel, false)[0]; if (r && (!hit || r.distance < hit.distance)) { hit = r; side = sd; } }
    this.dot.visible = !!hit; if (!hit || !hit.uv) return;
    const px = hit.uv.x * W, py = (1 - hit.uv.y) * H; this.dot.position.set((hit.uv.x - 0.5) * PW, (hit.uv.y - 0.5) * PH, 0.002);
    const r = this.rects.find((k) => px >= k.x && px <= k.x + k.w && py >= k.y && py <= k.y + k.h);
    if (r && r.i >= 0 && r.i !== this.menu.focus) { this.menu.setFocus(r.i); this.xr.pulse(side, 0.2, 15); }
    if (this.xr.uiTriggerEdge && r && this.armT <= 0) {
      this.xr.pulse(side, 0.6, 30);
      if (r.i === -4 || r.i === -5) {
        this.page += r.i === -4 ? -1 : 1;
        this.menu.setFocus(0);
        this.dirty = true;
      } else if (r.i === -1) this.menu.back(); else if (r.i === -2) this.turnPage(-1); else if (r.i === -3) this.turnPage(1);
      else { const it = this.menu.all[r.i]; const adj = it && (it.kind === 'slider' || it.kind === 'choice'); this.menu.activate(r.i, adj ? (px > r.x + r.w * 0.78 ? 1 : px > r.x + r.w * 0.5 ? -1 : 1) : 0); }
    }
  }

  private draw() {
    const c = this.canvas.getContext('2d')!, m = this.menu, s = m.screen; this.rects = []; c.clearRect(0, 0, W, H); if (!s) { this.tex.needsUpdate = true; return; }
    c.fillStyle = 'rgba(4,8,14,0.94)'; c.fillRect(0, 0, W, H); c.strokeStyle = 'rgba(150,215,255,0.45)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, W - 3, H - 3);
    c.textBaseline = 'top'; c.textAlign = 'left';
    if (s.layout === 'home') { this.home(c, s); this.tex.needsUpdate = true; return; }
    c.fillStyle = '#4fe3ff'; c.font = '28px "Share Tech Mono", monospace'; c.fillText(s.kicker.toUpperCase(), 48, 34);
    let y = 76; if (s.head) { c.fillStyle = s.head.cls === 'win' ? '#fff' : '#ffb9c0'; c.font = '700 54px "Syncopate", sans-serif'; c.fillText(s.head.text, 48, y); y += 70; }
    c.fillStyle = '#e8f4ff'; c.font = '700 44px "Syncopate", sans-serif'; c.fillText(s.title.toUpperCase().slice(0, 30), 48, y); y += 62;
    if (s.text) { c.fillStyle = '#8fa6bd'; c.font = '500 30px "Saira Condensed", sans-serif'; y = this.wrap(c, s.text, 48, y, W - 96, 36, 2) + 10; }
    for (const u of s.unlocks ?? []) { c.fillStyle = '#ffb62e'; c.font = '600 28px "Saira Condensed", sans-serif'; c.fillText('◈ ' + u, 48, y); y += 34; }
    const all = m.all, nList = s.items.length, top = y + 8, bottom = H - 96; let idx = 0, yy = top;
    const rowH = 66, visible = Math.floor((bottom - top) / rowH); const maxScroll = Math.max(0, nList - visible); if (m.focus < nList) { if (m.focus < this.scroll) this.scroll = m.focus; if (m.focus >= this.scroll + visible) this.scroll = m.focus - visible + 1; } this.scroll = Math.min(this.scroll, maxScroll);
    const tiles = s.tiles ?? []; const listRows = tiles.length ? Math.min(nList, 1) : visible;
    for (let i = this.scroll; i < nList && idx < listRows; i++, idx++) { this.row(c, all[i], i, 48, yy, W - 96, rowH - 8, i === m.focus); yy += rowH; }
    if (tiles.length) {
      const cols = 8, tw = (W - 96 - (cols - 1) * 10) / cols, th = 96;
      const capacity = cols * Math.max(1, Math.floor((bottom - yy) / (th + 10)));
      const pages = Math.ceil(tiles.length / capacity);
      if (this.gridId !== s.id) { this.page = 0; this.gridId = s.id; this.gridFocus = -1; }
      if (m.focus >= nList && m.focus !== this.gridFocus) this.page = Math.floor((m.focus - nList) / capacity);
      this.gridFocus = m.focus;
      this.page = Math.min(pages - 1, Math.max(0, this.page));
      const start = this.page * capacity;
      for (let k = 0; k < capacity && start + k < tiles.length; k++) {
        const i = nList + start + k;
        this.tile(c, tiles[start + k], i, 48 + (k % cols) * (tw + 10), yy + 6 + Math.floor(k / cols) * (th + 10), tw, th, i === m.focus);
      }
      m.gridCols = cols;
      if (pages > 1) {
        c.fillStyle = '#8fa6bd'; c.font = '28px "Share Tech Mono", monospace';
        c.fillText(`PAGE ${this.page + 1} / ${pages}`, 620, H - 66);
        if (this.page > 0) this.button(c, '‹ PREV', W - 420, H - 78, 176, 56, -4);
        if (this.page < pages - 1) this.button(c, 'NEXT ›', W - 224, H - 78, 176, 56, -5);
      }
    }
    // footer controls
    const fy = H - 78; if (!s.noBack && (m.stack.length > 1 || s.back)) this.button(c, '‹ BACK', 48, fy, 220, 56, -1);
    if (!tiles.length && maxScroll > 0) { this.button(c, '▲', W - 48 - 250, fy, 120, 56, -2); this.button(c, '▼', W - 48 - 120, fy, 120, 56, -3); }
    if (this.showInput && !this.message) { const k = this.xr.sticks, f = (v: number) => (v >= 0 ? '+' : '') + v.toFixed(2); c.fillStyle = '#53657a'; c.font = '22px "Share Tech Mono", monospace'; c.textAlign = 'center'; c.fillText(`STICKS  L ${f(k.lx)} ${f(k.ly)}   R ${f(k.rx)} ${f(k.ry)}`, W / 2, H - 26); c.textAlign = 'left'; }
    if (this.message) { c.fillStyle = '#ffb62e'; c.font = '24px "Share Tech Mono", monospace'; c.textAlign = 'center'; c.fillText(this.message.slice(0, 84), W / 2, H - 26); c.textAlign = 'left'; }
    this.tex.needsUpdate = true;
  }
  /** Home screen: the same trials, game cards and link row as the desktop menu. */
  private home(c: CanvasRenderingContext2D, s: NonNullable<Menu['screen']>) {
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(2,9,16,.92)'; c.fillRect(24, 18, W - 48, 144);
    const m = this.menu, all = m.all; c.fillStyle = '#f4fbff'; c.font = '700 60px "Syncopate", sans-serif'; c.fillText('TRON', 48, 44); const w = c.measureText('TRON ').width; c.fillStyle = '#4fe3ff'; c.fillText('ENGAGED', 48 + w, 44);
    c.fillStyle = '#8fa6bd'; c.font = '26px "Share Tech Mono", monospace'; c.fillText('POINT AND PULL THE TRIGGER', 48, 124);
    const cards = all.filter((x) => x.kind === 'button' && x.card), cw = (W - 96 - 28) / 2, ch = 430, cy = 334;
    all.forEach((it, i) => {
      if (it.kind !== 'button') return; const focus = i === m.focus;
      if (it.feature) {
        const y = 176, h = 132;
        c.fillStyle = focus ? '#40230f' : '#1f1613'; c.fillRect(48, y, W - 96, h);
        c.strokeStyle = focus ? '#ffd593' : '#bf763d'; c.lineWidth = focus ? 4 : 2; c.strokeRect(48, y, W - 96, h);
        c.beginPath(); c.arc(118, y + 66, 38, 0, 2 * Math.PI); c.stroke();
        c.fillStyle = '#ffe3b4'; c.font = '700 44px "Syncopate", sans-serif'; c.fillText(it.label.toUpperCase(), 186, y + 22);
        c.font = '500 30px "Saira Condensed", sans-serif'; c.fillText(it.sub ?? '', 188, y + 78);
        c.textAlign = 'right'; c.font = '26px "Share Tech Mono", monospace'; c.fillText((it.tag ?? '').toUpperCase(), W - 48, 124);
        c.fillText('PLAY  »', W - 90, y + 54); c.textAlign = 'left';
        this.rects.push({ x: 48, y, w: W - 96, h, i });
      }
      if (it.card) {
        const k = cards.indexOf(it), x = 48 + k * (cw + 28), cd = it.card;
        const size = this.art.naturalWidth / 2, accent = k ? '#ff704c' : '#4fe3ff', edge = focus ? accent : '#7da8bf';
        c.fillStyle = '#051526'; c.fillRect(x, cy, cw, ch);
        if (size) c.drawImage(this.art, cd.glyph === 'disc' ? 0 : size, size, size, size * ch / cw, x, cy, cw, ch);
        const shade = c.createLinearGradient(0, cy + 96, 0, cy + ch);
        shade.addColorStop(0, 'rgba(1,9,16,0)'); shade.addColorStop(.7, 'rgba(1,9,16,.96)'); shade.addColorStop(1, '#010910');
        c.fillStyle = shade; c.fillRect(x, cy, cw, ch);
        c.fillStyle='#07131f'; c.fillRect(x+28,cy+20,cw-56,8);
        c.fillStyle=accent; c.fillRect(x+28,cy+20,(cw-56)*cd.done/cd.total,8);
        c.font='28px "Share Tech Mono", monospace';
        c.fillText(cd.done+' / '+cd.total,x+28,cy+40);
        c.strokeStyle = edge; c.lineWidth = focus ? 5 : 2; c.strokeRect(x, cy, cw, ch);
        c.fillStyle = '#fff'; c.font = '700 41px "Syncopate", sans-serif';
        c.fillText(it.label.toUpperCase(), x + 28, cy + 236, cw - 56);
        c.font = '500 27px "Saira Condensed", sans-serif'; c.fillStyle = '#cae6ef';
        c.fillText(cd.next, x + 28, cy + 294, cw - 56);
        c.fillStyle = focus ? edge : '#092436'; c.fillRect(x + 28, cy + 346, cw - 56, 58);
        c.strokeRect(x + 28, cy + 346, cw - 56, 58);
        c.fillStyle = focus ? '#01131b' : '#fff'; c.font = '600 30px "Saira Condensed", sans-serif';
        c.fillText('PLAY   ›', x + 54, cy + 359); c.textAlign = 'right';
        c.fillText(`${cd.done} / ${cd.total}`, x + cw - 54, cy + 359); c.textAlign = 'left';
        this.rects.push({ x, y: cy, w: cw, h: ch, i });
      }
    });
    const links = all.map((it, i) => ({ it, i })).filter((q) => q.it.kind === 'button' && q.it.link), lw = (W - 96 - (links.length - 1) * 16) / links.length, ly = cy + ch + 40;
    for (const [k, q] of links.entries()) { const x = 48 + k * (lw + 16), focus = q.i === m.focus, it = q.it as any; c.fillStyle = focus ? 'rgba(79,227,255,0.2)' : 'rgba(2,12,24,.94)'; c.fillRect(x, ly, lw, 84); c.strokeStyle = focus ? '#4fe3ff' : 'rgba(150,215,255,0.3)'; c.lineWidth = 2; c.strokeRect(x, ly, lw, 84); c.fillStyle = focus ? '#fff' : '#c9d8e6'; c.font = '500 32px "Saira Condensed", sans-serif'; c.textAlign = 'center'; c.fillText(String(it.label).toUpperCase(), x + lw / 2, ly + 24); c.textAlign = 'left'; this.rects.push({ x, y: ly, w: lw, h: 84, i: q.i }); }
    if (this.message) { c.fillStyle = '#ffb62e'; c.font = '24px "Share Tech Mono", monospace'; c.textAlign = 'center'; c.fillText(this.message.slice(0, 84), W / 2, H - 40); c.textAlign = 'left'; }
  }
  /** Shown at the foot of the panel: runtime errors are otherwise invisible inside a headset. */
  message = ''; setMessage(m: string) { this.message = m; this.dirty = true; }
  /** Set while a game is paused. */ showInput = false; private inputT = 0;
  private wrap(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, lh: number, max: number) { const words = text.split(' '); let line = '', n = 0; for (const wd of words) { if (c.measureText(line + wd).width > w && line) { c.fillText(line, x, y); y += lh; line = ''; if (++n >= max) return y; } line += wd + ' '; } if (line) { c.fillText(line, x, y); y += lh; } return y; }
  private button(c: CanvasRenderingContext2D, label: string, x: number, y: number, w: number, h: number, i: number) { c.strokeStyle = 'rgba(150,215,255,0.6)'; c.lineWidth = 2; c.strokeRect(x, y, w, h); c.fillStyle = '#e8f4ff'; c.font = '600 30px "Saira Condensed", sans-serif'; c.textAlign = 'center'; c.fillText(label, x + w / 2, y + 12); c.textAlign = 'left'; this.rects.push({ x, y, w, h, i }); }
  private row(c: CanvasRenderingContext2D, it: Item, i: number, x: number, y: number, w: number, h: number, focus: boolean) {
    if (it.kind === 'title') { c.fillStyle = '#8fa6bd'; c.font = '24px "Share Tech Mono", monospace'; c.fillText(it.label.toUpperCase().slice(0, 70), x, y + 18); return; }
    if (it.kind === 'row') { c.fillStyle = '#8fa6bd'; c.font = '500 30px "Saira Condensed", sans-serif'; c.fillText(it.label.slice(0, it.value.length > 34 ? 22 : 44), x + 12, y + 10); c.fillStyle = it.total ? '#4fe3ff' : '#e8f4ff'; if (it.value.length > 34) { c.font = '500 25px "Saira Condensed", sans-serif'; this.wrap(c, it.value, x + w * 0.36, y + 1, w * 0.64 - 12, 27, 2); } else { c.textAlign = 'right'; c.font = '600 32px "Saira Condensed", sans-serif'; c.fillText(it.value, x + w - 12, y + 8); c.textAlign = 'left'; } c.fillStyle = 'rgba(150,215,255,0.2)'; c.fillRect(x, y + h, w, 1); return; }
    const dis = it.kind === 'button' && it.disabled; c.globalAlpha = dis ? 0.4 : 1;
    c.fillStyle = focus ? 'rgba(79,227,255,0.2)' : 'rgba(150,215,255,0.05)'; c.fillRect(x, y, w, h); if (focus) { c.strokeStyle = '#4fe3ff'; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, w - 2, h - 2); }
    c.fillStyle = '#e8f4ff'; c.font = '500 36px "Saira Condensed", sans-serif'; const label = 'label' in it ? it.label.toUpperCase() : ''; c.fillText(label.slice(0, 34), x + 26, y + 8);
    c.textAlign = 'right';
    if (it.kind === 'button') { if (it.tag) { c.fillStyle = '#ffb62e'; c.font = '26px "Share Tech Mono", monospace'; c.fillText(it.tag, x + w - 20, y + 16); } else if (it.sub) { c.fillStyle = '#8fa6bd'; c.font = '26px "Saira Condensed", sans-serif'; c.fillText(it.sub.slice(0, 44), x + w - 20, y + 15); } }
    else { c.fillStyle = '#4fe3ff'; c.font = '600 34px "Saira Condensed", sans-serif'; const adj = it.kind === 'slider' || it.kind === 'choice'; c.fillText((adj ? '‹   ' : '') + itemValue(it).toUpperCase() + (adj ? '   ›' : ''), x + w - 20, y + 10); }
    c.textAlign = 'left'; c.globalAlpha = 1; this.rects.push({ x, y, w, h, i });
  }
  private tile(c: CanvasRenderingContext2D, it: Item, i: number, x: number, y: number, w: number, h: number, focus: boolean) {
    if (it.kind !== 'tile') return; c.globalAlpha = it.state === 'locked' ? 0.35 : 1; c.fillStyle = focus ? 'rgba(79,227,255,0.25)' : 'rgba(150,215,255,0.07)'; c.fillRect(x, y, w, h); c.strokeStyle = focus ? '#4fe3ff' : it.boss ? 'rgba(255,77,94,0.7)' : 'rgba(150,215,255,0.3)'; c.lineWidth = 2; c.strokeRect(x, y, w, h);
    c.fillStyle = it.state === 'done' ? '#6dffb0' : it.boss ? '#ff4d5e' : '#8fa6bd'; c.font = '34px "Share Tech Mono", monospace'; c.fillText(it.no, x + 10, y + 8); c.fillStyle = '#8fa6bd'; c.font = '24px "Share Tech Mono", monospace'; c.textAlign = 'right'; c.fillText(it.icon ?? '', x + w - 10, y + 10); c.textAlign = 'left';
    c.fillStyle = '#e8f4ff'; c.font = '22px "Saira Condensed", sans-serif'; c.fillText(it.label.toUpperCase().slice(0, 15), x + 10, y + 54); c.globalAlpha = 1; this.rects.push({ x, y, w, h, i });
  }
}
