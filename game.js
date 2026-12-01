const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let bossName = 'BOSS';
const bossImage = new Image();
let bossImageLoaded = false;

let changeAt = 0;
let bossTimer;

bossImage.onload = () => {
  bossImageLoaded = true;
};

function setBossImage(src) {
  bossImageLoaded = false;
  bossImage.src = src;
}

async function loadBossData() {
  try {
    const response = await fetch('/api/v1/bosses/random');
    const data = await response.json();

    if (data && data.name) bossName = data.name;
    if (data && data.image) setBossImage(data.image);

    const waitMs = (Number(data.next_change_seconds) || 300) * 1000;
    changeAt = Date.now() + waitMs;
    clearTimeout(bossTimer);
    bossTimer = setTimeout(loadBossData, waitMs + 500);
  } catch (err) {
    console.error('Boss verisi alınamadı:', err);
    clearTimeout(bossTimer);
    bossTimer = setTimeout(loadBossData, 5000);
  }
}

loadBossData();

const battleBox = {
  x: 185,
  y: 170,
  width: 270,
  height: 245,
  borderWidth: 4
};

const player = {
  x: battleBox.x + battleBox.width / 2 - 4.5,
  y: battleBox.y + battleBox.height / 2 - 4.5,
  size: 9,
  speed: 4
};

const keys = {};

document.addEventListener('keydown', (e) => {
  if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
  keys[e.key] = true;
  if (gameOver && (e.key === 'Enter' || e.key === ' ')) resetGame();
});

document.addEventListener('keyup', (e) => {
  keys[e.key] = false;
});

// ===== SALDIRI SİSTEMİ (yönlendirmeli) =====
const DEBUG = true; // true: yeşil güvenli bölge ve hitbox görünür. Yayında false yap

const ATTACK = {
  startRate: 1.5,
  maxRate: 8,
  rateGrowth: 0.15,
  startSpeed: 80,
  maxSpeed: 155,
  speedGrowth: 1.5,
  minOffset: 10,
  maxOffset: 20,
  lineChance: 0.6,
  lineLength: [20, 50],
  lineThickness: 3,
  dotSize: 3,
  rampSeconds: 180,
  roundStart: 8,
  roundEnd: 4.5,
  safeHalfStart: 45,
  safeHalfEnd: 22
};

const attacks = [];
let attackStartTime = performance.now();
let lastAttackTime = attackStartTime;
let spawnAccumulator = 0;

function rand(min, max) { return min + Math.random() * (max - min); }
function lerp(a, b, t) { return a + (b - a) * t; }
function safeHalf(d) { return lerp(ATTACK.safeHalfStart, ATTACK.safeHalfEnd, d); }

// [min, max] aralığında, uzunluğu len olan parçayı [ex1, ex2] bandının DIŞINDA seçer
function pickOutside(min, max, len, ex1, ex2) {
  const hiA = Math.min(max - len, ex1 - len);
  const loB = Math.max(min, ex2);
  const hiB = max - len;
  const lenA = Math.max(0, hiA - min);
  const lenB = Math.max(0, hiB - loB);
  const total = lenA + lenB;
  if (total <= 0) return null;
  const r = Math.random() * total;
  return r < lenA ? min + r : loB + (r - lenA);
}

// dir > 0: aralığın üst kısmı, dir < 0: alt kısmı, 0: her yer
function pickAxis(lo, hi, dir) {
  if (hi < lo) return (lo + hi) / 2;
  if (dir > 0) return rand(lo + (hi - lo) * 0.6, hi);
  if (dir < 0) return rand(lo, lo + (hi - lo) * 0.4);
  return rand(lo, hi);
}

let round = null; // makePlan'dan ÖNCE tanımlı olmalı

