const express = require('express');
const cors = require('cors');
const path = require('path');
const app = express();
 
app.use(cors());
app.use(express.json());
 
// Sadece gerekli dosyalar internete açılır (server.js ve package.json açılmaz)
app.use('/img', express.static(path.join(__dirname, 'img')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/game.js', (req, res) => res.sendFile(path.join(__dirname, 'game.js')));
app.get('/style.css', (req, res) => res.sendFile(path.join(__dirname, 'style.css')));
 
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
 
// Her boss arası 5 dakika, boss sekansının süresi HARİÇ.
// Özel boss'ların süresi = 5 dk + sekans süresi (sequence_seconds).
// sequence_seconds = istemcideki giriş (4.5) + sekans süresi + yorgun evre (2), yukarı yuvarlanmış.
const GAP_MS = 5 * 60 * 1000;
const SERVER_START = Date.now();
 
const specialBosses = [
  {
    id: 'robot', name: 'Magnetischer Roboter', type: 'robot', duration_seconds: 60,
    sequence_seconds: 69,   // 4.5 + 62 + 2 = 68.5
    image: '/img/robot_normal.png',
    images: { normal: '/img/robot_normal.png', angry: '/img/robot_angry.png', tired: '/img/robot_tired.png' }
  },
  {
    id: 'cloud', name: 'Wolkenmann', type: 'cloud', duration_seconds: 60,
    sequence_seconds: 67,   // 4.5 + 60 + 2 = 66.5
    image: '/img/cloud_normal.png',
    images: { normal: '/img/cloud_normal.png', angry: '/img/cloud_angry.png', tired: '/img/cloud_tired.png' }
  }
];
 
// Döngü: önce özel boss'lar, sonra 30 normal boss
const CYCLE = [];
for (const b of specialBosses) {
  CYCLE.push({ boss: b, dur: GAP_MS + b.sequence_seconds * 1000 });
}
for (let j = 0; j < bosses.length; j++) {
  const n = bosses[(j * 7) % bosses.length];
  CYCLE.push({ boss: { ...n, type: 'normal', image: `/img/${n.id}.png` }, dur: GAP_MS });
}
const CYCLE_TOTAL = CYCLE.reduce((sum, e) => sum + e.dur, 0);
 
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
 
  let t = (Date.now() - SERVER_START) % CYCLE_TOTAL;
  for (const entry of CYCLE) {
    if (t < entry.dur) {
      return res.json({
        ...entry.boss,
        elapsed_seconds: t / 1000,
        next_change_seconds: Math.ceil((entry.dur - t) / 1000)
      });
    }
    t -= entry.dur;
  }
}
 
app.get('/api/v1/bosses/random', getCurrentBoss);
app.get('/api/boss', getCurrentBoss);
 
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Boss API is running on port ${PORT}.`);
});
 