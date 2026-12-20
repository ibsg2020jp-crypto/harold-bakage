/* ハロルド村のハロルド - 自作軽量ランタイム
 * RPGツクールMZ形式に寄せたJSONデータ (data/*.json) を fetch して動かす。
 * 公式MZコアスクリプト・公式素材は一切使っていない。描画は全てCanvas自作。
 *
 * 実装するイベントコマンドのサブセット:
 *   101/401 文章表示 (制御文字 \V[n] \N[n] \G 対応), 102/402/403/404 選択肢,
 *   111/411/412 条件分岐 (スイッチ/変数/所持金), 121 スイッチ操作, 122 変数操作,
 *   125 所持金の増減, 201 場所移動, 230 ウェイト, 108/408 コメント(無視)
 * タイルID (data配列レイヤー0, 本ランタイム定義):
 *   0:草 1:道 2:壁/屋根 3:水 4:畑/店内では木の床 5:井戸/店内ではカウンター 6:木 7:花畑
 */
'use strict';

const TILE = 48;
const PASSABLE = new Set([0, 1, 4, 7]);
const DIR = { down: 2, left: 4, right: 6, up: 8 };
const DIR_DXY = { 2: [0, 1], 4: [-1, 0], 6: [1, 0], 8: [0, -1] };

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const elGold = document.getElementById('gold');
const elGoal = document.getElementById('goal');
const elMsg = document.getElementById('msg');
const elMsgName = elMsg.querySelector('.name');
const elMsgText = elMsg.querySelector('.text');
const elChoices = document.getElementById('choices');
const elTitle = document.getElementById('title');
const elEnding = document.getElementById('ending');
const elEndingText = document.getElementById('endingText');

const state = {
  started: false, ended: false, busy: false,
  gold: 0, switches: [], variables: [],
  system: null, actors: null,
  mapId: 0, map: null,
  player: { x: 0, y: 0, px: 0, py: 0, dir: 2, moving: false, tx: 0, ty: 0, anim: 0 },
};
const GOAL_GOLD = 300;

/* ---------------- データ読み込み ---------------- */
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' -> ' + res.status);
  return res.json();
}
function tileAt(map, x, y) {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return 2;
  return map.data[y * map.width + x];
}
async function loadMap(mapId, x, y, dir) {
  const id = String(mapId).padStart(3, '0');
  state.map = await fetchJson('data/Map' + id + '.json');
  state.mapId = mapId;
  canvas.width = state.map.width * TILE;
  canvas.height = state.map.height * TILE;
  const p = state.player;
  p.x = p.tx = x; p.y = p.ty = y;
  p.px = x * TILE; p.py = y * TILE;
  p.dir = dir || 2; p.moving = false;
  refreshEvents();
}
function activePage(ev) {
  for (let i = ev.pages.length - 1; i >= 0; i--) {
    const c = ev.pages[i].conditions;
    if (c.switch1Valid && !state.switches[c.switch1Id]) continue;
    if (c.switch2Valid && !state.switches[c.switch2Id]) continue;
    if (c.variableValid && (state.variables[c.variableId] || 0) < c.variableValue) continue;
    return ev.pages[i];
  }
  return null;
}
let currentEvents = []; // {ev, page, x, y}
function refreshEvents() {
  currentEvents = [];
  for (const ev of state.map.events) {
    if (!ev) continue;
    const page = activePage(ev);
    if (page) currentEvents.push({ ev, page, x: ev.x, y: ev.y });
  }
}
function eventAt(x, y) {
  return currentEvents.find(e => e.x === x && e.y === y);
}

/* ---------------- 描画 ---------------- */
function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; return ((h ^ (h >> 13)) >>> 0) / 4294967295; }