// Bir tur planı: hangi yönlerden saldırı gelecek + gizli güvenli nokta
function makePlan(d) {
  const all = [0, 1, 2, 3]; // 0 sol, 1 sağ, 2 üst, 3 alt
  for (let i = 3; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  let n = d < 0.15 ? 1 : d < 0.4 ? 2 : 3;
  if (d > 0.8 && Math.random() < 0.4) n = 4;
  const sides = all.slice(0, n);

  // Saldırıların iteceği yön
  let px = 0, py = 0;
  for (const s of sides) {
    if (s === 0) px++;
    if (s === 1) px--;
    if (s === 2) py++;
    if (s === 3) py--;
  }

  const b = battleBox, bw = b.borderWidth, h = safeHalf(d);
  let x = pickAxis(b.x + bw + h, b.x + b.width - bw - h, Math.sign(px));
  let y = pickAxis(b.y + bw + h, b.y + b.height - bw - h, Math.sign(py));

  // Yeni bölge eskisine en fazla 110px uzakta olsun
  if (round) {
    const maxJump = 110;
    x = Math.max(round.cur.x - maxJump, Math.min(round.cur.x + maxJump, x));
    y = Math.max(round.cur.y - maxJump, Math.min(round.cur.y + maxJump, y));
  }
  return { sides, x, y };
}

function initRound() {
  round = null;
  round = { cur: makePlan(0), next: null, end: 0 };
  round.next = makePlan(0);
  round.end = performance.now() / 1000 + ATTACK.roundStart;
}
initRound();

// Oyuncuyu güvenli bölgeye doğru iten yönü ağırlıklı seçer
function pickSide(d) {
  const px = player.x + player.size / 2;
  const py = player.y + player.size / 2;
  const dx = round.cur.x - px;
  const dy = round.cur.y - py;

  const strength = 1 + 3 * d;
  const w = [0.4, 0.4, 0.4, 0.4];
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const total = ax + ay + 1;

  if (dx < 0) w[1] += strength * (ax / total) * 2;
  if (dx > 0) w[0] += strength * (ax / total) * 2;
  if (dy < 0) w[3] += strength * (ay / total) * 2;
  if (dy > 0) w[2] += strength * (ay / total) * 2;

  let sum = 0;
  const ws = round.cur.sides.map(s => { sum += w[s]; return w[s]; });
  let r = Math.random() * sum;
  for (let i = 0; i < ws.length; i++) {
    r -= ws[i];
    if (r <= 0) return round.cur.sides[i];
  }
  return round.cur.sides[0];
}

function spawnAttack(speed, d, t) {
  const b = battleBox;
  const side = pickSide(d);
  const offset = rand(ATTACK.minOffset, ATTACK.maxOffset);
  const isLine = Math.random() < ATTACK.lineChance;
  const length = isLine ? rand(ATTACK.lineLength[0], ATTACK.lineLength[1]) : ATTACK.dotSize;
  const thick = isLine ? ATTACK.lineThickness : ATTACK.dotSize;
  const horizontalMove = side < 2;

  const w = horizontalMove ? thick : length;
  const h = horizontalMove ? length : thick;
  const half = safeHalf(d);

  let x, y, vx = 0, vy = 0, dist;
  if (horizontalMove) {
    x = side === 0 ? b.x - offset - w : b.x + b.width + offset;
    vx = side === 0 ? speed : -speed;
    dist = Math.abs(round.cur.x - x);
  } else {
    y = side === 2 ? b.y - offset - h : b.y + b.height + offset;
    vy = side === 2 ? speed : -speed;
    dist = Math.abs(round.cur.y - y);
  }

  const ta = t + dist / speed;
  const pad = 0.6 + 140 / speed;
  const A = round.cur, B = round.next;
  let R;
  if (ta < round.end - pad) {
    R = { x1: A.x - half, x2: A.x + half, y1: A.y - half, y2: A.y + half };
  } else if (ta > round.end + pad) {
    R = { x1: B.x - half, x2: B.x + half, y1: B.y - half, y2: B.y + half };
  } else {
    R = {
      x1: Math.min(A.x, B.x) - half, x2: Math.max(A.x, B.x) + half,
      y1: Math.min(A.y, B.y) - half, y2: Math.max(A.y, B.y) + half
    };
  }

  if (horizontalMove) {
    y = pickOutside(b.y, b.y + b.height, h, R.y1, R.y2);
    if (y === null) return;
  } else {
    x = pickOutside(b.x, b.x + b.width, w, R.x1, R.x2);
    if (x === null) return;
  }

  const span = offset + (horizontalMove ? b.width + w : b.height + h) + 30;
  const frac = Math.min(1, rand(lerp(0.35, 1, d), lerp(0.6, 1.25, d)));

  attacks.push({ x, y, w, h, vx, vy, travel: frac * span, fade: frac < 1 });
}

function updateAttacks() {
  const now = performance.now();
  const t = now / 1000;
  const dt = Math.min((now - lastAttackTime) / 1000, 0.05);
  lastAttackTime = now;

  const elapsed = (now - attackStartTime) / 1000;
  const d = Math.min(1, elapsed / ATTACK.rampSeconds);
  const rate = Math.min(ATTACK.maxRate, ATTACK.startRate + elapsed * ATTACK.rateGrowth);
  const speed = Math.min(ATTACK.maxSpeed, ATTACK.startSpeed + elapsed * ATTACK.speedGrowth);

  if (t >= round.end) {
    round.cur = round.next;
    round.next = makePlan(d);
    round.end = t + lerp(ATTACK.roundStart, ATTACK.roundEnd, d);
  }

  spawnAccumulator += rate * dt;
  while (spawnAccumulator >= 1) {
    spawnAttack(speed, d, t);
    spawnAccumulator -= 1;
  }

  const b = battleBox;
  const margin = 30;
  for (let i = attacks.length - 1; i >= 0; i--) {
    const a = attacks[i];
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.travel -= Math.hypot(a.vx, a.vy) * dt;

    if (
      a.travel <= 0 ||
      a.x > b.x + b.width + margin || a.x + a.w < b.x - margin ||
      a.y > b.y + b.height + margin || a.y + a.h < b.y - margin
    ) {
      attacks.splice(i, 1);
    }
  }
}

function drawAttacks() {
  ctx.fillStyle = 'white';
  for (const a of attacks) {
    ctx.globalAlpha = a.fade ? Math.max(0, Math.min(1, a.travel / 25)) : 1;
    ctx.fillRect(a.x, a.y, a.w, a.h);
  }
  ctx.globalAlpha = 1;

  if (DEBUG) {
    const hh = safeHalf(Math.min(1, (performance.now() - attackStartTime) / 1000 / ATTACK.rampSeconds));
    ctx.strokeStyle = 'rgba(0,255,0,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(round.cur.x - hh, round.cur.y - hh, hh * 2, hh * 2);
  }
}
// ===== SALDIRI SİSTEMİ SONU =====

// ===== CAN VE ÇARPIŞMA =====
const HP = {
  max: 3,
  hitbox: 6,            // oyuncu karesi 9px, gerçek hitbox 6px
  invincibleMs: 1000
};

let lives = HP.max;
let invincibleUntil = 0;
let gameOver = false;
let gameStartTime = performance.now();
let survivedSeconds = 0;

function getHitbox() {
  const off = (player.size - HP.hitbox) / 2;
  return { x: player.x + off, y: player.y + off, w: HP.hitbox, h: HP.hitbox };
}

function checkCollisions() {
  const now = performance.now();
  if (now < invincibleUntil) return;

  const p = getHitbox();
  for (let i = attacks.length - 1; i >= 0; i--) {
    const a = attacks[i];
    if (p.x < a.x + a.w && p.x + p.w > a.x &&
        p.y < a.y + a.h && p.y + p.h > a.y) {
      attacks.splice(i, 1);
      lives--;
      invincibleUntil = now + HP.invincibleMs;
      if (lives <= 0) {
        gameOver = true;
        survivedSeconds = (now - gameStartTime) / 1000;
      }
      break;
    }
  }
}

function resetGame() {
  const now = performance.now();
  lives = HP.max;
  invincibleUntil = 0;
  gameOver = false;
  attacks.length = 0;
  attackStartTime = now;
  lastAttackTime = now;
  spawnAccumulator = 0;
  gameStartTime = now;
  initRound();

  player.x = battleBox.x + battleBox.width / 2 - player.size / 2;
  player.y = battleBox.y + battleBox.height / 2 - player.size / 2;
}

function drawPlayer() {
  const now = performance.now();
  const blinking = now < invincibleUntil && Math.floor(now / 100) % 2 === 0;
  if (!blinking) {
    ctx.fillStyle = 'red';
    ctx.fillRect(player.x, player.y, player.size, player.size);
  }
  if (DEBUG) {
    const p = getHitbox();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x, p.y, p.w, p.h);
  }
}

