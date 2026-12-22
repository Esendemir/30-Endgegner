const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
 
// ===== BOSS VERİSİ =====
let bossName = 'BOSS';
 
// Boss portreleri: normal (sakin), angry (saldırırken), tired (saldırıdan sonra)
const bossImages = {
  normal: { img: new Image(), ok: false },
  angry:  { img: new Image(), ok: false },
  tired:  { img: new Image(), ok: false }
};
 
function setBossImages(srcs) {
  for (const key of Object.keys(bossImages)) {
    const o = bossImages[key];
    o.ok = false;
    o.failed = false;
    const src = srcs[key] || srcs.normal;
    o.src = src || '';
    if (!src) continue;
    o.img = new Image();
    o.img.onload = () => { o.ok = true; };
    o.img.onerror = () => {
      o.failed = true;
      console.warn('Bild konnte nicht geladen werden:', src);
    };
    o.img.src = src;
  }
}
 
function currentPortrait() {
  const resting = bossPhase === 'fight' && stageIdx >= 0 && stageKind(stageIdx) === 'rest';
  const key = resting ? 'tired' : bossPhase === 'fight' ? 'angry' : bossPhase === 'tired' ? 'tired' : 'normal';
  const o = bossImages[key];
  if (o.ok) return o.img;
  return bossImages.normal.ok ? bossImages.normal.img : null;
}
 
let changeAt = 0;
let bossTimer;
let bossType = 'normal';
let bossStartAt = Date.now();   // dövüşün (sekansın) gerçek başlangıcı
 
// Boss evresi: none (normal boss) | intro (sakin, hazır bekleniyor) | fight (sinirli) | tired (yorgun) | done
let bossPhase = 'none';
let phaseStart = 0;
let introReady = false;
const INTRO = { max: 4.5 };   // sn. Space/Enter ile erken başlatılır
const TIRED_SECONDS = 2;      // saldırıdan sonra yorgun bekleme
const WARMUP_SECONDS = 60;    // oyun başında ilk 1 dk sadece normal saldırılar (boss sekansı yok)
let runStartMs = Date.now();  // mevcut denemenin başlangıcı
const FIGHT_GAP_SECONDS = 180;  // iki boss savaşı arasındaki en az sakin süre (server.js'teki GAP_MS ile aynı: 3 dk)
let fightAllowedAt = Date.now() + WARMUP_SECONDS * 1000;  // bu andan önce boss savaşı başlamaz
let fightedSlot = null;         // savaşın başladığı slot (changeAt). Aynı slotta tekrar başlamaz
let fightOffset = 0;            // test aracı: savaşı bu kadar saniye ilerlemiş başlatır (belirli aşamayı denemek için)
 
// Steuerung-Kasten: nur während des Aufwärmens sichtbar (oder wenn im Menü angeklickt)
const infoEl = document.getElementById('steuerung');
const infoLink = document.getElementById('nav-steuerung');
let infoPinned = location.hash === '#steuerung';
if (infoPinned) history.replaceState(null, '', location.pathname);  // sayfa yenilenince tekrar sabitlenmesin
if (infoLink) {
  infoLink.addEventListener('click', (e) => {
    e.preventDefault();
    infoPinned = !infoPinned;
    infoLink.blur();   // Leertaste/Enter soll das Spiel steuern, nicht den Link
  });
}
function updateInfoPanel() {
  if (!infoEl) return;
  const warm = Date.now() - runStartMs < WARMUP_SECONDS * 1000;
  infoEl.classList.toggle('hidden', !(warm || infoPinned));
}
 
async function loadBossData() {
  try {
    const forced = new URLSearchParams(location.search).get('boss');
    const response = await fetch('/api/v1/bosses/random' + (forced ? `?boss=${encodeURIComponent(forced)}` : ''));
    const data = await response.json();
 
    if (data && data.name) bossName = data.name;
    setBossImages(data.images || { normal: data.image });
 
    bossType = data.type || 'normal';
 
    const waitMs = (Number(data.next_change_seconds) || 300) * 1000;
    changeAt = Date.now() + waitMs;
    startBossIntro();
    clearTimeout(bossTimer);
    bossTimer = setTimeout(loadBossData, waitMs + 500);
  } catch (err) {
    console.error('Boss verisi alınamadı:', err);
    clearTimeout(bossTimer);
    bossTimer = setTimeout(loadBossData, 5000);
  }
}
 
// ===== TEST ARACI: istediğin boss'u hemen çağır =====
// Kullanım (tarayıcıda F12 > Konsole):
//   testBoss('samurai')            -> samuray savaşı hemen başlar
//   testBoss('cloud', 'tornado')   -> bulutun hortum aşamasından başlar
//   testBoss('samurai', 'cuts')    -> samurayın kaçınılmaz kesik aşamasından başlar
//   testBoss('robot', 5)           -> robotun 5. aşamasından başlar (0'dan sayılır)
//   testBoss()                     -> kullanım bilgisini yazar
// Normal akışa dönmek için sayfayı yenile.
const TEST_TOOLS = true;   // yayında istersen false yap
const BOSS_ALIASES = {
  robot: 'robot', roboter: 'robot', 'magnetischer roboter': 'robot',
  cloud: 'cloud', bulut: 'cloud', wolke: 'cloud', wolkenmann: 'cloud',
  samurai: 'samurai', samuray: 'samurai'
};
 
async function testBoss(name, stage) {
  if (!TEST_TOOLS) return;
  if (!name) {
    console.log("Kullanım: testBoss('samurai')  |  testBoss('cloud', 'tornado')  |  testBoss('robot', 5)\nBoss'lar: robot, cloud (bulut), samurai");
    return;
  }
  const typed = String(name).trim().toLowerCase();
  const key = BOSS_ALIASES[typed] || typed;
 
  let data;
  try {
    const res = await fetch('/api/v1/bosses/random?boss=' + encodeURIComponent(key));
    data = await res.json();
  } catch (err) {
    console.error('testBoss: sunucuya ulaşılamadı', err);
    return;
  }
  if (!data || data.type !== key) {
    console.warn(`testBoss: "${name}" adında boss bulunamadı. Geçerli adlar: robot, cloud (bulut), samurai`);
    return;
  }
 
  clearTimeout(bossTimer);                          // otomatik boss değişimini durdur
  bossName = data.name;
  setBossImages(data.images || { normal: data.image });
  bossType = data.type;
  changeAt = Date.now() + 10 * 60 * 1000;           // test sırasında slot bitmesin
 
  resetGame();                                      // can, saldırılar, kalp: sıfırdan
  runStartMs = Date.now() - WARMUP_SECONDS * 1000;  // ısınma yok
  fightAllowedAt = Date.now();
  fightedSlot = null;
  startBossIntro();
  introReady = true;                                // giriş ekranını atla, hemen başla
 
  // İstenen aşamadan başla
  fightOffset = 0;
  const stages = BOSSFIGHT[bossType];
  let stageText = '';
  if (stage !== undefined && stages) {
    let idx = typeof stage === 'number' ? stage : -1;
    if (typeof stage === 'string') {
      for (let i = 0; i < stages.length; i++) {
        if (stageKind(i) === stage) { idx = i; break; }
      }
    }
    if (idx >= 0 && idx < stages.length) {
      fightOffset = stages.slice(0, idx).reduce((a, b) => a + b, 0);
      stageText = ` (aşama ${idx}: ${stageKind(idx)})`;
    } else {
      const kinds = stages.map((_, i) => `${i}=${stageKind(i)}`).join(', ');
      console.warn(`testBoss: "${stage}" aşaması bulunamadı, baştan başlıyor. Aşamalar: ${kinds}`);
    }
  }
  console.log(`testBoss: ${data.name} başlıyor${stageText}`);
}
window.testBoss = testBoss;
 