function drawTile(x, y, id) {
  const px = x * TILE, py = y * TILE, inShop = state.mapId === 2;
  ctx.save(); ctx.translate(px, py);
  switch (id) {
    case 0: // 草
      ctx.fillStyle = '#57a047'; ctx.fillRect(0, 0, 48, 48);
      ctx.fillStyle = '#4c9040';
      for (let i = 0; i < 4; i++) { const r = hash(x * 4 + i, y); ctx.fillRect((r * 40) | 0, ((hash(y, x * 3 + i)) * 40) | 0, 5, 5); }
      ctx.strokeStyle = '#3f7d35'; ctx.beginPath();
      ctx.moveTo(8 + hash(x, y) * 8, 40); ctx.lineTo(11 + hash(x, y) * 8, 32); ctx.moveTo(34, 14 + hash(y, x) * 6); ctx.lineTo(37, 7 + hash(y, x) * 6); ctx.stroke();
      break;
    case 1: // 道
      ctx.fillStyle = '#d9c08a'; ctx.fillRect(0, 0, 48, 48);
      ctx.fillStyle = '#cbb37e';
      for (let i = 0; i < 5; i++) ctx.fillRect((hash(x + i, y * 7) * 42) | 0, (hash(y * 3, x + i) * 42) | 0, 4, 3);
      break;
    case 2: // 壁/屋根
      if (inShop) {
        ctx.fillStyle = '#6b4a2f'; ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#7d5836'; ctx.fillRect(0, 0, 48, 10);
        ctx.fillStyle = '#54391f'; ctx.fillRect(0, 44, 48, 4);
      } else {
        ctx.fillStyle = '#a03d31'; ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#b84a3a'; ctx.fillRect(0, 6, 48, 10); ctx.fillRect(0, 26, 48, 10);
        ctx.fillStyle = '#8c352a'; ctx.fillRect(0, 16, 48, 4); ctx.fillRect(0, 36, 48, 4);
        ctx.fillStyle = '#f0e0c0'; ctx.fillRect(0, 42, 48, 6);
      }
      break;
    case 3: // 水
      ctx.fillStyle = '#3a6fd8'; ctx.fillRect(0, 0, 48, 48);
      ctx.strokeStyle = '#7fa8ee'; ctx.beginPath();
      ctx.moveTo(4, 14 + hash(x, y) * 4); ctx.lineTo(20, 14 + hash(x, y) * 4);
      ctx.moveTo(26, 32); ctx.lineTo(44, 32); ctx.stroke();
      break;
    case 4: // 畑 / 店内では木の床
      if (inShop) {
        ctx.fillStyle = '#b0824f'; ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#a1743f'; ctx.fillRect(0, 0, 48, 3); ctx.fillRect(0, 24, 48, 3);
        ctx.fillRect(20, 3, 3, 21); ctx.fillRect(40, 27, 3, 21);
      } else {
        ctx.fillStyle = '#8a6134'; ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#77522a'; ctx.fillRect(0, 8, 48, 5); ctx.fillRect(0, 26, 48, 5);
        ctx.fillStyle = '#69b455';
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(9 + i * 15, 20, 4, 0, 7); ctx.arc(9 + i * 15, 38, 4, 0, 7); ctx.fill(); }
      }
      break;
    case 5: // 井戸 / 店内ではカウンター
      if (inShop) {
        ctx.fillStyle = '#b0824f'; ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#7d4f26'; ctx.fillRect(0, 4, 48, 40);
        ctx.fillStyle = '#96682f'; ctx.fillRect(0, 4, 48, 10);
        ctx.fillStyle = '#5f3c1a'; ctx.fillRect(0, 40, 48, 4);
      } else {
        ctx.fillStyle = '#57a047'; ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#8d8d94'; ctx.fillRect(8, 18, 32, 26);
        ctx.fillStyle = '#6e6e75'; ctx.fillRect(8, 18, 32, 6);
        ctx.fillStyle = '#a03d31'; ctx.fillRect(4, 6, 40, 8);
        ctx.fillStyle = '#6b4a2f'; ctx.fillRect(6, 12, 5, 10); ctx.fillRect(37, 12, 5, 10);
        ctx.fillStyle = '#274b8f'; ctx.fillRect(17, 26, 14, 10);
      }
      break;
    case 6: // 木
      ctx.fillStyle = '#57a047'; ctx.fillRect(0, 0, 48, 48);
      ctx.fillStyle = '#6b4a2f'; ctx.fillRect(21, 30, 6, 14);
      ctx.fillStyle = '#2f7031'; ctx.beginPath(); ctx.arc(24, 20, 17, 0, 7); ctx.fill();
      ctx.fillStyle = '#3c8a40'; ctx.beginPath(); ctx.arc(16, 14, 9, 0, 7); ctx.arc(31, 12, 8, 0, 7); ctx.fill();
      break;
    case 7: // 花畑
      ctx.fillStyle = '#57a047'; ctx.fillRect(0, 0, 48, 48);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = ['#ff7fa5', '#ffd94d', '#ffffff'][i % 3];
        ctx.beginPath(); ctx.arc(7 + hash(x * 9, i + y) * 36, 7 + hash(i + x, y * 9) * 36, 3, 0, 7); ctx.fill();
      }
      break;
  }
  ctx.restore();
}

