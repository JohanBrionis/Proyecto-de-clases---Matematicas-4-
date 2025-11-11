
const STARTING_BALANCE = 50000;
const HOUSE_EDGE = 0.03; // 3% ventaja de la casa (ajustable)

const balanceDisplay = document.getElementById('balanceDisplay');
const betInput = document.getElementById('betInput');
const minesInput = document.getElementById('minesInput');
const gridSelect = document.getElementById('gridSelect');
const startBtn = document.getElementById('startBtn');
const cashoutBtn = document.getElementById('cashoutBtn');
const resetBalanceBtn = document.getElementById('resetBalanceBtn');
const saveBtn = document.getElementById('saveBtn');
const clearBoardBtn = document.getElementById('clearBoardBtn');
const boardEl = document.getElementById('board');
const statusText = document.getElementById('statusText');
const multiplierEl = document.getElementById('multiplier');
const winDisplay = document.getElementById('winDisplay');
const apuestaBadge = document.getElementById('apuestaBadge');
const mathParams = document.getElementById('params');
const liveValues = document.getElementById('liveValues');

const quickBtns = document.querySelectorAll('[data-mines]');

let balance = parseInt(localStorage.getItem('mines_balance')) || STARTING_BALANCE;
let playing = false;
let animating = false;
let cells = [];            // elementos DOM de casillas
let minePositions = [];    // índices de minas
let revealedCount = 0;
let betAmount = 0;
let currentMultiplier = 1.00;
let currentWin = 0;
let totalCells = 0;

/* ---------- UTIL ---------- */
function fmtCOP(n){ return `$${Number(n).toLocaleString('es-CO')} COP`; }
function updateBalanceUI(){ balanceDisplay.textContent = fmtCOP(balance); }
function setStatus(txt, color){ statusText.textContent = txt; if(color) statusText.style.color = color; else statusText.style.color = 'var(--muted)'; }
function saveBalance(){ localStorage.setItem('mines_balance', String(balance)); }

/* ---------- RENDER TABLERO ---------- */
function renderBoard(){
  const size = Number(gridSelect.value);
  totalCells = size * size;
  boardEl.innerHTML = '';
  boardEl.style.gridTemplateColumns = `repeat(${size}, 56px)`;
  cells = [];
  for(let i=0;i<totalCells;i++){
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.index = i;
    cell.addEventListener('click', ()=> clickCell(i));
    boardEl.appendChild(cell);
    cells.push(cell);
  }
}

/* ---------- INICIO DE PARTIDA ---------- */
function startGame(){
  if(playing || animating) return;
  betAmount = Math.max(0, Math.floor(Number(betInput.value)));
  const mines = Math.max(1, Math.min(20, Math.floor(Number(minesInput.value))));
  const size = Number(gridSelect.value);
  totalCells = size * size;

  if(!betAmount || betAmount <= 0){ alert('Ingresa una apuesta válida.'); return; }
  if(betAmount > balance){ alert('Saldo insuficiente.'); return; }

  // descontar apuesta inmediatamente
  balance -= betAmount; saveBalance(); updateBalanceUI();

  // inicializar estado
  playing = true; revealedCount = 0; currentMultiplier = 1.00; currentWin = 0; minePositions = [];

  // generar minas (índices aleatorios únicos)
  while(minePositions.length < mines){
    const pos = Math.floor(Math.random() * totalCells);
    if(!minePositions.includes(pos)) minePositions.push(pos);
  }

  // UI
  setStatus('Jugando — selecciona casillas', 'var(--accent)');
  multiplierEl.textContent = 'x1.00';
  winDisplay.textContent = fmtCOP(0);
  apuestaBadge.textContent = fmtCOP(betAmount);
  startBtn.disabled = true;
  cashoutBtn.disabled = false;
  renderBoard();
  updateMathPanel();
}

/* ---------- CLIC EN CASILLA ---------- */
function clickCell(i){
  if(!playing || animating) return;
  const cell = cells[i];
  if(!cell || cell.classList.contains('revealed')) return;

  // si es mina -> pierdes
  if(minePositions.includes(i)){
    cell.classList.add('revealed','mine');
    cell.textContent = '💣';
    loseRound();
    return;
  }

  // casilla segura
  revealedCount++;
  cell.classList.add('revealed','gem');
  cell.textContent = '💎';
  recalcMultiplier(); // recalcula probabilidades y multiplicador
  updateMathPanel();
}