function drawUI() {
  ctx.textAlign = 'center';

  ctx.font = '18px monospace';
  ctx.fillStyle = 'red';
  ctx.fillText('♥'.repeat(Math.max(0, lives)) + '♡'.repeat(HP.max - Math.max(0, lives)),
               canvas.width / 2, battleBox.y + battleBox.height + 35);

  const secs = gameOver ? survivedSeconds : (performance.now() - gameStartTime) / 1000;
  ctx.textAlign = 'left';
  ctx.font = '14px monospace';
  ctx.fillStyle = 'white';
  ctx.fillText(`Zeit: ${secs.toFixed(1)}s`, 12, 24);
  ctx.textAlign = 'center';

  if (gameOver) {
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'red';
    ctx.font = '36px monospace';
    ctx.fillText('GAME OVER', canvas.width / 2, canvas.height / 2 - 20);
    ctx.fillStyle = 'white';
    ctx.font = '16px monospace';
    ctx.fillText(`Du hast ${survivedSeconds.toFixed(1)} Sekunden überlebt`, canvas.width / 2, canvas.height / 2 + 15);
    ctx.fillText('Enter oder Leertaste: Neustart', canvas.width / 2, canvas.height / 2 + 45);
  }
  ctx.font = '20px monospace';
}
// ===== CAN VE ÇARPIŞMA SONU =====

