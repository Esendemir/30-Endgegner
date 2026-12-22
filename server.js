const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const app = express();
 
app.use(cors());
app.use(express.json());
 
// Sadece gerekli dosyalar internete açılır (server.js ve package.json açılmaz)
app.use('/img', express.static(path.join(__dirname, 'img')));
 
const PAGES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/impressum': 'impressum.html',
  '/impressum.html': 'impressum.html',
  '/datenschutz': 'datenschutz.html',
  '/datenschutz.html': 'datenschutz.html',
  '/game.js': 'game.js',
  '/style.css': 'style.css'
};
 
for (const [route, file] of Object.entries(PAGES)) {
  app.get(route, (req, res) => res.sendFile(path.join(__dirname, file)));
}
 
// Eksik dosya varsa sunucu başlarken log'a yazar (Azure: Log stream)
for (const file of new Set(Object.values(PAGES))) {
  if (!fs.existsSync(path.join(__dirname, file))) {
    console.warn(`UYARI: ${file} bulunamadı. Dosyayı repoya ekleyip push ettin mi?`);
  }
}
 
const bosses = [
  { id: 1, name: "Gollum-Wächter", duration_seconds: 60 },
  { id: 2, name: "Felsriese", duration_seconds: 60 },
  { id: 3, name: "Schattenjäger", duration_seconds: 60 },
  { id: 4, name: "Lava-Prinzen", duration_seconds: 60 },
  { id: 5, name: "Eiswächter", duration_seconds: 60 },
  { id: 6, name: "Sturmmonster", duration_seconds: 60 },
  { id: 7, name: "Giftiger Efeu", duration_seconds: 60 },
  { id: 8, name: "Eiserner Golem", duration_seconds: 60 },
  { id: 9, name: "Dunkler Magier", duration_seconds: 60 },
  { id: 10, name: "Drachenjunge", duration_seconds: 60 },
  { id: 11, name: "Sandsturm", duration_seconds: 60 },
  { id: 12, name: "Sumpfmonster", duration_seconds: 60 },
  { id: 13, name: "Roter Wächter", duration_seconds: 60 },
  { id: 14, name: "Geisterreiter", duration_seconds: 60 },
  { id: 15, name: "Katakomben-Lord", duration_seconds: 60 },
  { id: 16, name: "Albtraum-Treiber", duration_seconds: 60 },
  { id: 17, name: "Magnetischer Roboter", duration_seconds: 60 },
  { id: 18, name: "Giftiger Skorpion", duration_seconds: 60 },
  { id: 19, name: "Feuerkönigin", duration_seconds: 60 },
  { id: 20, name: "Dunkler Arm", duration_seconds: 60 },
  { id: 21, name: "Gletscherriese", duration_seconds: 60 },
  { id: 22, name: "Cyber-Krieger", duration_seconds: 60 },
  { id: 23, name: "Waldgeist", duration_seconds: 60 },
  { id: 24, name: "Labyrinth-Monster", duration_seconds: 60 },
  { id: 25, name: "Blitzwächter", duration_seconds: 60 },
  { id: 26, name: "Dunkler Mönch", duration_seconds: 60 },
  { id: 27, name: "Säurespucker", duration_seconds: 60 },
  { id: 28, name: "Zeitverzerrer", duration_seconds: 60 },
  { id: 29, name: "Schattenkönig", duration_seconds: 60 },
  { id: 30, name: "Endgegner", duration_seconds: 120 }
];
 
// Her boss arası 3 dakika, boss sekansının süresi HARİÇ.
// Özel boss'ların süresi = 3 dk + sekans süresi (sequence_seconds).
// sequence_seconds = istemcideki giriş (4.5) + sekans süresi + yorgun evre (2), yukarı yuvarlanmış.
const GAP_MS = 3 * 60 * 1000;
const ONLY_SPECIAL = true;    // true: sadece Robot ve Bulut gelir, sırayla (deneme sürümü). false: normal boss'lar da karışır
const SPECIAL_CHANCE = 0.4;   // ONLY_SPECIAL false iken: Robot/Bulut gelme ihtimali
const SERVER_START = Date.now();
 