/* ---------- RECALCULO: Probabilidades exactas y multiplicador ---------- */
function prob_survive_exact(k, N, M){
  // P(sobrevivir k) = product_{j=0}^{k-1} (N - M - j) / (N - j)
  if(k === 0) return 1;
  let p = 1;
  for(let j=0;j<k;j++){
    p *= ( (N - M - j) / (N - j) );
  }
  return p;
}

function prob_next_mine_given_k(k, N, M){
  // Q = M / (N - k)
  return M / (N - k);
}

function approx_continuous_P(k, N, M){
  // P(k) approx (N-k)^M / N^M  -> equivalently exp(-∫ M/(N-x) dx) = ((N-k)/N)^M
  return Math.pow((N - k) / N, M);
}

function approx_exponential_P(k, N, M){
  // P(k) approx exp(-k * M / N)
  return Math.exp(-k * M / N);
}

function recalcMultiplier(){
  const mines = Math.max(1, Math.min(20, Math.floor(Number(minesInput.value))));
  const N = totalCells;
  const M = mines;
  const k = revealedCount;

  const p_exact = prob_survive_exact(k, N, M);
  let fair = (p_exact > 0) ? (1 / p_exact) : Infinity;
  let payout = fair * (1 - HOUSE_EDGE);
  if(!isFinite(payout)) payout = 1.0;
  const CAP = 10000;
  currentMultiplier = Math.min(Math.max(1.00, payout), CAP);
  // redondear a 2 decimales para mostrar
  currentMultiplier = Math.round(currentMultiplier * 100) / 100;
  currentWin = Math.floor(betAmount * currentMultiplier);
  multiplierEl.textContent = `x${currentMultiplier.toFixed(2)}`;
  winDisplay.textContent = fmtCOP(currentWin);
}

/* ---------- RETIRAR (cashout) ---------- */
function cashout(){
  if(!playing || animating) return;
  playing = false;
  animating = true;
  setStatus('Retirando... mostrando minas', 'var(--accent)');
  revealMinesAnimation(true, ()=> {
    balance += currentWin; saveBalance(); updateBalanceUI();
    setStatus('Has retirado — minas mostradas', 'var(--accent-strong)');
    startBtn.disabled = false; cashoutBtn.disabled = true; apuestaBadge.textContent = fmtCOP(0);
    animating = false;
    updateMathPanel();
  });
}

/* ---------- PERDER RONDA ---------- */
function loseRound(){
  if(animating) return;
  playing = false; animating = true;
  setStatus('💣 ¡Has perdido! Mostrando minas...', 'var(--danger)');
  revealMinesAnimation(false, ()=> {
    setStatus('Esperando apuesta', null);
    startBtn.disabled = false; cashoutBtn.disabled = true; apuestaBadge.textContent = fmtCOP(0);
    animating = false;
    updateMathPanel();
  });
}

/* ---------- ANIMACIÓN mostrar minas y reset parcial ---------- */
function revealMinesAnimation(cashedOut, onFinish){
  minePositions.forEach(idx => {
    const c = cells[idx];
    if(c && !c.classList.contains('revealed')){ c.classList.add('revealed','mine'); c.textContent = '💣'; }
  });
  const delay = cashedOut ? 2500 : 2000;
  startBtn.disabled = true;
  setTimeout(()=> {
    renderBoard();
    multiplierEl.textContent = 'x1.00';
    winDisplay.textContent = fmtCOP(0);
    if(typeof onFinish === 'function') onFinish();
  }, delay);
}

/* ---------- UTIL: limpiar tablero ---------- */
function clearBoard(){
  if(playing){
    if(!confirm('Hay una partida en curso. Reiniciar tablero hará que pierdas la apuesta. ¿Continuar?')) return;
    playing = false;
    // no devolver apuesta (coherente con tu lógica original)
  }
  renderBoard();
  setStatus('Tablero reiniciado', null);
  startBtn.disabled = false; cashoutBtn.disabled = true; multiplierEl.textContent = 'x1.00'; winDisplay.textContent = fmtCOP(0); apuestaBadge.textContent = fmtCOP(0);
  updateMathPanel();
}

/* ---------- RESET SALDO ---------- */
function resetBalance(){
  if(!confirm('¿Reiniciar saldo a $50,000 COP?')) return;
  balance = STARTING_BALANCE; saveBalance(); updateBalanceUI(); setStatus('Saldo reiniciado', null);
  updateMathPanel();
}