function update() {
  if (gameOver) return;

  if (keys['ArrowLeft']) player.x -= player.speed;
  if (keys['ArrowRight']) player.x += player.speed;
  if (keys['ArrowUp']) player.y -= player.speed;
  if (keys['ArrowDown']) player.y += player.speed;

  const minX = battleBox.x + battleBox.borderWidth;
  const maxX = battleBox.x + battleBox.width - battleBox.borderWidth - player.size;
  const minY = battleBox.y + battleBox.borderWidth;
  const maxY = battleBox.y + battleBox.height - battleBox.borderWidth - player.size;

  if (player.x < minX) player.x = minX;
  if (player.x > maxX) player.x = maxX;
  if (player.y < minY) player.y = minY;
  if (player.y > maxY) player.y = maxY;

  updateAttacks();
  checkCollisions();
}

function draw() {
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'white';
  ctx.font = '20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(bossName, canvas.width / 2, 100);

  const remaining = Math.max(0, Math.ceil((changeAt - Date.now()) / 1000));
  const min = Math.floor(remaining / 60);
  const sec = String(remaining % 60).padStart(2, '0');
  ctx.font = '14px monospace';
  ctx.fillText(`Nächster Boss in ${min}:${sec}`, canvas.width / 2, 40);
  ctx.font = '20px monospace';

  if (bossImageLoaded) {
    const imgWidth = 64;
    const imgHeight = 64;
    const imgX = (canvas.width - imgWidth) / 2;
    const imgY = 90;
    ctx.drawImage(bossImage, imgX, imgY, imgWidth, imgHeight);
  }

  ctx.strokeStyle = 'white';
  ctx.lineWidth = battleBox.borderWidth;
  ctx.strokeRect(battleBox.x, battleBox.y, battleBox.width, battleBox.height);

  drawAttacks();
  drawPlayer();
  drawUI();
}

function gameLoop() {
  update();
  draw();
  requestAnimationFrame(gameLoop);
}

gameLoop();