// ===== KUTU VE OYUNCU =====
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
  if (e.key === 'Enter' || e.key === ' ') {
    if (gameOver) resetGame();
    else if (bossPhase === 'intro') introReady = true;
  }
});
 
document.addEventListener('keyup', (e) => {
  keys[e.key] = false;
});
 
// ===== SALDIRI SİSTEMİ (yönlendirmeli) =====
const DEBUG = false; // true: yeşil güvenli bölge ve hitbox görünür. Yayında false yap
 
const ATTACK = {
  startRate: 1.5,
  maxRate: 6,
  rateGrowth: 0.1,
  startSpeed: 80,
  maxSpeed: 145,
  speedGrowth: 1,
  minOffset: 10,
  maxOffset: 20,
  lineChance: 0.6,
  lineLength: [20, 50],
  lineThickness: 3,
  dotSize: 3,
  rampSeconds: 240,
  roundStart: 8,
  roundEnd: 5.5,
  safeHalfStart: 45,
  safeHalfEnd: 28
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
 
  // Özel boss sekansı sürerken normal saldırılar azalır / kapanır
  const resting = bossPhase === 'fight' && stageIdx >= 0 && stageKind(stageIdx) === 'rest';
  const atkMul = resting ? 0
               : bossPhase === 'fight' ? BOSSFIGHT.normalAttackMultiplier
               : (bossPhase === 'intro' || bossPhase === 'tired') ? 0 : 1;
  spawnAccumulator += rate * dt * atkMul;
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
  for (const a of attacks) {
    ctx.globalAlpha = a.fade ? Math.max(0, Math.min(1, a.travel / 25)) : 1;
    ctx.fillStyle = a.c || 'white';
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
 
function hurtPlayer(now) {
  lives--;
  healSince = now;
  invincibleUntil = now + HP.invincibleMs;
  if (lives <= 0) {
    gameOver = true;
    survivedSeconds = (now - gameStartTime) / 1000;
  }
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
      hurtPlayer(now);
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
  runStartMs = Date.now();
  fightAllowedAt = Date.now() + WARMUP_SECONDS * 1000;
  fightedSlot = null;   // yeni denemede boss savaşı ısınmadan sonra yeniden başlayabilir
  resetHeal();
  initRound();
  startBossIntro();
  lastBossT = now;
 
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
 
// ===== SAĞLIK (KALP) =====
const HEAL = {
  afterSeconds: 70,    // son hasardan (veya son kalptan) bu kadar sn sonra kalp çıkar
  lifetime: 20,         // kalp kaç sn ekranda kalır
  blinkLast: 5,         // son kaç sn yanıp söner
  size: 14,             // kalbin boyutu
  minDistFromPlayer: 70 // oyuncuya en az bu kadar uzakta çıkar (biraz hareket gerekir)
};
const heal = { active: false, x: 0, y: 0, spawnedAt: 0 };
const healPops = [];                    // "+1" efektleri
let healSince = performance.now();      // 2 dk sayacının başlangıcı
 
function resetHeal() {
  heal.active = false;
  healPops.length = 0;
  healSince = performance.now();
}
 
function spawnHeal(now) {
  const b = battleBox, bw = b.borderWidth, m = HEAL.size;
  const pcx = player.x + player.size / 2, pcy = player.y + player.size / 2;
  const nowMs = Date.now();
 
  for (let tries = 0; tries < 40; tries++) {
    const x = rand(b.x + bw + m, b.x + b.width - bw - m);
    const y = rand(b.y + bw + m, b.y + b.height - bw - m);
    if (Math.hypot(x - pcx, y - pcy) < HEAL.minDistFromPlayer) continue;
    // hortumun ve aktif lazer/yıldırımların içinde çıkmasın
    if (tornado.active && Math.hypot(x - tornado.x, y - tornado.y) < tornado.r + 40) continue;
    let blocked = false;
    for (const bm of beams) {
      if ((nowMs - bm.start) / 1000 > BEAM.warn + BEAM.fire) continue;
      const r = beamRect(bm);
      if (x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m) { blocked = true; break; }
    }
    for (const s of slashes) { if (distToSeg(x, y, s) < 26) { blocked = true; break; } }
    if (blocked) continue;
    heal.active = true;
    heal.x = x;
    heal.y = y;
    heal.spawnedAt = now;
    return;
  }
  // uygun yer bulunamadıysa bir sonraki karede tekrar dener
}
 
function updateHeal() {
  const now = performance.now();
 
  if (!heal.active) {
    if (lives < HP.max && now - healSince >= HEAL.afterSeconds * 1000) spawnHeal(now);
    return;
  }
 
  // Süresi doldu: kalp kaybolur, 2 dk sayacı yeniden başlar
  if ((now - heal.spawnedAt) / 1000 > HEAL.lifetime) {
    heal.active = false;
    healSince = now;
    return;
  }
 
  // Oyuncu aldı
  const pcx = player.x + player.size / 2, pcy = player.y + player.size / 2;
  if (Math.hypot(heal.x - pcx, heal.y - pcy) < HEAL.size / 2 + player.size / 2) {
    lives = Math.min(HP.max, lives + 1);
    healPops.push({ x: heal.x, y: heal.y, t: now });
    heal.active = false;
    healSince = now;   // hâlâ eksik can varsa 2 dk sonra yenisi çıkar
  }
}
 
function drawHeal() {
  const now = performance.now();
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
 
  if (heal.active) {
    const left = HEAL.lifetime - (now - heal.spawnedAt) / 1000;
    const hidden = left < HEAL.blinkLast && Math.floor(now / 150) % 2 === 0;
    if (!hidden) {
      const pulse = 1 + 0.12 * Math.sin(now / 180);
      ctx.translate(heal.x, heal.y);
      ctx.scale(pulse, pulse);
      ctx.font = '18px monospace';
      ctx.shadowColor = '#00ff6a';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#2bff7a';
      ctx.fillText('\u2665', 0, 1);
    }
  }
  ctx.restore();
 
  // "+1" yazısı yukarı süzülür
  for (let i = healPops.length - 1; i >= 0; i--) {
    const p = healPops[i];
    const k = (now - p.t) / 1000;
    if (k > 1) { healPops.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = '#2bff7a';
    ctx.font = '16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('+1', p.x, p.y - 12 - k * 22);
    ctx.restore();
  }
}
// ===== SAĞLIK SONU =====
 
// ===== BOSS SEKANSLARI =====
const BOSSFIGHT = {
  normalAttackMultiplier: 0,            // 0 = normal saldırılar kapalı, 0.2 = %20
  robot: [15, 5, 5, 5, 2, 15, 5, 5, 5], // füze 15 + 3 lazer x5, 2 sn YORGUN MOLA, tekrar = 62 sn
  cloud: [20, 20, 20],                  // yağmur+rüzgar, şimşek, hortum = 60 sn
  samurai: [18, 18, 2, 22]              // kılıç yağmuru, kaçınılmaz kesikler, yorgun mola, ikisi birlikte = 60 sn
};
const BOLT_PERIOD = 4.5;  // şimşek turları arası (uyarı 3 + çakma 1 + boşluk 0.5)
const TORNADO = {
  radius: 24, grow: 2, pullStart: 0.8, pullEnd: 2.4,
  wanderX: 55, wanderY: 40,                 // hortum merkezden bu kadar piksel salınır (0 = sabit)
  shotWarn: 0.5, shotSpeed: 170, shotSize: 6,
  shotEveryStart: 1.8, shotEveryEnd: 0.8,   // nişanlı atış sıklığı (sn), sona doğru sıklaşır
  fanSpread: 0.3,                           // yarı sonrası 3'lü atış yelpazesi (radyan)
  ringEvery: 6, ringCount: 10, ringSpeed: 120, ringWarn: 0.7
};
const BEAM_PERIOD = { robot: 2.6, cloud: 3 };   // lazer/yıldırım dalgaları arası süre (sn)
// Hortum aşamasında bir yerde sabit duran oyuncuya uyarılı yıldırım yağar
const CAMP = { radius: 30, t1: 3, t2: 5, interval1: 1.8, interval2: 1.1, count2: 3, spread: 50 };
const STRIKE = { warn: 1.2, fire: 0.35, radius: 20 };
const strikes = [];
const camp = { has: false, ax: 0, ay: 0, t: 0, timer: 0 };
const MISSILE = { speed: 150, turn: 2, interval: 2.5, max: 8, hitRadius: 7, blastRadius: 40, blastTime: 0.4 };
const BEAM = {
  warn: 2, fire: 0.8,   // eskisi 3 / 1. Uyarı kısaldı, saldırı daha sık
  robot: { count: 6, thick: 30, color: '#ff3b3b' },
  cloud: { count: 7, thick: 26, color: '#ffe94d', bolt: true }
};
const RAIN = { rateStart: 3, rateEnd: 10, speed: 160, slant: 45, color: '#6ab7ff' }; // yağmur sn'de 3'ten 10'a artar, rüzgar yönüne eğilir
const windParts = [];   // rüzgar çizgileri (animasyon)
let windAcc = 0;
const WIND = 1.1; // piksel/kare
 
const missiles = [];
const explosions = [];
const beams = [];
const bossFx = { wind: 0, pullX: 0, pullY: 0, stageLeft: 99, fightLeft: 0 };
const tornado = { active: false, x: 0, y: 0, r: 0, spin: 0 };
let stageIdx = -2;      // -2: başlamadı, -1: sekans aktif değil, 0+: aşama
let beamRound = -1;
let missileTimer = 0;
let rainAcc = 0;
let lastBossT = performance.now();
 
// ===== SAMURAI: KILIÇ YAĞMURU ve KAÇINILMAZ KESİKLER =====
const SLASH = {
  warn: 0.5, fire: 0.14, fade: 0.25,         // yarım saniye uyarı, çizik bir anda belirir
  rainHalfWidth: 3,                          // kılıç yağmuru çiziklerinin hasar yarı kalınlığı
  rainEveryStart: 1.3, rainEveryEnd: 0.8,    // yağmur dalgaları arası (sn), sona doğru sıklaşır
  rainCountStart: 3, rainCountEnd: 6,        // dalga başına çizik sayısı
  aimedOffset: 30,                           // her dalganın ilk çiziği oyuncunun bu kadar yakınına düşer
  cutHalfWidth: 4,                           // kaçınılmaz kesiklerin hasar yarı kalınlığı
  cutEveryStart: 1.0, cutEveryEnd: 0.65,     // kaçınılmaz kesikler arası (sn)
  comboRainSlow: 1.3, comboCutSlow: 1.3      // son aşamada ikisi birlikte: biraz seyrek
};
const slashes = [];
const samurai = { rainTimer: 0, cutTimer: 0 };
 
// Bir noktadan geçen doğruyu kutunun iç kenarlarına kadar uzatır
function clipSlash(px, py, ang) {
  const b = battleBox, bw = b.borderWidth;
  const xmin = b.x + bw, xmax = b.x + b.width - bw, ymin = b.y + bw, ymax = b.y + b.height - bw;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  let t0 = -1e9, t1 = 1e9;
  if (Math.abs(dx) > 1e-6) {
    const a = (xmin - px) / dx, c = (xmax - px) / dx;
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
  } else if (px < xmin || px > xmax) return null;
  if (Math.abs(dy) > 1e-6) {
    const a = (ymin - py) / dy, c = (ymax - py) / dy;
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
  } else if (py < ymin || py > ymax) return null;
  if (t1 <= t0) return null;
  return { x1: px + dx * t0, y1: py + dy * t0, x2: px + dx * t1, y2: py + dy * t1 };
}
 
function addSlash(px, py, ang, startMs, hw, kind) {
  const b = battleBox, bw = b.borderWidth;
  px = Math.max(b.x + bw, Math.min(b.x + b.width - bw, px));
  py = Math.max(b.y + bw, Math.min(b.y + b.height - bw, py));
  const seg = clipSlash(px, py, ang);
  if (!seg) return;
  slashes.push({ ...seg, start: startMs, hw, kind, ang, cx: px, cy: py });
}
 
function distToSeg(px, py, s) {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / len2));
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
}
 
function updateSamurai(kind, st, nowMs, dt) {
  const k = st.t / st.dur;                                     // aşama içi ilerleme
  const canSpawn = st.t < st.dur - (SLASH.warn + SLASH.fire + 0.6);
  const doRain = kind === 'sword' || kind === 'combo';
  const doCuts = kind === 'cuts' || kind === 'combo';
  const combo = kind === 'combo';
  const b = battleBox, bw = b.borderWidth;
  const pcx = player.x + player.size / 2, pcy = player.y + player.size / 2;
 
  // KILIÇ YAĞMURU: bir anda beliren uzun çizikler, art arda dalgalar
  if (doRain && canSpawn) {
    samurai.rainTimer -= dt;
    if (samurai.rainTimer <= 0) {
      samurai.rainTimer = lerp(SLASH.rainEveryStart, SLASH.rainEveryEnd, k) * (combo ? SLASH.comboRainSlow : 1);
      const n = Math.round(lerp(SLASH.rainCountStart, SLASH.rainCountEnd, k));
      for (let i = 0; i < n; i++) {
        const vertical = Math.random() < 0.8;                  // çoğu yağmur gibi dikey/eğik
        const ang = vertical ? Math.PI / 2 + rand(-0.6, 0.6) : rand(-0.45, 0.45);
        let px, py;
        if (i === 0) {                                          // ilki oyuncunun yakınına düşer
          px = pcx + rand(-SLASH.aimedOffset, SLASH.aimedOffset);
          py = pcy + rand(-SLASH.aimedOffset, SLASH.aimedOffset);
        } else {
          px = rand(b.x + bw, b.x + b.width - bw);
          py = rand(b.y + bw, b.y + b.height - bw);
        }
        addSlash(px, py, ang, nowMs + i * 70 + rand(0, 90), SLASH.rainHalfWidth, 'rain');
      }
    }
  }
 
  // KAÇINILMAZ KESİKLER: oyuncunun bulunduğu noktada kesişen 4 kesik (8 yönden)
  if (doCuts && canSpawn) {
    samurai.cutTimer -= dt;
    if (samurai.cutTimer <= 0) {
      samurai.cutTimer = lerp(SLASH.cutEveryStart, SLASH.cutEveryEnd, k) * (combo ? SLASH.comboCutSlow : 1);
      const base = Math.random() < 0.5 ? 0 : Math.PI / 8;
      for (let i = 0; i < 4; i++) addSlash(pcx, pcy, base + i * Math.PI / 4, nowMs, SLASH.cutHalfWidth, 'cut');
    }
  }
}
 
function drawSlashes() {
  const nowMs = Date.now();
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of slashes) {
    const t = (nowMs - s.start) / 1000;
    if (t < 0) continue;
    const cut = s.kind === 'cut';
    const col = cut ? '#ff4d6d' : '#b9c4ff';
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, ext = 12;                // çizgi kenarlardan biraz taşar
    const ax = s.x1 - ux * ext, ay = s.y1 - uy * ext, bx = s.x2 + ux * ext, by = s.y2 + uy * ext;
 
    if (t < SLASH.warn) {
      // UYARI: ince çizgi (kesikler için ayrıca hedef halkası)
      const k = t / SLASH.warn;
      ctx.globalAlpha = 0.3 + 0.6 * k;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      if (cut) {
        ctx.beginPath(); ctx.arc(s.cx, s.cy, 6 + 12 * (1 - k), 0, Math.PI * 2); ctx.stroke();
      }
    } else if (t < SLASH.warn + SLASH.fire + SLASH.fade) {
      // ÇİZİK: bir anda belirir, hızla söner
      const f = t - SLASH.warn;
      ctx.globalAlpha = f < SLASH.fire ? 1 : Math.max(0, 1 - (f - SLASH.fire) / SLASH.fade);
      ctx.strokeStyle = col;
      ctx.lineWidth = s.hw * 2 + 4;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = 'white';
      ctx.lineWidth = Math.max(2, s.hw);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  }
  ctx.restore();
}
 
// Hortumdan fırlayan parçalar
const tShot = { next: 0, ringNext: 0, pending: [], ring: null };
 
function fireDebris(ang, speed) {
  const s = TORNADO.shotSize;
  const r = tornado.r + 4;
  attacks.push({
    x: tornado.x + Math.cos(ang) * r - s / 2,
    y: tornado.y + Math.sin(ang) * r - s / 2,
    w: s, h: s,
    vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
    travel: 700, fade: false, c: '#cfd8e3'
  });
}
 
function resetBossState() {
  missiles.length = 0;
  explosions.length = 0;
  beams.length = 0;
  stageIdx = -2;
  beamRound = -1;
  bossFx.wind = 0;
  bossFx.pullX = 0;
  bossFx.pullY = 0;
  tornado.active = false;
  windParts.length = 0;
  strikes.length = 0;
  camp.has = false;
  camp.t = 0;
  camp.timer = 0;
  tShot.pending.length = 0;
  tShot.ring = null;
  slashes.length = 0;
}
 
function startBossIntro() {
  resetBossState();
  introReady = false;
  const stages = BOSSFIGHT[bossType];
  if (!stages) { bossPhase = 'none'; return; }
  // Bu slotta savaş zaten yaşandıysa (ör. Game Over sonrası) tekrar başlatma
  if (fightedSlot === changeAt) { bossPhase = 'none'; return; }
  // Isınma ve iki savaş arası sakin süre dolmadan savaş başlamaz
  if (Date.now() < fightAllowedAt) { bossPhase = 'warmup'; return; }
  const total = stages.reduce((a, b) => a + b, 0);
  const timeLeft = (changeAt - Date.now()) / 1000;
  // Slot bitmeye yakınsa sekansa başlama (boss değişmeden bitmez)
  if (changeAt && timeLeft < INTRO.max + total + TIRED_SECONDS) { bossPhase = 'none'; return; }
  bossPhase = 'intro';
  phaseStart = Date.now();
  attacks.length = 0;   // sakin giriş evresinde eski saldırılar vurmasın
}
 
function getStage(t, stages) {
  let acc = 0;
  for (let i = 0; i < stages.length; i++) {
    if (t < acc + stages[i]) return { i, t: t - acc, dur: stages[i] };
    acc += stages[i];
  }
  return null;
}
 
function stageKind(i) {
  if (bossType === 'cloud') return ['rain', 'bolt', 'tornado'][i];
  if (bossType === 'samurai') return ['sword', 'cuts', 'rest', 'combo'][i];
  return ['missile', 'beam', 'beam', 'beam', 'rest', 'missile', 'beam', 'beam', 'beam'][i];
}
 
function beamRect(bm) {
  const b = battleBox, bw = b.borderWidth;
  if (bm.orient === 'row') return { x: b.x + bw, y: bm.pos - bm.thick / 2, w: b.width - 2 * bw, h: bm.thick };
  return { x: bm.pos - bm.thick / 2, y: b.y + bw, w: bm.thick, h: b.height - 2 * bw };
}
 
function spawnBeams(startAbs) {
  const cfg = bossType === 'cloud' ? BEAM.cloud : BEAM.robot;
  const b = battleBox, bw = b.borderWidth;
  const pcx = player.x + player.size / 2, pcy = player.y + player.size / 2;
  const placed = [];
  for (let n = 0; n < cfg.count; n++) {
    for (let tries = 0; tries < 30; tries++) {
      const orient = cfg.orient || (Math.random() < 0.5 ? 'row' : 'col');
      const lo = (orient === 'row' ? b.y : b.x) + bw + cfg.thick / 2;
      const hi = (orient === 'row' ? b.y + b.height : b.x + b.width) - bw - cfg.thick / 2;
      // ilk çizgi oyuncunun bulunduğu yere nişan alır
      let pos = (n === 0 && tries < 10) ? (orient === 'row' ? pcy : pcx) : rand(lo, hi);
      pos = Math.max(lo, Math.min(hi, pos));
      if (placed.some(p => p.orient === orient && Math.abs(p.pos - pos) < cfg.thick + 20)) continue;
      placed.push({ orient, pos, thick: cfg.thick, start: startAbs, color: cfg.color, bolt: !!cfg.bolt });
      break;
    }
  }
  beams.push(...placed);
}
 
function spawnStrike(x, y, startMs) {
  const b = battleBox, bw = b.borderWidth;
  strikes.push({
    x: Math.max(b.x + bw + 6, Math.min(b.x + b.width - bw - 6, x)),
    y: Math.max(b.y + bw + 6, Math.min(b.y + b.height - bw - 6, y)),
    start: startMs
  });
}
 
function spawnMissile() {
  const b = battleBox;
  const side = Math.floor(Math.random() * 4);
  let x, y;
  if (side === 0) { x = b.x - 15; y = rand(b.y, b.y + b.height); }
  else if (side === 1) { x = b.x + b.width + 15; y = rand(b.y, b.y + b.height); }
  else if (side === 2) { x = rand(b.x, b.x + b.width); y = b.y - 15; }
  else { x = rand(b.x, b.x + b.width); y = b.y + b.height + 15; }
  const ang = Math.atan2(player.y - y, player.x - x);
  missiles.push({ x, y, ang });
}
 
function explodeMissiles() {
  for (const m of missiles) explosions.push({ x: m.x, y: m.y, age: 0, harm: true });
  missiles.length = 0;
}
 
function updateBoss() {
  const nowP = performance.now();
  const dt = Math.min((nowP - lastBossT) / 1000, 0.05);
  lastBossT = nowP;
  bossFx.wind = 0;
  bossFx.pullX = 0;
  bossFx.pullY = 0;
 
  const nowMs = Date.now();
  const stages = BOSSFIGHT[bossType];
 
  // Evre geçişleri: warmup -> intro -> fight -> tired -> done
  if (bossPhase === 'warmup' && nowMs >= fightAllowedAt) {
    startBossIntro();
  }
  if (bossPhase === 'intro' && (introReady || (nowMs - phaseStart) / 1000 > INTRO.max)) {
    bossPhase = 'fight';
    bossStartAt = nowMs - fightOffset * 1000;
    fightOffset = 0;
    fightedSlot = changeAt;
  }
  if (bossPhase === 'tired' && (nowMs - phaseStart) / 1000 > TIRED_SECONDS) {
    bossPhase = 'done';
    fightAllowedAt = nowMs + FIGHT_GAP_SECONDS * 1000;   // sonraki savaş en erken 3 dk sonra
  }
  const ft = (nowMs - bossStartAt) / 1000;
  let st = null;
  if (bossPhase === 'fight' && stages) {
    st = getStage(ft, stages);
    if (!st) { bossPhase = 'tired'; phaseStart = nowMs; }
  }
  const idx = st ? st.i : -1;
  const kind = st ? stageKind(st.i) : null;
 
  // Aşama değişti
  if (idx !== stageIdx) {
    if (stageIdx >= 0 && bossType === 'robot' && stageKind(stageIdx) === 'missile') explodeMissiles();
    stageIdx = idx;
    tornado.active = false;
    strikes.length = 0;
    camp.has = false;
    camp.t = 0;
    camp.timer = 0;
    beamRound = -1;
    if (kind === 'missile') missileTimer = MISSILE.interval;
    if (kind === 'rain') rainAcc = 0;
    if (kind === 'tornado') {
      tShot.pending.length = 0;
      tShot.ring = null;
      tShot.next = TORNADO.grow + 0.8;   // ilk atış
      tShot.ringNext = 4;                // ilk halka patlaması (aşamanın 4. saniyesi)
    }
    if (kind === 'sword' || kind === 'cuts' || kind === 'combo') {
      samurai.rainTimer = 0.4;
      samurai.cutTimer = 0.6;
    }
  }
 
  if (st) {
    bossFx.stageLeft = st.dur - st.t;
    bossFx.fightLeft = stages.reduce((a, b) => a + b, 0) - ft;
    const b = battleBox, bw = b.borderWidth;
 
    // ROBOT: güdümlü füzeler
    if (kind === 'missile') {
      missileTimer += dt;
      if (missileTimer >= MISSILE.interval && missiles.length < MISSILE.max && st.t < st.dur - 1) {
        spawnMissile();
        missileTimer = 0;
      }
    }
 
    // BULUT: yağmur + rüzgar
    if (kind === 'rain') {
      const dir = [1, -1, 1, -1][Math.floor(st.t / 5) % 4];
      bossFx.wind = dir * WIND;
 
      // Yağmur sona doğru artar ve rüzgarın yönüne eğilir
      const rate = lerp(RAIN.rateStart, RAIN.rateEnd, st.t / st.dur);
      rainAcc += rate * dt;
      while (rainAcc >= 1) {
        rainAcc -= 1;
        const x0 = dir > 0 ? rand(b.x - 28, b.x + b.width - bw - 2) : rand(b.x + bw, b.x + b.width + 28);
        attacks.push({
          x: x0, y: b.y - 12, w: 2, h: 9,
          vx: dir * RAIN.slant, vy: RAIN.speed, travel: b.height + 40, fade: false, c: RAIN.color
        });
      }
    }
 
    // SAMURAI: kılıç yağmuru / kaçınılmaz kesikler
    if (kind === 'sword' || kind === 'cuts' || kind === 'combo') updateSamurai(kind, st, nowMs, dt);
 
    // LAZER (robot) ve ŞİMŞEK (bulut): aşama boyunca art arda dalgalar
    if (kind === 'beam' || kind === 'bolt') {
      const period = BEAM_PERIOD[bossType] || 3;
      const r = Math.floor(st.t / period);
      if (r !== beamRound && st.t + BEAM.warn + BEAM.fire <= st.dur + 0.5) {
        beamRound = r;
        spawnBeams(nowMs - (st.t - r * period) * 1000);
      }
    }
 
    // BULUT: hortum
    if (kind === 'tornado') {
      tornado.active = true;
      // Hortum kutunun ortasında hafifçe salınır (ilk 2 sn büyürken sabit)
      const wk = Math.min(1, st.t / TORNADO.grow);
      tornado.x = b.x + b.width / 2 + TORNADO.wanderX * wk * Math.sin(st.t * 0.7);
      tornado.y = b.y + b.height / 2 + TORNADO.wanderY * wk * Math.sin(st.t * 1.1 + 1);
      tornado.r = TORNADO.radius * Math.min(1, st.t / TORNADO.grow);
      tornado.spin += dt * 8;
 
      // İlk 2 sn çekmez, sonra güç yavaşça artar
      if (st.t > TORNADO.grow) {
        const k = (st.t - TORNADO.grow) / (st.dur - TORNADO.grow);
        const strength = lerp(TORNADO.pullStart, TORNADO.pullEnd, k);
        const dx = tornado.x - (player.x + player.size / 2);
        const dy = tornado.y - (player.y + player.size / 2);
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const f = Math.min(1, dist / 12); // merkezde titremesin
          bossFx.pullX = (dx / dist) * strength * f;
          bossFx.pullY = (dy / dist) * strength * f;
        }
      }
 
      // Hortumdan fırlayan parçalar
      {
        const k = st.t / st.dur;
        // 1) Nişanlı atış: önce uyarı çizgisi, sonra ateşlenir (yarıdan sonra 3'lü yelpaze)
        if (st.t >= tShot.next && st.t < st.dur - 1.2) {
          const ang = Math.atan2(player.y + player.size / 2 - tornado.y, player.x + player.size / 2 - tornado.x);
          tShot.pending.push({ start: nowMs, at: nowMs + TORNADO.shotWarn * 1000, ang, n: k > 0.5 ? 3 : 1 });
          tShot.next = st.t + lerp(TORNADO.shotEveryStart, TORNADO.shotEveryEnd, k);
        }
        // 2) Halka patlaması: her yöne eşit aralıklı parçalar (aralarından geçilir)
        if (!tShot.ring && st.t >= tShot.ringNext && st.t < st.dur - 1.5) {
          tShot.ring = { start: nowMs, at: nowMs + TORNADO.ringWarn * 1000, off: Math.random() * Math.PI * 2 };
          tShot.ringNext = st.t + TORNADO.ringEvery;
        }
        // Ateşle
        for (let i = tShot.pending.length - 1; i >= 0; i--) {
          const p = tShot.pending[i];
          if (nowMs < p.at) continue;
          for (let j = 0; j < p.n; j++) {
            fireDebris(p.ang + (p.n === 1 ? 0 : (j - 1) * TORNADO.fanSpread), TORNADO.shotSpeed);
          }
          tShot.pending.splice(i, 1);
        }
        if (tShot.ring && nowMs >= tShot.ring.at) {
          for (let j = 0; j < TORNADO.ringCount; j++) {
            fireDebris(tShot.ring.off + (j * Math.PI * 2) / TORNADO.ringCount, TORNADO.ringSpeed);
          }
          tShot.ring = null;
        }
      }
 
      // Anti-kamp: aynı yerde (30 px içinde) 3 sn durursan uyarılı yıldırım gelir, 5 sn'de 3'e çıkar
      const pcx = player.x + player.size / 2, pcy = player.y + player.size / 2;
      if (!camp.has || Math.hypot(pcx - camp.ax, pcy - camp.ay) > CAMP.radius) {
        camp.has = true; camp.ax = pcx; camp.ay = pcy; camp.t = 0; camp.timer = 0;
      } else {
        camp.t += dt;
        if (camp.t >= CAMP.t1 && st.t < st.dur - STRIKE.warn - 0.2) {
          camp.timer -= dt;
          if (camp.timer <= 0) {
            const lvl2 = camp.t >= CAMP.t2;
            camp.timer = lvl2 ? CAMP.interval2 : CAMP.interval1;
            const n = lvl2 ? CAMP.count2 : 1;
            for (let i = 0; i < n; i++) {
              const ang = Math.random() * Math.PI * 2;
              const d = i === 0 ? rand(0, 10) : rand(25, CAMP.spread);
              spawnStrike(camp.ax + Math.cos(ang) * d, camp.ay + Math.sin(ang) * d, nowMs);
            }
          }
        }
      }
    }
  }
 
  // Füzeleri güdümle
  const px = player.x + player.size / 2, py = player.y + player.size / 2;
  for (const m of missiles) {
    let diff = Math.atan2(py - m.y, px - m.x) - m.ang;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxTurn = MISSILE.turn * dt;
    m.ang += Math.max(-maxTurn, Math.min(maxTurn, diff));
    m.x += Math.cos(m.ang) * MISSILE.speed * dt;
    m.y += Math.sin(m.ang) * MISSILE.speed * dt;
  }
 
  // Rüzgar çizgileri: rüzgar yönünde akar
  {
    const b = battleBox;
    if (bossFx.wind !== 0) {
      const dir = Math.sign(bossFx.wind);
      windAcc += 26 * dt;
      while (windAcc >= 1) {
        windAcc -= 1;
        windParts.push({
          x: dir > 0 ? b.x - 40 : b.x + b.width + 40,
          y: rand(b.y - 15, b.y + b.height + 15),
          len: rand(22, 60),
          v: dir * rand(280, 460)
        });
      }
    }
    for (let i = windParts.length - 1; i >= 0; i--) {
      const p = windParts[i];
      p.x += p.v * dt;
      if (p.x < b.x - 90 || p.x > b.x + b.width + 90) windParts.splice(i, 1);
    }
  }
 
  for (let i = explosions.length - 1; i >= 0; i--) {
    explosions[i].age += dt;
    if (explosions[i].age > MISSILE.blastTime) explosions.splice(i, 1);
  }
  for (let i = strikes.length - 1; i >= 0; i--) {
    if ((nowMs - strikes[i].start) / 1000 > STRIKE.warn + STRIKE.fire + 0.25) strikes.splice(i, 1);
  }
  for (let i = slashes.length - 1; i >= 0; i--) {
    if ((nowMs - slashes[i].start) / 1000 > SLASH.warn + SLASH.fire + SLASH.fade) slashes.splice(i, 1);
  }
  for (let i = beams.length - 1; i >= 0; i--) {
    if ((nowMs - beams[i].start) / 1000 > BEAM.warn + BEAM.fire + 0.3) beams.splice(i, 1);
  }
}
 
function checkBossHits() {
  const now = performance.now();
  if (gameOver || now < invincibleUntil) return;
  const p = getHitbox();
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  const nowMs = Date.now();
 
  // Hortum
  if (tornado.active && tornado.r > 0 &&
      Math.hypot(tornado.x - pcx, tornado.y - pcy) < tornado.r + p.w / 2) {
    hurtPlayer(now);
    return;
  }
 
  // Yıldırım düşmesi (sadece düştüğü anda)
  for (const s of strikes) {
    const t = (nowMs - s.start) / 1000;
    if (t >= STRIKE.warn && t < STRIKE.warn + STRIKE.fire &&
        Math.hypot(s.x - pcx, s.y - pcy) < STRIKE.radius + p.w / 2) {
      hurtPlayer(now);
      return;
    }
  }
 
  // Kılıç çizikleri (sadece çizik belirdiği kısa anda)
  for (const s of slashes) {
    const t = (nowMs - s.start) / 1000;
    if (t >= SLASH.warn && t < SLASH.warn + SLASH.fire + 0.04 && distToSeg(pcx, pcy, s) < s.hw + p.w / 2) {
      hurtPlayer(now);
      return;
    }
  }
 
  // Lazer / şimşek (sadece dolu olduğu 1 sn boyunca)
  for (const bm of beams) {
    const t = (nowMs - bm.start) / 1000;
    if (t >= BEAM.warn && t < BEAM.warn + BEAM.fire) {
      const r = beamRect(bm);
      if (p.x < r.x + r.w && p.x + p.w > r.x && p.y < r.y + r.h && p.y + p.h > r.y) {
        hurtPlayer(now);
        return;
      }
    }
  }
 
  // Füze çarpması
  for (let i = 0; i < missiles.length; i++) {
    const m = missiles[i];
    if (Math.hypot(m.x - pcx, m.y - pcy) < MISSILE.hitRadius) {
      explosions.push({ x: m.x, y: m.y, age: 0, harm: false });
      missiles.splice(i, 1);
      hurtPlayer(now);
      return;
    }
  }
 
  // Patlama alanı
  for (const e of explosions) {
    if (!e.harm) continue;
    const r = MISSILE.blastRadius * Math.min(1, e.age / 0.15);
    if (Math.hypot(e.x - pcx, e.y - pcy) < r + p.w / 2) {
      hurtPlayer(now);
      return;
    }
  }
}
 
function drawBeams() {
  const nowMs = Date.now();
  for (const bm of beams) {
    const t = (nowMs - bm.start) / 1000;
    const r = beamRect(bm);
    if (t < BEAM.warn) {
      // UYARI: yanıp sönen yarı saydam alan + kesikli çerçeve
      const blink = Math.floor(t * 8) % 2 === 0 ? 1 : 0.6;
      ctx.globalAlpha = (0.08 + 0.17 * (t / BEAM.warn)) * blink;
      ctx.fillStyle = bm.color;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = bm.color;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      ctx.setLineDash([]);
    } else if (t < BEAM.warn + BEAM.fire) {
      // SALDIRI: tamamen dolu
      ctx.globalAlpha = 1;
      ctx.fillStyle = bm.color;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = 'white';
      if (bm.orient === 'row') ctx.fillRect(r.x, r.y + r.h / 2 - 3, r.w, 6);
      else ctx.fillRect(r.x + r.w / 2 - 3, r.y, 6, r.h);
      if (bm.bolt) {
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const cx = r.x + r.w / 2;
        ctx.moveTo(cx, r.y);
        for (let y = r.y + 20; y < r.y + r.h; y += 20) ctx.lineTo(cx + rand(-8, 8), y);
        ctx.stroke();
      }
    } else {
      // sönme
      ctx.globalAlpha = Math.max(0, 1 - (t - BEAM.warn - BEAM.fire) / 0.3);
      ctx.fillStyle = bm.color;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
  }
  ctx.globalAlpha = 1;
}
 
function drawWind() {
  const b = battleBox;
 
  // Akan rüzgar çizgileri
  ctx.strokeStyle = '#bfe4ff';
  ctx.lineWidth = 1;
  for (const p of windParts) {
    const tail = p.v > 0 ? -p.len : p.len;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + tail, p.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
 
  // Rüzgarın geldiği taraftaki okların akışı
  if (bossFx.wind !== 0) {
    const dir = Math.sign(bossFx.wind);
    const cx = dir > 0 ? b.x - 40 : b.x + b.width + 40;
    const cy = b.y + b.height / 2;
    const ph = (performance.now() / 500) % 1;
    ctx.strokeStyle = '#6ab7ff';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const x0 = cx + dir * ((i + ph) * 11 - 6);
      ctx.globalAlpha = Math.max(0, 0.9 - ((i + ph) / 3) * 0.9);
      ctx.beginPath();
      ctx.moveTo(x0 - dir * 6, cy - 14);
      ctx.lineTo(x0, cy);
      ctx.lineTo(x0 - dir * 6, cy + 14);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}
 
function drawStrikes() {
  const nowMs = Date.now();
  const top = battleBox.y + battleBox.borderWidth;
  for (const s of strikes) {
    const t = (nowMs - s.start) / 1000;
    if (t < STRIKE.warn) {
      // UYARI: büyüyen, yanıp sönen kırmızı daire
      const k = t / STRIKE.warn;
      const blink = Math.floor(t * 10) % 2 === 0 ? 1 : 0.55;
      ctx.globalAlpha = (0.12 + 0.28 * k) * blink;
      ctx.fillStyle = '#ff5a36';
      ctx.beginPath();
      ctx.arc(s.x, s.y, STRIKE.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#ff5a36';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, STRIKE.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, STRIKE.radius * (1 - k), 0, Math.PI * 2);
      ctx.stroke();
    } else if (t < STRIKE.warn + STRIKE.fire + 0.25) {
      // DÜŞME
      const fade = Math.max(0, 1 - Math.max(0, t - STRIKE.warn - STRIKE.fire) / 0.25);
      ctx.globalAlpha = fade;
      ctx.fillStyle = '#ffe94d';
      ctx.beginPath();
      ctx.arc(s.x, s.y, STRIKE.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.beginPath();
      ctx.arc(s.x, s.y, STRIKE.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, top);
      for (let y = top + 18; y < s.y; y += 18) ctx.lineTo(s.x + rand(-7, 7), y);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
 
function drawTornadoFx() {
  if (!tornado.active || tornado.r <= 0) return;
  const nowMs = Date.now();
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#cfd8e3';
 
  // Nişan çizgileri
  for (const p of tShot.pending) {
    const k = Math.min(1, (nowMs - p.start) / (TORNADO.shotWarn * 1000));
    ctx.globalAlpha = 0.25 + 0.6 * k;
    ctx.lineWidth = 1 + k * 2;
    for (let j = 0; j < p.n; j++) {
      const a = p.ang + (p.n === 1 ? 0 : (j - 1) * TORNADO.fanSpread);
      ctx.beginPath();
      ctx.moveTo(tornado.x + Math.cos(a) * (tornado.r + 4), tornado.y + Math.sin(a) * (tornado.r + 4));
      ctx.lineTo(tornado.x + Math.cos(a) * 160, tornado.y + Math.sin(a) * 160);
      ctx.stroke();
    }
  }
 
  // Halka uyarısı: genişleyen halka + parçaların çıkacağı yönler
  if (tShot.ring) {
    const k = Math.min(1, (nowMs - tShot.ring.start) / (TORNADO.ringWarn * 1000));
    ctx.globalAlpha = 0.9 - 0.4 * k;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tornado.x, tornado.y, tornado.r + 8 + k * 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    for (let j = 0; j < TORNADO.ringCount; j++) {
      const a = tShot.ring.off + (j * Math.PI * 2) / TORNADO.ringCount;
      ctx.beginPath();
      ctx.moveTo(tornado.x + Math.cos(a) * (tornado.r + 6), tornado.y + Math.sin(a) * (tornado.r + 6));
      ctx.lineTo(tornado.x + Math.cos(a) * (tornado.r + 22), tornado.y + Math.sin(a) * (tornado.r + 22));
      ctx.stroke();
    }
  }
  ctx.restore();
}
 
function drawBoss() {
  drawBeams();
  drawStrikes();
  drawWind();
  drawTornadoFx();
  drawSlashes();
 
  // Hortum
  if (tornado.active && tornado.r > 0) {
    ctx.save();
    ctx.translate(tornado.x, tornado.y);
    ctx.fillStyle = 'rgba(120,130,150,0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, tornado.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cfd8e3';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const dir = i % 2 ? -1 : 1;
      const a0 = tornado.spin * dir + i * 2;
      ctx.beginPath();
      ctx.arc(0, 0, tornado.r * (1 - i * 0.28), a0, a0 + Math.PI * 1.5);
      ctx.stroke();
    }
    ctx.restore();
  }
 
  // Füzeler
  for (const m of missiles) {
    const blink = bossFx.stageLeft < 2 && Math.floor(performance.now() / 100) % 2 === 0;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.ang);
    ctx.fillStyle = blink ? '#ff2020' : '#ff9a1f';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -4);
    ctx.lineTo(-5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
 
  // Patlamalar
  for (const e of explosions) {
    const k = e.age / MISSILE.blastTime;
    const r = (e.harm ? MISSILE.blastRadius : 14) * Math.min(1, e.age / 0.15);
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
 
  ctx.textAlign = 'center';
  if (bossPhase === 'intro') {
    const left = Math.max(0, Math.ceil(INTRO.max - (Date.now() - phaseStart) / 1000));
    ctx.font = '14px monospace';
    ctx.fillStyle = 'white';
    ctx.fillText('Drücke LEERTASTE oder ENTER', canvas.width / 2, battleBox.y + battleBox.height / 2 - 4);
    ctx.fillText(`Start in ${left}s`, canvas.width / 2, battleBox.y + battleBox.height / 2 + 18);
  }
  if (bossFx.wind !== 0) {
    ctx.font = '12px monospace';
    ctx.fillStyle = '#6ab7ff';
    ctx.fillText(bossFx.wind > 0 ? '>>> WIND >>>' : '<<< WIND <<<', canvas.width / 2, battleBox.y + battleBox.height + 58);
  }
  if (stageIdx >= 0) {
    const left = Math.max(0, Math.ceil(bossFx.fightLeft));
    ctx.textAlign = 'left';
    ctx.font = '14px monospace';
    ctx.fillStyle = '#ff9a1f';
    ctx.fillText(`Boss: ${left}s`, 12, 44);
    ctx.textAlign = 'center';
  }
  ctx.font = '20px monospace';
}
// ===== BOSS SEKANSLARI SONU =====
 
// ===== ANA DÖNGÜ =====
function update() {
  if (gameOver) return;
 
  if (keys['ArrowLeft']) player.x -= player.speed;
  if (keys['ArrowRight']) player.x += player.speed;
  if (keys['ArrowUp']) player.y -= player.speed;
  if (keys['ArrowDown']) player.y += player.speed;
 
  // Rüzgar ve hortum çekimi
  player.x += bossFx.wind + bossFx.pullX;
  player.y += bossFx.pullY;
 
  const minX = battleBox.x + battleBox.borderWidth;
  const maxX = battleBox.x + battleBox.width - battleBox.borderWidth - player.size;
  const minY = battleBox.y + battleBox.borderWidth;
  const maxY = battleBox.y + battleBox.height - battleBox.borderWidth - player.size;
 
  if (player.x < minX) player.x = minX;
  if (player.x > maxX) player.x = maxX;
  if (player.y < minY) player.y = minY;
  if (player.y > maxY) player.y = maxY;
 
  updateAttacks();
  updateBoss();
  checkCollisions();
  checkBossHits();
  updateHeal();
}
 
function draw() {
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
 
  ctx.fillStyle = 'white';
  ctx.font = '20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(bossName, canvas.width / 2, 66);
 
  // Geri sayım: sonraki boss savaşına kalan süre (sekans sırasında gizli)
  if (bossPhase === 'warmup' || bossPhase === 'none' || bossPhase === 'done') {
    let target;
    if (bossPhase === 'none') {
      target = changeAt;
    } else if (bossPhase === 'done') {
      target = Math.max(changeAt, fightAllowedAt);
    } else {
      // warmup: ısınma bitince bu slotta savaşa yetecek süre kalmıyorsa savaş bir sonraki boss'ta başlar
      const st = BOSSFIGHT[bossType];
      const need = st ? INTRO.max + st.reduce((x, y) => x + y, 0) + TIRED_SECONDS : 0;
      target = (fightAllowedAt + need * 1000 > changeAt) ? Math.max(changeAt, fightAllowedAt) : fightAllowedAt;
    }
    const remaining = Math.max(0, Math.ceil((target - Date.now()) / 1000));
    const min = Math.floor(remaining / 60);
    const sec = String(remaining % 60).padStart(2, '0');
    ctx.font = '14px monospace';
    ctx.fillText(`Nächster Boss in ${min}:${sec}`, canvas.width / 2, 40);
    ctx.font = '20px monospace';
  }
 
  const portrait = currentPortrait();
  if (portrait) {
    const H = 88;
    const W = portrait.width / portrait.height * H;
    ctx.drawImage(portrait, (canvas.width - W) / 2, 74, W, H);
  } else if (DEBUG && bossImages.normal.failed) {
    ctx.font = '12px monospace';
    ctx.fillStyle = '#ff5555';
    ctx.fillText('Bild fehlt: ' + bossImages.normal.src, canvas.width / 2, 120);
    ctx.fillStyle = 'white';
    ctx.font = '20px monospace';
  }
 
  ctx.strokeStyle = 'white';
  ctx.lineWidth = battleBox.borderWidth;
  ctx.strokeRect(battleBox.x, battleBox.y, battleBox.width, battleBox.height);
 
  drawAttacks();
  drawBoss();
  drawHeal();
  drawPlayer();
  drawUI();
}
 
function gameLoop() {
  updateInfoPanel();
  update();
  draw();
  requestAnimationFrame(gameLoop);
}
 
loadBossData();
gameLoop();
 