/* ハロルド (自作ドット絵風): 金髪・青い服。dir: 2下 4左 6右 8上 */
function drawHarold(px, py, dir, bob) {
  ctx.save(); ctx.translate(px, py + bob);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(24, 44, 13, 4, 0, 0, 7); ctx.fill();
  // 体 (青いチュニック + ベルト)
  ctx.fillStyle = '#2a4d9b'; ctx.fillRect(14, 26, 20, 14);
  ctx.fillStyle = '#6b4a2f'; ctx.fillRect(14, 35, 20, 3);
  ctx.fillStyle = '#ffd94d'; ctx.fillRect(22, 35, 4, 3);
  ctx.fillStyle = '#3a3a44'; ctx.fillRect(15, 40, 7, 6); ctx.fillRect(26, 40, 7, 6); // 脚
  // 腕
  ctx.fillStyle = '#f2c894'; ctx.fillRect(10, 27, 4, 10); ctx.fillRect(34, 27, 4, 10);
  ctx.fillStyle = '#2a4d9b'; ctx.fillRect(10, 27, 4, 5); ctx.fillRect(34, 27, 4, 5);
  // 頭
  ctx.fillStyle = '#f2c894'; ctx.fillRect(14, 8, 20, 16);
  // 金髪
  ctx.fillStyle = '#f7d038';
  if (dir === 8) { ctx.fillRect(13, 6, 22, 19); } // 後ろ向きは髪で顔が隠れる
  else {
    ctx.fillRect(13, 5, 22, 8); ctx.fillRect(13, 5, 4, 14);
    if (dir === 2) ctx.fillRect(31, 5, 4, 14);
    if (dir === 6) ctx.fillRect(13, 5, 4, 12);
    if (dir === 4) ctx.fillRect(31, 5, 4, 12);
  }
  // 目
  ctx.fillStyle = '#22222e';
  if (dir === 2) { ctx.fillRect(18, 17, 3, 4); ctx.fillRect(27, 17, 3, 4); }
  if (dir === 6) { ctx.fillRect(28, 17, 3, 4); }
  if (dir === 4) { ctx.fillRect(17, 17, 3, 4); }
  ctx.restore();
}
function drawObject(name, px, py) {
  ctx.save(); ctx.translate(px, py);
  if (name.includes('樽')) {
    ctx.fillStyle = '#8a6134'; ctx.fillRect(10, 12, 28, 32);
    ctx.fillStyle = '#77522a'; ctx.fillRect(10, 20, 28, 4); ctx.fillRect(10, 34, 28, 4);
    ctx.fillStyle = '#a87f45'; ctx.fillRect(10, 12, 28, 5);
  } else if (name.includes('看板')) {
    ctx.fillStyle = '#6b4a2f'; ctx.fillRect(21, 22, 6, 22);
    ctx.fillStyle = '#a87f45'; ctx.fillRect(6, 6, 36, 18);
    ctx.fillStyle = '#54391f'; ctx.fillRect(9, 10, 30, 3); ctx.fillRect(9, 16, 22, 3);
  } else if (name.includes('出口')) {
    ctx.fillStyle = '#7a2e2e'; ctx.fillRect(2, 34, 44, 12);
    ctx.fillStyle = '#96682f'; ctx.fillRect(2, 32, 44, 3);
  } else if (name.includes('料金表')) {
    ctx.fillStyle = '#f5efdc'; ctx.fillRect(14, 14, 20, 24);
    ctx.fillStyle = '#888'; ctx.fillRect(17, 19, 14, 2); ctx.fillRect(17, 24, 14, 2); ctx.fillRect(17, 29, 10, 2);
  }
  ctx.restore();
}
function render() {
  if (!state.map) return;
  const m = state.map;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) drawTile(x, y, tileAt(m, x, y));
  const drawables = [];
  for (const e of currentEvents) drawables.push({ y: e.y, ev: e });
  drawables.push({ y: state.player.y, player: true });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) {
    if (d.player) {
      const p = state.player;
      const bob = p.moving ? Math.abs(Math.sin(p.anim * 0.35)) * -2 : 0;
      drawHarold(p.px, p.py, p.dir, bob);
    } else {
      const img = d.ev.page.image;
      if (img.characterName) drawHarold(d.ev.x * TILE, d.ev.y * TILE, img.direction, 0);
      else drawObject(d.ev.ev.name, d.ev.x * TILE, d.ev.y * TILE);
    }
  }
}

