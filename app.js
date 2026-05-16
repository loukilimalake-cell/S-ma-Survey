'use strict';

/* ─── State ──────────────────────────────────────── */
let state = {
  profile: null,        // { name, age, gender, heightCm, weightKg, goalWeightKg, activity, goal }
  dailyGoal: 0,
  logs: {},             // { 'YYYY-MM-DD': [{ id, name, emoji, mealType, kcal, protein, carbs, fat, grams }] }
  customMeals: [],      // [{ id, name, emoji, ingredients: [...], kcal, protein, carbs, fat }]
};

const STORAGE_KEY = 'nomi_v1';

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function load() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try { Object.assign(state, JSON.parse(raw)); } catch(e) { /* ignore */ }
  }
}

/* ─── Date helpers ───────────────────────────────── */
function today() {
  return new Date().toISOString().slice(0, 10);
}

function todayLog() {
  if (!state.logs[today()]) state.logs[today()] = [];
  return state.logs[today()];
}

function formatDate(d) {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/* ─── Calorie Calculation (Mifflin-St Jeor) ─────── */
const ACTIVITY_MULT = {
  sedentary: 1.2,
  light:     1.375,
  moderate:  1.55,
  active:    1.725,
  very:      1.9,
};

function calcBMR(p) {
  // Mifflin-St Jeor
  const base = (10 * p.weightKg) + (6.25 * p.heightCm) - (5 * p.age);
  return p.gender === 'male' ? base + 5 : base - 161;
}

function calcTDEE(p) {
  return Math.round(calcBMR(p) * (ACTIVITY_MULT[p.activity] || 1.55));
}

function calcGoal(p) {
  const tdee = calcTDEE(p);
  if (p.goal === 'lose')  return Math.max(1200, tdee - 500);
  if (p.goal === 'gain')  return tdee + 300;
  return tdee; // maintain
}

/* ─── Mascot ─────────────────────────────────────── */
const MASCOT_STATES = {
  idle:      { face: '( ˶ˆᗜˆ˵ )', color: '#ffb3c6', msg: null },
  happy:     { face: '(ᵔᴥᵔ)', color: '#b5ead7', msg: null },
  cheer:     { face: '(◕‿◕✿)', color: '#c9b8e8', msg: null },
  worried:   { face: '(´• ω •`)', color: '#ffd6b8', msg: null },
  stuffed:   { face: '(＞﹏＜)', color: '#ffb3c6', msg: null },
  sleeping:  { face: '(-.-)Zzz', color: '#c9b8e8', msg: null },
};

const MASCOT_MESSAGES = {
  empty:    ["Hi! I'm Nomi ♡ Let's log your first meal today!", "Good morning! Ready to start tracking?", "Let's eat something yummy today~ ♡"],
  good:     ["You're doing amazing! Keep it up! ✨", "On track and thriving~ ♡", "Look at you go! So proud of you ⭐"],
  close:    ["Almost at your goal! Maybe something light?", "Getting close~ Save a little room! ☁️", "You're so close to your target today!"],
  over:     ["Oops! A bit over today — tomorrow is a fresh start ♡", "No worries! Every day is a new beginning~", "It happens! You're doing your best 💕"],
  perfect:  ["Perfect! You hit your calorie goal! 🎉", "Nailed it!! You're incredible ✨", "Exactly on target! You're a superstar! ⭐"],
};

function getMascotState(eaten, goal) {
  if (eaten === 0) return 'sleeping';
  const pct = eaten / goal;
  if (pct < 0.5)  return 'idle';
  if (pct < 0.85) return 'happy';
  if (pct < 1.0)  return 'cheer';
  if (pct < 1.15) return 'worried';
  return 'stuffed';
}

function getMascotMsg(eaten, goal) {
  if (eaten === 0) return pick(MASCOT_MESSAGES.empty);
  const pct = eaten / goal;
  if (pct < 0.85) return pick(MASCOT_MESSAGES.good);
  if (pct < 0.99) return pick(MASCOT_MESSAGES.close);
  if (pct <= 1.01) return pick(MASCOT_MESSAGES.perfect);
  return pick(MASCOT_MESSAGES.over);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function renderMascotSVG(stateKey, size = 70) {
  const s = MASCOT_STATES[stateKey] || MASCOT_STATES.idle;
  const half = size / 2;
  const r = half - 4;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="${half}" cy="${half}" r="${r}" fill="${s.color}" opacity=".9"/>
    <circle cx="${half - r*.3}" cy="${half - r*.15}" r="${r*.09}" fill="white" opacity=".6"/>
    <text x="${half}" y="${half + r*.12}" text-anchor="middle" dominant-baseline="middle"
      font-family="'Nunito',sans-serif" font-size="${r*.38}" fill="#3d2c2c">${s.face}</text>
    ${stateKey === 'sleeping' ? `<text x="${half + r*.4}" y="${half - r*.4}" font-size="${r*.28}" fill="#9b7fd4" opacity=".8">z</text>` : ''}
    ${stateKey === 'cheer' || stateKey === 'happy' ? `<text x="${half + r*.55}" y="${half - r*.5}" font-size="${r*.35}">✨</text>` : ''}
    ${stateKey === 'stuffed' ? `<text x="${half + r*.55}" y="${half + r*.3}" font-size="${r*.3}">💦</text>` : ''}
  </svg>`;
}

/* ─── Food Database ──────────────────────────────── */
const FOODS = [
  { name: 'Chicken Breast (cooked)', emoji: '🍗', kcalPer100: 165, protein: 31, carbs: 0, fat: 3.6 },
  { name: 'Brown Rice (cooked)', emoji: '🍚', kcalPer100: 112, protein: 2.6, carbs: 23.5, fat: 0.9 },
  { name: 'White Rice (cooked)', emoji: '🍚', kcalPer100: 130, protein: 2.7, carbs: 28, fat: 0.3 },
  { name: 'Egg (large)', emoji: '🥚', kcalPer100: 155, protein: 13, carbs: 1.1, fat: 11 },
  { name: 'Avocado', emoji: '🥑', kcalPer100: 160, protein: 2, carbs: 9, fat: 15 },
  { name: 'Banana', emoji: '🍌', kcalPer100: 89, protein: 1.1, carbs: 23, fat: 0.3 },
  { name: 'Apple', emoji: '🍎', kcalPer100: 52, protein: 0.3, carbs: 14, fat: 0.2 },
  { name: 'Greek Yogurt (plain)', emoji: '🥛', kcalPer100: 59, protein: 10, carbs: 3.6, fat: 0.4 },
  { name: 'Oatmeal (cooked)', emoji: '🥣', kcalPer100: 71, protein: 2.5, carbs: 12, fat: 1.4 },
  { name: 'Salmon (cooked)', emoji: '🐟', kcalPer100: 208, protein: 20, carbs: 0, fat: 13 },
  { name: 'Broccoli', emoji: '🥦', kcalPer100: 34, protein: 2.8, carbs: 7, fat: 0.4 },
  { name: 'Sweet Potato (baked)', emoji: '🍠', kcalPer100: 90, protein: 2, carbs: 21, fat: 0.1 },
  { name: 'Almonds', emoji: '🥜', kcalPer100: 579, protein: 21, carbs: 22, fat: 50 },
  { name: 'Bread (whole wheat)', emoji: '🍞', kcalPer100: 247, protein: 13, carbs: 41, fat: 4.2 },
  { name: 'Pasta (cooked)', emoji: '🍝', kcalPer100: 131, protein: 5, carbs: 25, fat: 1.1 },
  { name: 'Cheddar Cheese', emoji: '🧀', kcalPer100: 403, protein: 25, carbs: 1.3, fat: 33 },
  { name: 'Milk (whole)', emoji: '🥛', kcalPer100: 61, protein: 3.2, carbs: 4.8, fat: 3.3 },
  { name: 'Butter', emoji: '🧈', kcalPer100: 717, protein: 0.9, carbs: 0.1, fat: 81 },
  { name: 'Olive Oil', emoji: '🫙', kcalPer100: 884, protein: 0, carbs: 0, fat: 100 },
  { name: 'Spinach', emoji: '🥬', kcalPer100: 23, protein: 2.9, carbs: 3.6, fat: 0.4 },
  { name: 'Tuna (canned in water)', emoji: '🐟', kcalPer100: 116, protein: 26, carbs: 0, fat: 1 },
  { name: 'Black Beans (cooked)', emoji: '🫘', kcalPer100: 132, protein: 8.9, carbs: 24, fat: 0.5 },
  { name: 'Lentils (cooked)', emoji: '🫘', kcalPer100: 116, protein: 9, carbs: 20, fat: 0.4 },
  { name: 'Cottage Cheese', emoji: '🥛', kcalPer100: 98, protein: 11, carbs: 3.4, fat: 4.3 },
  { name: 'Protein Shake', emoji: '🥤', kcalPer100: 370, protein: 75, carbs: 10, fat: 5 },
  { name: 'Pizza (cheese)', emoji: '🍕', kcalPer100: 266, protein: 11, carbs: 33, fat: 10 },
  { name: 'Burger (beef patty)', emoji: '🍔', kcalPer100: 295, protein: 17, carbs: 0, fat: 24 },
  { name: 'French Fries', emoji: '🍟', kcalPer100: 312, protein: 3.4, carbs: 41, fat: 15 },
  { name: 'Ice Cream (vanilla)', emoji: '🍦', kcalPer100: 207, protein: 3.5, carbs: 24, fat: 11 },
  { name: 'Dark Chocolate', emoji: '🍫', kcalPer100: 546, protein: 5, carbs: 60, fat: 31 },
  { name: 'Coffee (black)', emoji: '☕', kcalPer100: 2, protein: 0.3, carbs: 0, fat: 0 },
  { name: 'Orange Juice', emoji: '🍊', kcalPer100: 45, protein: 0.7, carbs: 10, fat: 0.2 },
  { name: 'Blueberries', emoji: '🫐', kcalPer100: 57, protein: 0.7, carbs: 14, fat: 0.3 },
  { name: 'Strawberries', emoji: '🍓', kcalPer100: 32, protein: 0.7, carbs: 7.7, fat: 0.3 },
  { name: 'Tofu (firm)', emoji: '🫘', kcalPer100: 76, protein: 8, carbs: 2, fat: 4.2 },
];

/* ─── Setup / Onboarding ─────────────────────────── */
let setupStep = 0;
const SETUP_STEPS = 4;
let setupData = {};

function initSetup() {
  document.getElementById('gender-male').onclick   = () => selectGender('male');
  document.getElementById('gender-female').onclick = () => selectGender('female');

  document.querySelectorAll('.activity-opt').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('.activity-opt').forEach(a => a.classList.remove('selected'));
      el.classList.add('selected');
      setupData.activity = el.dataset.value;
    };
  });

  document.querySelectorAll('.goal-btn').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('.goal-btn').forEach(a => a.classList.remove('selected'));
      el.classList.add('selected');
      setupData.goal = el.dataset.value;
    };
  });

  document.getElementById('btn-step-1').onclick = () => nextSetupStep(1);
  document.getElementById('btn-step-2').onclick = () => nextSetupStep(2);
  document.getElementById('btn-step-3').onclick = () => nextSetupStep(3);
  document.getElementById('btn-finish').onclick  = finishSetup;
  document.getElementById('btn-back-2').onclick  = () => goSetupStep(0);
  document.getElementById('btn-back-3').onclick  = () => goSetupStep(1);
  document.getElementById('btn-back-4').onclick  = () => goSetupStep(2);

  // render mascot in setup
  document.getElementById('mascot-setup').innerHTML = renderMascotSVG('idle', 80);
}

function selectGender(g) {
  setupData.gender = g;
  document.getElementById('gender-male').classList.toggle('selected', g === 'male');
  document.getElementById('gender-female').classList.toggle('selected', g === 'female');
}

function nextSetupStep(fromStep) {
  if (fromStep === 1) {
    const name = document.getElementById('inp-name').value.trim();
    const age  = parseInt(document.getElementById('inp-age').value);
    if (!name) { showToast('Please enter your name ♡', 'error'); return; }
    if (!age || age < 10 || age > 120) { showToast('Please enter a valid age', 'error'); return; }
    if (!setupData.gender) { showToast('Please select a gender', 'error'); return; }
    setupData.name = name;
    setupData.age  = age;
  }
  if (fromStep === 2) {
    const h = parseFloat(document.getElementById('inp-height').value);
    const w = parseFloat(document.getElementById('inp-weight').value);
    const g = parseFloat(document.getElementById('inp-goal-weight').value);
    if (!h || h < 100 || h > 250) { showToast('Enter height in cm (100–250)', 'error'); return; }
    if (!w || w < 30 || w > 300)  { showToast('Enter weight in kg (30–300)', 'error'); return; }
    if (!g || g < 30 || g > 300)  { showToast('Enter goal weight in kg', 'error'); return; }
    setupData.heightCm = h;
    setupData.weightKg = w;
    setupData.goalWeightKg = g;
  }
  if (fromStep === 3) {
    if (!setupData.activity) { showToast('Please choose an activity level', 'error'); return; }
  }
  goSetupStep(fromStep);
}

function goSetupStep(step) {
  setupStep = step;
  document.querySelectorAll('.setup-step').forEach((el, i) => {
    el.classList.toggle('active', i === step);
  });
  document.querySelectorAll('.step-dot').forEach((el, i) => {
    el.classList.remove('active', 'done');
    if (i === step) el.classList.add('active');
    else if (i < step) el.classList.add('done');
  });
}

function finishSetup() {
  if (!setupData.goal) { showToast('Choose your goal ♡', 'error'); return; }
  state.profile = { ...setupData };
  state.dailyGoal = calcGoal(state.profile);
  save();
  showView('dash');
  renderDash();
}

/* ─── Views ──────────────────────────────────────── */
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');

  const nav = document.getElementById('bottom-nav');
  nav.style.display = (name === 'setup') ? 'none' : 'flex';

  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.view === name);
  });
}

/* ─── Dashboard ──────────────────────────────────── */
function renderDash() {
  const log = todayLog();
  const eaten = log.reduce((s, e) => s + e.kcal, 0);
  const goal  = state.dailyGoal;
  const remain = Math.max(0, goal - eaten);

  // header date
  document.getElementById('dash-date').textContent = formatDate(today());

  // mascot
  const ms = getMascotState(eaten, goal);
  document.getElementById('dash-mascot').innerHTML = renderMascotSVG(ms, 70);
  document.getElementById('dash-mascot-msg').innerHTML = getMascotMsg(eaten, goal);

  // ring
  const pct = Math.min(1, eaten / goal);
  const CIRC = 2 * Math.PI * 44;
  const fill = document.getElementById('ring-fill');
  fill.style.strokeDasharray  = CIRC;
  fill.style.strokeDashoffset = CIRC * (1 - pct);
  // color
  fill.style.stroke = pct > 1.05 ? 'var(--pink-dd)' : pct > .85 ? 'var(--lav-d)' : 'var(--mint-d)';

  document.getElementById('ring-kcal').textContent = eaten;

  // stats
  document.getElementById('stat-goal').textContent   = goal;
  document.getElementById('stat-eaten').textContent  = eaten;
  document.getElementById('stat-remain').textContent = goal - eaten;

  // macros
  const protein = log.reduce((s,e) => s + (e.protein||0), 0);
  const carbs   = log.reduce((s,e) => s + (e.carbs||0), 0);
  const fat     = log.reduce((s,e) => s + (e.fat||0), 0);

  const goalP = Math.round(goal * 0.30 / 4);
  const goalC = Math.round(goal * 0.45 / 4);
  const goalF = Math.round(goal * 0.25 / 9);

  setMacroBar('protein', protein, goalP, 'g');
  setMacroBar('carbs',   carbs,   goalC, 'g');
  setMacroBar('fat',     fat,     goalF, 'g');

  // today's log
  renderTodayLog();

  // history strip
  renderHistoryStrip();
}

function setMacroBar(name, val, goal, unit) {
  document.getElementById(`macro-${name}-val`).textContent = `${Math.round(val)}${unit}`;
  document.getElementById(`macro-${name}-goal`).textContent = `${goal}${unit}`;
  const pct = Math.min(100, (val / goal) * 100);
  document.getElementById(`macro-${name}-fill`).style.width = pct + '%';
}

function renderTodayLog() {
  const log = todayLog();
  const el = document.getElementById('today-log');
  if (log.length === 0) {
    el.innerHTML = `<div class="meal-log-empty"><span class="empty-icon">🍽️</span>Nothing logged yet — tap <strong>+ Add Food</strong> to start!</div>`;
    return;
  }
  el.innerHTML = log.map((entry, i) => `
    <div class="meal-entry">
      <span class="meal-emoji">${entry.emoji || '🍴'}</span>
      <div class="meal-info">
        <div class="meal-name-text">${entry.name}</div>
        <div class="meal-macros-text">${entry.grams ? entry.grams + 'g · ' : ''}P ${Math.round(entry.protein||0)}g · C ${Math.round(entry.carbs||0)}g · F ${Math.round(entry.fat||0)}g · <em>${entry.mealType||'meal'}</em></div>
      </div>
      <div class="meal-kcal-badge">${Math.round(entry.kcal)} kcal</div>
      <button class="meal-delete" onclick="deleteEntry(${i})" title="Remove">✕</button>
    </div>
  `).join('');
}

function renderHistoryStrip() {
  const strip = document.getElementById('history-strip');
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }
  strip.innerHTML = days.map(d => {
    const isToday = d === today();
    const log = state.logs[d] || [];
    const eaten = log.reduce((s,e) => s+e.kcal, 0);
    let cls = isToday ? 'today' : '';
    if (!isToday && log.length > 0) cls = eaten <= state.dailyGoal ? 'logged' : 'over';
    const label = isToday ? '★' : (log.length > 0 ? '✓' : '');
    const dow = new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' });
    return `<div class="history-day">
      <div class="history-day-name">${dow}</div>
      <div class="history-day-bubble ${cls}">${label}</div>
    </div>`;
  }).join('');
}

function deleteEntry(idx) {
  todayLog().splice(idx, 1);
  save();
  renderDash();
  showToast('Entry removed', 'success');
}

/* ─── Add food modal ─────────────────────────────── */
let addFoodState = {
  mealType: 'breakfast',
  selectedFood: null,
};

function openAddModal() {
  document.getElementById('modal-add').classList.add('open');
  document.getElementById('modal-food-search').value = '';
  document.getElementById('modal-grams').value = '100';
  document.getElementById('modal-food-dropdown').classList.remove('open');
  document.getElementById('modal-food-dropdown').innerHTML = '';
  addFoodState.selectedFood = null;
  updateAddPreview();
}

function closeAddModal() {
  document.getElementById('modal-add').classList.remove('open');
}

function initAddModal() {
  document.getElementById('modal-add').addEventListener('click', e => {
    if (e.target === document.getElementById('modal-add')) closeAddModal();
  });

  document.getElementById('modal-food-search').addEventListener('input', e => {
    searchFoods(e.target.value);
  });

  document.getElementById('modal-grams').addEventListener('input', updateAddPreview);

  document.querySelectorAll('.modal-meal-tab').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('.modal-meal-tab').forEach(t => t.classList.remove('active'));
      el.classList.add('active');
      addFoodState.mealType = el.dataset.type;
    });
  });

  // custom entry toggle
  document.getElementById('btn-custom-entry').addEventListener('click', () => {
    const s = document.getElementById('custom-entry-section');
    s.style.display = s.style.display === 'none' ? 'block' : 'none';
  });

  document.getElementById('btn-add-custom').addEventListener('click', addCustomEntry);
  document.getElementById('btn-log-entry').addEventListener('click', logSelectedFood);
}

function searchFoods(query) {
  const dd = document.getElementById('modal-food-dropdown');
  if (!query || query.length < 2) { dd.classList.remove('open'); return; }
  const q = query.toLowerCase();
  const matches = FOODS.filter(f => f.name.toLowerCase().includes(q)).slice(0, 8);

  // also check saved meals
  const mealMatches = state.customMeals.filter(m => m.name.toLowerCase().includes(q)).slice(0, 4);

  if (!matches.length && !mealMatches.length) { dd.classList.remove('open'); return; }

  dd.innerHTML = [
    ...matches.map(f => `
      <div class="food-option" onclick="selectFood(${FOODS.indexOf(f)}, 'db')">
        <span>${f.emoji} ${f.name}</span>
        <span class="food-option-kcal">${f.kcalPer100} kcal/100g</span>
      </div>`),
    ...mealMatches.map(m => `
      <div class="food-option" onclick="selectMealAsFood('${m.id}')">
        <span>${m.emoji || '🍱'} ${m.name} <small style="color:var(--lav-d)">(saved meal)</small></span>
        <span class="food-option-kcal">${m.kcal} kcal</span>
      </div>`),
  ].join('');
  dd.classList.add('open');
}

function selectFood(idx, src) {
  const f = FOODS[idx];
  addFoodState.selectedFood = { ...f, src: 'db' };
  document.getElementById('modal-food-search').value = f.emoji + ' ' + f.name;
  document.getElementById('modal-food-dropdown').classList.remove('open');
  updateAddPreview();
}

function selectMealAsFood(id) {
  const m = state.customMeals.find(m => m.id === id);
  if (!m) return;
  addFoodState.selectedFood = { name: m.name, emoji: m.emoji || '🍱', src: 'meal', mealRef: m };
  document.getElementById('modal-food-search').value = (m.emoji || '🍱') + ' ' + m.name;
  document.getElementById('modal-food-dropdown').classList.remove('open');
  updateAddPreview();
}

function updateAddPreview() {
  const grams = parseFloat(document.getElementById('modal-grams').value) || 100;
  const f = addFoodState.selectedFood;
  const preview = document.getElementById('add-preview');
  if (!f) { preview.textContent = 'Select a food above to see calories'; return; }
  if (f.src === 'meal') {
    const m = f.mealRef;
    preview.innerHTML = `<strong>${m.kcal} kcal</strong> · P ${m.protein}g · C ${m.carbs}g · F ${m.fat}g`;
  } else {
    const mult = grams / 100;
    const kcal = Math.round(f.kcalPer100 * mult);
    preview.innerHTML = `<strong>${kcal} kcal</strong> · P ${Math.round(f.protein*mult)}g · C ${Math.round(f.carbs*mult)}g · F ${Math.round(f.fat*mult)}g`;
  }
}

function logSelectedFood() {
  const f = addFoodState.selectedFood;
  if (!f) { showToast('Pick a food first ♡', 'error'); return; }
  const grams = parseFloat(document.getElementById('modal-grams').value) || 100;

  let entry;
  if (f.src === 'meal') {
    const m = f.mealRef;
    entry = { id: uid(), name: m.name, emoji: m.emoji || '🍱', mealType: addFoodState.mealType,
      kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, grams: null };
  } else {
    const mult = grams / 100;
    entry = { id: uid(), name: f.name, emoji: f.emoji, mealType: addFoodState.mealType,
      kcal: Math.round(f.kcalPer100 * mult), protein: +(f.protein*mult).toFixed(1),
      carbs: +(f.carbs*mult).toFixed(1), fat: +(f.fat*mult).toFixed(1), grams };
  }

  todayLog().push(entry);
  save();
  closeAddModal();
  renderDash();
  showToast(`${entry.emoji} ${entry.name} logged! ♡`, 'success');
}

function addCustomEntry() {
  const name  = document.getElementById('custom-name').value.trim();
  const kcal  = parseFloat(document.getElementById('custom-kcal').value);
  const prot  = parseFloat(document.getElementById('custom-protein').value) || 0;
  const carbs = parseFloat(document.getElementById('custom-carbs').value) || 0;
  const fat   = parseFloat(document.getElementById('custom-fat').value) || 0;
  const grams = parseFloat(document.getElementById('custom-grams').value) || null;
  if (!name) { showToast('Enter a food name', 'error'); return; }
  if (!kcal || kcal < 0) { showToast('Enter calories', 'error'); return; }

  const entry = { id: uid(), name, emoji: '🍴', mealType: addFoodState.mealType, kcal, protein: prot, carbs, fat, grams };
  todayLog().push(entry);
  save();
  closeAddModal();
  renderDash();
  showToast(`${name} logged! ♡`, 'success');
}

/* ─── Meals Builder ──────────────────────────────── */
let mealBuilderIngredients = [];
let mealBuilderSearch = '';

function initMealsView() {
  document.getElementById('mb-search').addEventListener('input', e => {
    searchForIngredient(e.target.value);
  });
  document.getElementById('mb-grams').addEventListener('input', updateMealPreview);
  document.getElementById('btn-add-ingredient').addEventListener('click', addIngredient);
  document.getElementById('btn-save-meal').addEventListener('click', saveMeal);
}

function searchForIngredient(q) {
  const dd = document.getElementById('mb-dropdown');
  if (!q || q.length < 2) { dd.classList.remove('open'); return; }
  const matches = FOODS.filter(f => f.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  if (!matches.length) { dd.classList.remove('open'); return; }
  dd.innerHTML = matches.map(f => `
    <div class="food-option" onclick="selectIngredient(${FOODS.indexOf(f)})">
      <span>${f.emoji} ${f.name}</span>
      <span class="food-option-kcal">${f.kcalPer100} kcal/100g</span>
    </div>`).join('');
  dd.classList.add('open');
}

let selectedIngredient = null;

function selectIngredient(idx) {
  selectedIngredient = FOODS[idx];
  document.getElementById('mb-search').value = selectedIngredient.emoji + ' ' + selectedIngredient.name;
  document.getElementById('mb-dropdown').classList.remove('open');
  updateMealPreview();
}

function updateMealPreview() {
  if (!selectedIngredient) return;
  const g = parseFloat(document.getElementById('mb-grams').value) || 100;
  const mult = g / 100;
  document.getElementById('mb-preview').innerHTML =
    `${Math.round(selectedIngredient.kcalPer100 * mult)} kcal · P${Math.round(selectedIngredient.protein*mult)}g · C${Math.round(selectedIngredient.carbs*mult)}g · F${Math.round(selectedIngredient.fat*mult)}g`;
}

function addIngredient() {
  if (!selectedIngredient) { showToast('Search and pick a food first', 'error'); return; }
  const g = parseFloat(document.getElementById('mb-grams').value) || 100;
  const mult = g / 100;
  mealBuilderIngredients.push({
    name: selectedIngredient.name,
    emoji: selectedIngredient.emoji,
    grams: g,
    kcal: Math.round(selectedIngredient.kcalPer100 * mult),
    protein: +(selectedIngredient.protein*mult).toFixed(1),
    carbs: +(selectedIngredient.carbs*mult).toFixed(1),
    fat: +(selectedIngredient.fat*mult).toFixed(1),
  });
  selectedIngredient = null;
  document.getElementById('mb-search').value = '';
  document.getElementById('mb-grams').value = '100';
  document.getElementById('mb-preview').textContent = '';
  renderIngredientList();
}

function renderIngredientList() {
  const el = document.getElementById('ingredient-list');
  const total = mealBuilderIngredients.reduce((s,i) => ({
    kcal: s.kcal + i.kcal, protein: s.protein + i.protein,
    carbs: s.carbs + i.carbs, fat: s.fat + i.fat,
  }), { kcal:0, protein:0, carbs:0, fat:0 });

  el.innerHTML = mealBuilderIngredients.map((ing, i) => `
    <div class="ingredient-item">
      <span>${ing.emoji}</span>
      <span class="ingredient-name">${ing.name} (${ing.grams}g)</span>
      <span class="ingredient-kcal">${ing.kcal} kcal</span>
      <button class="ingredient-remove" onclick="removeIngredient(${i})">✕</button>
    </div>`).join('');

  document.getElementById('meal-total').innerHTML =
    `<span>Total</span><span class="meal-total-kcal">${total.kcal} kcal · P${Math.round(total.protein)}g · C${Math.round(total.carbs)}g · F${Math.round(total.fat)}g</span>`;
}

function removeIngredient(i) {
  mealBuilderIngredients.splice(i, 1);
  renderIngredientList();
}

function saveMeal() {
  const name = document.getElementById('meal-name').value.trim();
  if (!name) { showToast('Give your meal a name ♡', 'error'); return; }
  if (!mealBuilderIngredients.length) { showToast('Add at least one ingredient', 'error'); return; }

  const total = mealBuilderIngredients.reduce((s,i) => ({
    kcal: s.kcal + i.kcal, protein: s.protein + i.protein,
    carbs: s.carbs + i.carbs, fat: s.fat + i.fat,
  }), { kcal:0, protein:0, carbs:0, fat:0 });

  const meal = {
    id: uid(),
    name,
    emoji: document.getElementById('meal-emoji').value || '🍱',
    ingredients: [...mealBuilderIngredients],
    kcal: total.kcal,
    protein: +total.protein.toFixed(1),
    carbs: +total.carbs.toFixed(1),
    fat: +total.fat.toFixed(1),
  };
  state.customMeals.push(meal);
  save();
  mealBuilderIngredients = [];
  document.getElementById('meal-name').value = '';
  document.getElementById('meal-emoji').value = '🍱';
  renderIngredientList();
  renderSavedMeals();
  showToast(`${meal.emoji} ${meal.name} saved! ♡`, 'success');
}

function renderSavedMeals() {
  const el = document.getElementById('saved-meals-list');
  if (!state.customMeals.length) {
    el.innerHTML = `<div class="meal-log-empty"><span class="empty-icon">📋</span>No saved meals yet — build one above!</div>`;
    return;
  }
  el.innerHTML = state.customMeals.map(m => `
    <div class="saved-meal-card">
      <div class="saved-meal-header">
        <span class="saved-meal-name">${m.emoji || '🍱'} ${m.name}</span>
        <span class="saved-meal-kcal">${m.kcal} kcal</span>
      </div>
      <div class="saved-meal-details">P ${m.protein}g · C ${m.carbs}g · F ${m.fat}g · ${m.ingredients.length} ingredient${m.ingredients.length !== 1 ? 's' : ''}</div>
      <div style="display:flex;gap:.5rem">
        <button class="btn-log-meal" onclick="logSavedMeal('${m.id}')">+ Log today</button>
        <button class="btn-delete-meal" onclick="deleteSavedMeal('${m.id}')">Delete</button>
      </div>
    </div>`).join('');
}

function logSavedMeal(id) {
  const m = state.customMeals.find(m => m.id === id);
  if (!m) return;
  const entry = { id: uid(), name: m.name, emoji: m.emoji || '🍱', mealType: 'meal',
    kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, grams: null };
  todayLog().push(entry);
  save();
  renderDash();
  showToast(`${m.emoji} ${m.name} logged! ♡`, 'success');
}

function deleteSavedMeal(id) {
  state.customMeals = state.customMeals.filter(m => m.id !== id);
  save();
  renderSavedMeals();
}

/* ─── Profile view ───────────────────────────────── */
function renderProfile() {
  const p = state.profile;
  if (!p) return;
  document.getElementById('profile-mascot').innerHTML = renderMascotSVG('happy', 80);
  document.getElementById('profile-name').textContent = p.name + ' ♡';

  const bmi = (p.weightKg / ((p.heightCm/100)**2)).toFixed(1);
  document.getElementById('profile-bmi').textContent = bmi;
  document.getElementById('profile-tdee').textContent = calcTDEE(p);
  document.getElementById('profile-goal-kcal').textContent = state.dailyGoal;
  document.getElementById('profile-goal-wt').textContent = p.goalWeightKg + ' kg';

  const rows = [
    ['Age', p.age + ' years'],
    ['Gender', p.gender === 'male' ? 'Male' : 'Female'],
    ['Height', p.heightCm + ' cm'],
    ['Weight', p.weightKg + ' kg'],
    ['Activity', { sedentary:'Sedentary', light:'Lightly active', moderate:'Moderately active', active:'Very active', very:'Extra active' }[p.activity]],
    ['Goal', { lose:'Lose weight', maintain:'Maintain', gain:'Gain muscle' }[p.goal]],
  ];
  document.getElementById('profile-settings-rows').innerHTML = rows.map(([k,v]) =>
    `<div class="settings-row"><span>${k}</span><span class="settings-val">${v}</span></div>`).join('');
}

/* ─── Toast ──────────────────────────────────────── */
function showToast(msg, type = '') {
  const tc = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  tc.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

/* ─── Utils ──────────────────────────────────────── */
function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/* ─── Boot ───────────────────────────────────────── */
function boot() {
  load();
  initSetup();
  initAddModal();
  initMealsView();

  // nav
  document.querySelectorAll('.nav-item').forEach(el => {
    el.addEventListener('click', () => {
      const v = el.dataset.view;
      showView(v);
      if (v === 'dash')    renderDash();
      if (v === 'meals')   { renderSavedMeals(); renderIngredientList(); }
      if (v === 'profile') renderProfile();
    });
  });

  document.getElementById('btn-open-add').addEventListener('click', openAddModal);
  document.getElementById('btn-open-add-2').addEventListener('click', openAddModal);

  document.getElementById('btn-reset').addEventListener('click', () => {
    if (confirm('Reset all data? This cannot be undone.')) {
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    }
  });

  if (state.profile) {
    showView('dash');
    renderDash();
  } else {
    showView('setup');
    goSetupStep(0);
  }
}

document.addEventListener('DOMContentLoaded', boot);