const specialBosses = [
  {
    id: 'robot', name: 'Magnetischer Roboter', type: 'robot', duration_seconds: 60,
    sequence_seconds: 69,   // 4.5 + 62 + 2 = 68.5
    image: '/img/portrat/robot_normal.png',
    images: { normal: '/img/portrat/robot_normal.png', angry: '/img/portrat/robot_angry.png', tired: '/img/portrat/robot_tired.png' }
  },
  {
    id: 'cloud', name: 'Wolkenmann', type: 'cloud', duration_seconds: 60,
    sequence_seconds: 67,   // 4.5 + 60 + 2 = 66.5
    image: '/img/portrat/cloud_normal.png',
    images: { normal: '/img/portrat/cloud_normal.png', angry: '/img/portrat/cloud_angry.png', tired: '/img/portrat/cloud_tired.png' }
  },
  {
    id: 'samurai', name: 'Samurai', type: 'samurai', duration_seconds: 60,
    sequence_seconds: 67,   // 4.5 + 60 + 2 = 66.5
    image: '/img/portrat/samurai_normal_bt1.png',
    images: { normal: '/img/portrat/samurai_normal.png', angry: '/img/portrat/samurai_angry.png', tired: '/img/portrat/samurai_tired.png' }
  }
];
 
// Tohumlu rastgelelik: herkes aynı anda aynı boss'u görür, ama sıra rastgeledir
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = makeRng(SERVER_START);
 
const schedule = [];   // { start, dur, boss }
let lastId = null;
 
function pickNext() {
  let boss;
  if (ONLY_SPECIAL || rng() < SPECIAL_CHANCE) {
    // ONLY_SPECIAL iken: ilk boss rastgele, sonra hep sırayla Robot, Bulut, Robot, Bulut...
    const opts = specialBosses.filter(b => b.id !== lastId);   // arka arkaya aynısı gelmesin
    boss = opts[Math.floor(rng() * opts.length)];
  } else {
    let n;
    do { n = bosses[Math.floor(rng() * bosses.length)]; } while (n.id === lastId);
    boss = { ...n, type: 'normal', image: `/img/${n.id}.png` };
  }
  lastId = boss.id;
  return { boss, dur: GAP_MS + (boss.sequence_seconds || 0) * 1000 };
}
 
function entryAt(now) {
  if (!schedule.length) schedule.push({ start: SERVER_START, ...pickNext() });
  let last = schedule[schedule.length - 1];
  while (last.start + last.dur <= now) {
    last = { start: last.start + last.dur, ...pickNext() };
    schedule.push(last);
  }
  if (schedule.length > 20) schedule.splice(0, schedule.length - 10);
  for (let i = schedule.length - 1; i >= 0; i--) {
    if (schedule[i].start <= now) return schedule[i];
  }
  return schedule[0];
}
 
function getCurrentBoss(req, res) {
  // Test için: ?boss=robot veya ?boss=cloud
  const forced = specialBosses.find(b => b.type === req.query.boss);
  if (forced) {
    return res.json({
      ...forced,
      elapsed_seconds: 0,
      next_change_seconds: (GAP_MS + forced.sequence_seconds * 1000) / 1000
    });
  }
 
  const now = Date.now();
  const e = entryAt(now);
  res.json({
    ...e.boss,
    elapsed_seconds: (now - e.start) / 1000,
    next_change_seconds: Math.ceil((e.start + e.dur - now) / 1000)
  });
}
 
app.get('/api/v1/bosses/random', getCurrentBoss);
app.get('/api/boss', getCurrentBoss);
 
// Bilinmeyen adresler için kısa 404 sayfası
app.use((req, res) => {
  res.status(404).type('html').send(
    '<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><title>404</title></head>' +
    '<body style="background:#000;color:#fff;font-family:monospace;text-align:center;padding-top:20vh">' +
    '<h1><span style="color:red">&#9829;</span> 404</h1><p>Seite nicht gefunden.</p>' +
    '<p><a style="color:#6ab7ff" href="/">Zurück zum Spiel</a></p></body></html>'
  );
});
 
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Boss API is running on port ${PORT}.`);
});
 