/* ---------------- 入力 ---------------- */
const held = { up: false, down: false, left: false, right: false };
const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
let confirmPressed = false, cancelPressed = false;
window.addEventListener('keydown', e => {
  if (KEYMAP[e.code]) { held[KEYMAP[e.code]] = true; e.preventDefault(); }
  if (e.code === 'Enter' || e.code === 'KeyZ') { confirmPressed = true; e.preventDefault(); }
  if (e.code === 'Escape' || e.code === 'KeyX') { cancelPressed = true; e.preventDefault(); }
});
window.addEventListener('keyup', e => { if (KEYMAP[e.code]) held[KEYMAP[e.code]] = false; });
function bindHold(el, on, off) {
  const start = e => { e.preventDefault(); on(); };
  const end = e => { e.preventDefault(); off(); };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', end); el.addEventListener('pointerleave', end); el.addEventListener('pointercancel', end);
}
document.querySelectorAll('#dpad button').forEach(btn => {
  bindHold(btn, () => { held[btn.dataset.dir] = true; }, () => { held[btn.dataset.dir] = false; });
});
bindHold(document.getElementById('btnA'), () => { confirmPressed = true; }, () => {});
bindHold(document.getElementById('btnB'), () => { cancelPressed = true; }, () => {});
function heldDir() {
  if (held.up) return 8; if (held.down) return 2; if (held.left) return 4; if (held.right) return 6;
  return 0;
}

/* ---------------- 移動 ---------------- */
function isBlocked(x, y) {
  if (!PASSABLE.has(tileAt(state.map, x, y))) return true;
  const e = eventAt(x, y);
  if (e && e.page.priorityType === 1 && !e.page.through) return true;
  return false;
}
function stepPlayer(dt) {
  const p = state.player;
  if (p.moving) {
    const speed = 190 * dt; // px/秒
    const dx = p.tx * TILE - p.px, dy = p.ty * TILE - p.py;
    const dist = Math.hypot(dx, dy);
    if (dist <= speed) {
      p.px = p.tx * TILE; p.py = p.ty * TILE; p.x = p.tx; p.y = p.ty; p.moving = false;
      onPlayerArrive();
    } else {
      p.px += dx / dist * speed; p.py += dy / dist * speed; p.anim++;
    }
    return;
  }
  if (state.busy || !state.started || state.ended) return;
  const dir = heldDir();
  if (!dir) return;
  p.dir = dir;
  const [dx, dy] = DIR_DXY[dir];
  const nx = p.x + dx, ny = p.y + dy;
  if (!isBlocked(nx, ny)) { p.tx = nx; p.ty = ny; p.moving = true; }
}
function onPlayerArrive() {
  const e = eventAt(state.player.x, state.player.y);
  if (e && (e.page.trigger === 1 || e.page.trigger === 2)) runEvent(e);
}