function updateMathPanel() {
  const N = totalCells || (Number(gridSelect.value) ** 2);
  const M = Math.max(1, Math.min(20, Math.floor(Number(minesInput.value))));
  const k = revealedCount;
  const p_exact = prob_survive_exact(k, N, M);
  const p_next = (k < N) ? prob_next_mine_given_k(k, N, M) : 1;
  const approx1 = approx_continuous_P(k, N, M);
  const approx2 = approx_exponential_P(k, N, M);
  const fair_payout = (p_exact > 0) ? (1 / p_exact) : Infinity;
  const payout_with_edge = isFinite(fair_payout) ? (fair_payout * (1 - HOUSE_EDGE)) : Infinity;
  const dPdk = -(M / (N - k)) * p_exact;

  // helper para porcentaje (solo si está entre 0 y 1)
  const fmt = (v) => isFinite(v) ? (v < 1 && v > 0 ? `${v.toExponential(6)} (${(v*100).toFixed(2)}%)` : v.toFixed(6)) : '∞';

  mathParams.innerHTML = `
    <div class="caption">N (casillas totales) = <strong>${N}</strong> &nbsp;&nbsp;
    M (minas) = <strong>${M}</strong> &nbsp;&nbsp;
    k (seleccionadas seguras) = <strong>${k}</strong></div>
  `;

  liveValues.innerHTML = `
  <div class="value-box" title="Probabilidad acumulada de sobrevivir hasta ahora sin explotar minas">
    <div class="caption">P(sobrevivir k)</div>
    <div style="font-weight:800">${(p_exact).toExponential ? p_exact.toExponential(6) : p_exact} (${(p_exact*100).toFixed(2)}%)</div>
  </div>
  <div class="value-box" title="Probabilidad de que la siguiente celda tenga mina (condicional)">
    <div class="caption">Prob. siguiente mina (condicional)</div>
    <div style="font-weight:800">${(p_next).toFixed(6)} (${(p_next*100).toFixed(2)}%)</div>
  </div>
  <div class="value-box" title="Multiplicador justo sin ventaja de la casa">
    <div class="caption">Multiplicador justo (1/P)</div>
    <div style="font-weight:800">${isFinite(fair_payout) ? fair_payout.toFixed(4) : '∞'}</div>
  </div>
  <div class="value-box" title="Multiplicador real considerando la ventaja de la casa">
    <div class="caption">Payout con house-edge</div>
    <div style="font-weight:800">${isFinite(payout_with_edge) ? payout_with_edge.toFixed(4) : '∞'}</div>
  </div>
  <div class="value-box" title="Aproximación rápida: ((N-k)/N)^M">
    <div class="caption">Aproximación ((N-k)/N)^M</div>
    <div style="font-weight:800">${approx1.toExponential ? approx1.toExponential(6) : approx1} (${(approx1*100).toFixed(2)}%)</div>
  </div>
  <div class="value-box" title="Aproximación usando función exponencial: exp(-k M / N)">
    <div class="caption">Aproximación exp(-k M / N)</div>
    <div style="font-weight:800">${approx2.toExponential ? approx2.toExponential(6) : approx2} (${(approx2*100).toFixed(2)}%)</div>
  </div>
  <div class="value-box" title="Derivada aproximada: cambio en probabilidad al abrir una celda más">
    <div class="caption">Derivada aproximada dP/dk</div>
    <div style="font-weight:800">${(- (M/(N-k))*p_exact).toExponential ? (- (M/(N-k))*p_exact).toExponential(6) : (- (M/(N-k))*p_exact)}</div>
  </div>
`;


  recalcMultiplier();
}


/* ---------- EVENTOS ---------- */
startBtn.addEventListener('click', startGame);
cashoutBtn.addEventListener('click', cashout);
resetBalanceBtn.addEventListener('click', resetBalance);
saveBtn.addEventListener('click', ()=> { saveBalance(); setStatus('Saldo guardado', null); });
clearBoardBtn.addEventListener('click', clearBoard);
quickBtns.forEach(b => b.addEventListener('click', ()=> { minesInput.value = b.dataset.mines; }));

document.getElementById('minesInput').addEventListener('change', ()=> {
  const v = Number(minesInput.value); if(v < 1) minesInput.value = 1; if(v > 20) minesInput.value = 20;
  updateMathPanel();
});
gridSelect.addEventListener('change', ()=> { renderBoard(); updateMathPanel(); });

/* keyboard quick reset */
document.addEventListener('keydown', (e)=>{ if(e.key === 'r') clearBoard(); });

/* init UI */
updateBalanceUI(); renderBoard(); setStatus('Esperando apuesta'); updateMathPanel();