/* ---------------- イベント実行 ---------------- */
function parseList(list) {
  let i = 0;
  function parseBlock(minIndent) {
    const nodes = [];
    while (i < list.length) {
      const cmd = list[i];
      if (cmd.code === 0) { i++; continue; }
      if (cmd.indent < minIndent) break;
      if ([402, 403, 404, 411, 412].includes(cmd.code)) break;
      if (cmd.code === 101) {
        const name = cmd.parameters[4] || '';
        const lines = []; i++;
        while (i < list.length && list[i].code === 401) { lines.push(list[i].parameters[0]); i++; }
        nodes.push({ type: 'text', name, lines });
      } else if (cmd.code === 102) {
        const node = { type: 'choice', params: cmd.parameters, branches: {}, cancel: null };
        const baseIndent = cmd.indent; i++;
        while (i < list.length && list[i].code !== 404) {
          const c = list[i];
          if (c.code === 402) {
            i++; node.branches[c.parameters[0]] = parseBlock(baseIndent + 1);
          } else if (c.code === 403) {
            i++; node.cancel = parseBlock(baseIndent + 1);
          } else break;
        }
        if (i < list.length && list[i].code === 404) i++;
        nodes.push(node);
      } else if (cmd.code === 111) {
        const node = { type: 'cond', params: cmd.parameters, then: [], els: [] };
        const baseIndent = cmd.indent; i++;
        node.then = parseBlock(baseIndent + 1);
        if (i < list.length && list[i].code === 411) { i++; node.els = parseBlock(baseIndent + 1); }
        if (i < list.length && list[i].code === 412) i++;
        nodes.push(node);
      } else {
        nodes.push({ type: 'cmd', code: cmd.code, params: cmd.parameters }); i++;
      }
    }
    return nodes;
  }
  return parseBlock(0);
}
function evalCond(params) {
  const t = params[0];
  if (t === 0) return (!!state.switches[params[1]]) === (params[2] === 0);
  if (t === 1) {
    const v = state.variables[params[1]] || 0, val = params[3], cmp = params[4];
    return [v === val, v >= val, v <= val, v > val, v < val, v !== val][cmp];
  }
  if (t === 7) return params[2] === 0 ? state.gold >= params[1] : state.gold <= params[1];
  return true;
}
function applyTextCodes(s) {
  return s.replace(/\\V\[(\d+)\]/gi, (_, n) => String(state.variables[+n] || 0))
          .replace(/\\N\[(\d+)\]/gi, (_, n) => (state.actors[+n] ? state.actors[+n].name : ''))
          .replace(/\\G/gi, state.system.currencyUnit);
}
let msgResolve = null, choiceResolve = null, choiceSel = 0, choiceCount = 0, choiceCancelType = -1;
function showText(name, lines) {
  return new Promise(resolve => {
    elMsgName.textContent = name; elMsgName.style.display = name ? 'block' : 'none';
    elMsgText.textContent = lines.map(applyTextCodes).join('\n');
    elMsg.style.display = 'block'; msgResolve = resolve;
  });
}
function showChoices(choices, cancelType) {
  return new Promise(resolve => {
    choiceResolve = resolve; choiceSel = 0; choiceCount = choices.length; choiceCancelType = cancelType;
    elChoices.innerHTML = '';
    choices.forEach((c, idx) => {
      const b = document.createElement('button');
      b.textContent = c; if (idx === 0) b.classList.add('sel');
      b.addEventListener('click', () => pickChoice(idx));
      elChoices.appendChild(b);
    });
    elChoices.style.display = 'block';
  });
}
function pickChoice(idx) {
  if (!choiceResolve) return;
  elChoices.style.display = 'none';
  const r = choiceResolve; choiceResolve = null; r(idx);
}
function updateHud() {
  elGold.textContent = state.gold + ' G';
  elGoal.textContent = Math.max(0, GOAL_GOLD - state.gold) + ' G';
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function runNodes(nodes) {
  for (const node of nodes) {
    if (node.type === 'text') await showText(node.name, node.lines);
    else if (node.type === 'choice') {
      const idx = await showChoices(node.params[0], node.params[1]);
      if (idx === -1) { if (node.cancel) await runNodes(node.cancel); }
      else if (node.branches[idx]) await runNodes(node.branches[idx]);
    }
    else if (node.type === 'cond') await runNodes(evalCond(node.params) ? node.then : node.els);
    else if (node.type === 'cmd') {
      const p = node.params;
      if (node.code === 121) for (let s = p[0]; s <= p[1]; s++) state.switches[s] = (p[2] === 0);
      else if (node.code === 122) {
        for (let v = p[0]; v <= p[1]; v++) {
          const cur = state.variables[v] || 0, val = p[4];
          state.variables[v] = p[2] === 0 ? val : p[2] === 1 ? cur + val : p[2] === 2 ? cur - val : cur;
        }
      }
      else if (node.code === 125) { state.gold = Math.max(0, state.gold + (p[0] === 0 ? p[2] : -p[2])); updateHud(); }
      else if (node.code === 201) await loadMap(p[1], p[2], p[3], p[4]);
      else if (node.code === 230) await wait(p[0] * 16.7);
      // 108/408 コメント等は無視
    }
  }
}
async function runEvent(e) {
  if (state.busy) return;
  state.busy = true;
  // プレイヤーの方を向く (キャラ表示のあるイベント)
  if (e.page.image.characterName) {
    const dx = state.player.x - e.x, dy = state.player.y - e.y;
    if (Math.abs(dx) + Math.abs(dy) === 1) e.page.image.direction = dx === 1 ? 6 : dx === -1 ? 4 : dy === 1 ? 2 : 8;
  }
  try { await runNodes(parseList(e.page.list)); } catch (err) { console.error(err); }
  refreshEvents();
  state.busy = false;
  if (state.switches[20] && !state.ended) showEnding();
}
function tryInteract() {
  if (state.busy || !state.started || state.ended) return;
  const p = state.player;
  const [dx, dy] = DIR_DXY[p.dir];
  let e = eventAt(p.x + dx, p.y + dy);
  if (!e && !PASSABLE.has(tileAt(state.map, p.x + dx, p.y + dy))) {
    // カウンター越しの会話 (MZのカウンター判定の代替)
    e = eventAt(p.x + dx * 2, p.y + dy * 2);
  }
  if (e && e.page.trigger === 0) runEvent(e);
}

/* ---------------- タイトル / エンディング ---------------- */
function showEnding() {
  state.ended = true;
  elEndingText.innerHTML = '改名費用 300G を払い、選んだ新しい名前は「ハロルド」。<br>' +
    '名前は1ミリも変わらなかったが、村中32人のハロルドの中から<br>「本物のハロルド」の称号を勝ち取った。<br>――これが、デフォルト名の誇りである。';
  elEnding.style.display = 'flex';
}
function pressConfirm() {
  if (!state.started) {
    state.started = true; elTitle.style.display = 'none'; return;
  }
  if (state.ended) { location.reload(); return; }
  if (msgResolve) { elMsg.style.display = 'none'; const r = msgResolve; msgResolve = null; r(); return; }
  if (choiceResolve) { pickChoice(choiceSel); return; }
  tryInteract();
}
function pressCancel() {
  // cancelType が -2 (キャンセル分岐あり) の時だけキャンセル可。-1 はキャンセル不可 (MZ準拠)
  if (choiceResolve && choiceCancelType === -2) pickChoice(-1);
}
elTitle.addEventListener('click', pressConfirm);
elEnding.addEventListener('click', pressConfirm);
elMsg.addEventListener('click', () => { if (msgResolve) pressConfirm(); });
canvas.addEventListener('click', () => { if (!state.started) pressConfirm(); });

/* ---------------- メインループ ---------------- */
let lastTs = 0;
function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0); lastTs = ts;
  if (confirmPressed) {
    confirmPressed = false;
    if (choiceResolve) { /* 選択は下のキー処理と共用 */ }
    pressConfirm();
  }
  if (cancelPressed) { cancelPressed = false; pressCancel(); }
  if (choiceResolve) {
    let moved = false;
    if (held.up && !loop._upPrev) { choiceSel = (choiceSel + choiceCount - 1) % choiceCount; moved = true; }
    if (held.down && !loop._downPrev) { choiceSel = (choiceSel + 1) % choiceCount; moved = true; }
    if (moved) [...elChoices.children].forEach((b, i) => b.classList.toggle('sel', i === choiceSel));
    loop._upPrev = held.up; loop._downPrev = held.down;
  }
  stepPlayer(dt);
  render();
  requestAnimationFrame(loop);
}

/* ---------------- 起動 ---------------- */
(async function boot() {
  try {
    state.system = await fetchJson('data/System.json');
    state.actors = await fetchJson('data/Actors.json');
    document.title = state.system.gameTitle;
    await loadMap(state.system.startMapId, state.system.startX, state.system.startY, 2);
    updateHud();
    elTitle.style.display = 'flex';
    requestAnimationFrame(loop);
  } catch (err) {
    document.body.insertAdjacentHTML('beforeend',
      '<p style="color:#f88;padding:12px">読み込みに失敗しました。HTTPサーバー経由で開いてください。<br>' + err.message + '</p>');
    console.error(err);
  }
})();
