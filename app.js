const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const defaultState = {
  income: [], expenses: [], services: [], cards: [], loans: [], savings: [], history: [],
  settings: { theme: 'dark', currency: 'MXN', language: 'es' }
};
const state = JSON.parse(localStorage.getItem('finanzasPro') || 'null') || defaultState;
state.cards ||= [];
let chart;

function save(){ localStorage.setItem('finanzasPro', JSON.stringify(state)); render(); bindNav(); }
function locale(){ return state.settings.language === 'es' ? 'es-MX' : 'en-US'; }
function money(n){ return new Intl.NumberFormat(locale(), { style:'currency', currency: state.settings.currency }).format(Number(n||0)); }
function nowDate(){ return new Date().toLocaleDateString(locale()); }
function addHistory(label, amount){ state.history.push({ label, amount, date:new Date().toLocaleString(locale()) }); if(state.history.length>300) state.history.shift(); }
function applyTheme(){ document.documentElement.setAttribute('data-theme', state.settings.theme || 'dark'); }
function view(name){ $$('.view').forEach(v=>v.classList.remove('active')); const el = $('#'+name); if(el) el.classList.add('active'); $('#drawer').classList.remove('open'); }
function bindNav(){ $$('[data-nav]').forEach(el => el.onclick = () => view(el.dataset.nav)); }
function itemHTML(label, amount, extra='', buttons=''){ return `<div class="item"><div><strong>${label}</strong><small>${extra}</small></div><div><strong>${money(amount)}</strong><div class="item-actions">${buttons}</div></div></div>`; }
function calcCardMonthlyDue(card){ return (card.expenses || []).reduce((sum, e) => { if(e.type === 'fixed' && !e.paid){ return sum + e.amount; } if(e.type === 'domiciled'){ return sum + e.amount; } if(e.type === 'installment' && e.remainingMonths > 0){ return sum + e.monthlyInstallment; } return sum; }, 0); }
function calcCardAvailable(card){ const used = (card.expenses || []).reduce((sum, e) => { if(e.type === 'installment' && e.remainingMonths > 0){ return sum + e.remainingBalance; } if(e.type === 'domiciled' || (e.type === 'fixed' && !e.paid)){ return sum + e.amount; } return sum; }, 0); return card.limit - used; }
function generateAmortization(amount, rate, months, rateType){ let balance = Number(amount); const monthlyRate = rateType === 'annual' ? (rate / 100 / 12) : (rate / 100); const payment = monthlyRate === 0 ? balance / months : balance * (monthlyRate / (1 - Math.pow(1 + monthlyRate, -months))); const rows = []; for(let m=1; m<=months; m++){ const interest = +(balance * monthlyRate).toFixed(2); const principal = +(payment - interest).toFixed(2); balance = +(Math.max(0, balance - principal)).toFixed(2); rows.push({ month:m, payment:+payment.toFixed(2), interest, principal, balance }); } return rows; }
function loanPendingAmount(loan){ return (loan.amortization || []).filter(r => !r.paid).reduce((a,b)=>a+b.payment,0); }
function totals(){
  const income = state.income.reduce((a,b)=>a + Number(b.amount), 0);
  const misc = state.expenses.reduce((a,b)=>a + Number(b.amount), 0);
  const paidServices = state.services.filter(x=>x.paid).reduce((a,b)=>a + Number(b.amount), 0);
  const scheduledServices = state.services.reduce((a,b)=>a + Number(b.amount), 0);
  const paidLoans = state.loans.reduce((sum, loan) => sum + (loan.amortization || []).filter(r=>r.paid).reduce((a,b)=>a+b.payment,0), 0);
  const scheduledLoans = state.loans.reduce((sum, loan) => sum + ((loan.amortization||[]).find(r=>!r.paid)?.payment || 0), 0);
  const cardsPaid = state.cards.filter(c=>c.paidThisMonth).reduce((a,b)=>a + calcCardMonthlyDue(b), 0);
  const cardsScheduled = state.cards.reduce((a,b)=>a + calcCardMonthlyDue(b), 0);
  const savings = state.savings.reduce((a,b)=>a + Number(b.balance), 0);
  const spent = misc + paidServices + paidLoans + cardsPaid;
  return { income, misc, paidServices, scheduledServices, paidLoans, scheduledLoans, cardsPaid, cardsScheduled, savings, spent, scheduled: scheduledServices + scheduledLoans + cardsScheduled, pending: (scheduledServices + scheduledLoans + cardsScheduled) - (paidServices + paidLoans + cardsPaid), balance: income - spent + savings };
}
function renderChart(){ const ctx = $('#expenseChart'); if(!ctx) return; const data = [ state.expenses.reduce((a,b)=>a+Number(b.amount),0), state.services.filter(x=>x.paid).reduce((a,b)=>a+Number(b.amount),0), state.cards.reduce((a,b)=>a+calcCardMonthlyDue(b),0), state.loans.reduce((a,b)=>a + ((b.amortization||[]).find(r=>!r.paid)?.payment || 0),0) ]; if(chart) chart.destroy(); chart = new Chart(ctx,{ type:'doughnut', data:{ labels:['Diversos','Servicios pagados','Tarjetas','Créditos'], datasets:[{ data, backgroundColor:['#ef4444','#f59e0b','#3b82f6','#8b5cf6'] }]}, options:{ plugins:{ legend:{ position:'bottom' } } } }); }
function renderIncome(){ $('#incomeList').innerHTML = state.income.length ? state.income.map((x,i)=>itemHTML(x.title, x.amount, x.date, `<button class="secondary" data-del="income-${i}">Eliminar</button>`)).join('') : '<div class="empty">Sin ingresos registrados</div>'; }
function renderExpenses(){ $('#miscExpenseList').innerHTML = state.expenses.length ? state.expenses.map((x,i)=>itemHTML(x.title, x.amount, x.date, `<button class="secondary" data-del="expense-${i}">Eliminar</button>`)).join('') : '<div class="empty">Sin gastos diversos</div>'; $('#serviceList').innerHTML = state.services.length ? state.services.map((x,i)=>itemHTML(x.type, x.amount, x.paid ? 'Pagado' : 'Pendiente', `<button class="${x.paid?'primary':'danger'}" data-pay="service-${i}">${x.paid?'Pagado':'Pagar'}</button><button class="secondary" data-del="service-${i}">Eliminar</button>`)).join('') : '<div class="empty">Sin servicios registrados</div>'; }
function renderCards(){ $('#cardList').innerHTML = state.cards.length ? state.cards.map((c,i)=>{ const monthlyDue = calcCardMonthlyDue(c); const available = calcCardAvailable(c); const expenses = (c.expenses||[]).map((e,idx)=>`<tr><td>${e.name}</td><td>${e.type}</td><td>${money(e.type==='installment'?e.monthlyInstallment:e.amount)}</td><td>${e.type==='installment' ? `${e.paidMonths}/${e.totalMonths}` : (e.paid?'Pagado':'Pendiente')}</td><td><button class="secondary" data-card-exp-del="${i}-${idx}">Eliminar</button></td></tr>`).join('') || '<tr><td colspan="5">Sin gastos</td></tr>'; return `<div class="loan-card card-credit"><div class="card-visual" style="background:linear-gradient(135deg, ${c.color}, #0f172a)"><div><strong>${c.name}</strong><small>Corte: ${c.cutoffDay} | Pago: ${c.dueDay}</small></div><div><small>Disponible</small><strong>${money(available)}</strong></div></div><div class="loan-summary"><div>Saldo a pagar del mes: <strong>${money(monthlyDue)}</strong></div><div>Límite total: <strong>${money(c.limit)}</strong></div></div><form class="form-grid" data-card-form="${i}"><input name="name" placeholder="Nombre del gasto" required><input name="amount" type="number" step="0.01" placeholder="Monto" required><select name="type"><option value="fixed">Gasto fijo</option><option value="domiciled">Domiciliado</option><option value="installment">Meses sin intereses</option></select><input name="months" type="number" min="1" placeholder="Meses MSI (solo MSI)"><button class="primary" type="submit">Agregar gasto</button></form><div class="card-actions"><button class="${c.paidThisMonth?'primary':'danger'}" data-pay="card-${i}">${c.paidThisMonth?'Tarjeta pagada':'Pagar tarjeta'}</button><button class="secondary" data-del="card-${i}">Eliminar tarjeta</button></div><div class="amort-table-wrap"><table><thead><tr><th>Concepto</th><th>Tipo</th><th>Cargo actual</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${expenses}</tbody></table></div></div>`; }).join('') : '<div class="empty">Aún no has creado tarjetas de crédito</div>'; }
function renderLoans(){ $('#loanList').innerHTML = state.loans.length ? state.loans.map((loan,i)=>{ const nextDue = (loan.amortization||[]).find(r=>!r.paid); const paidTotal = (loan.amortization||[]).filter(r=>r.paid).reduce((a,b)=>a+b.payment,0); const paidCapital = (loan.amortization||[]).filter(r=>r.paid).reduce((a,b)=>a+b.principal,0); const paidInterest = (loan.amortization||[]).filter(r=>r.paid).reduce((a,b)=>a+b.interest,0); const rows = (loan.amortization||[]).map((r,ri)=>`<tr><td>${r.month}</td><td>${money(r.payment)}</td><td>${money(r.principal)}</td><td>${money(r.interest)}</td><td>${money(r.balance)}</td><td>${r.paid?'Pagado':'Pendiente'}</td><td>${!r.paid?`<button class="primary" data-loan-row-pay="${i}-${ri}">Pagar</button>`:'—'}</td></tr>`).join(''); return `<div class="loan-card"><h3>${loan.name}</h3><div class="loan-meta"><span class="chip">${loan.rate}% ${loan.rateType === 'monthly' ? 'mensual' : 'anual'}</span><span class="chip">${loan.months} meses</span></div><div class="loan-summary"><div>Total pagado: <strong>${money(paidTotal)}</strong></div><div>Capital pagado: <strong>${money(paidCapital)}</strong></div><div>Interés pagado: <strong>${money(paidInterest)}</strong></div><div>Pendiente: <strong>${money(loanPendingAmount(loan))}</strong></div><div>Próximo pago: <strong>${nextDue ? money(nextDue.payment) : 'Liquidado'}</strong></div></div><div class="loan-actions"><button class="${nextDue?'danger':'primary'}" ${nextDue?`data-pay="loan-${i}"`:''}>${nextDue?'Pagar mensualidad':'Liquidado'}</button><button class="secondary" data-del="loan-${i}">Eliminar</button></div><div class="amort-table-wrap"><table><thead><tr><th>Mes</th><th>Pago</th><th>Capital</th><th>Interés</th><th>Saldo</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${rows}</tbody></table></div></div>`; }).join('') : '<div class="empty">Sin préstamos o créditos</div>'; }
function renderSavings(){ $('#savingList').innerHTML = state.savings.length ? state.savings.map((x,i)=>itemHTML(x.name, x.balance, `Aportación: ${money(x.contribution)}`, `<button class="secondary" data-del="saving-${i}">Eliminar</button>`)).join('') : '<div class="empty">Sin cuentas de ahorro o inversión</div>'; }
function renderHistory(){ $('#historyList').innerHTML = state.history.length ? state.history.slice().reverse().map(x=>itemHTML(x.label, x.amount, x.date)).join('') : '<div class="empty">Sin historial</div>'; }
function render(){ applyTheme(); const t = totals(); $('#balanceBox').textContent = money(t.balance); $('#balanceBox').style.color = t.balance >= 0 ? '#86efac' : '#fca5a5'; $('#incomeTotal').textContent = money(t.income); $('#expenseTotal').textContent = money(t.spent); $('#loanTotal').textContent = money(t.scheduledLoans + t.cardsScheduled); $('#savingsTotal').textContent = money(t.savings); $('#expPaid').textContent = money(t.spent); $('#expMisc').textContent = money(t.misc); $('#expScheduled').textContent = money(t.scheduled); $('#expPending').textContent = money(Math.max(0, t.pending)); $('#monthLabel').textContent = new Date().toLocaleDateString(locale(), { month:'long', year:'numeric' }); $('#monthSummary').innerHTML = [`Ingresos: ${money(t.income)}`, `Pagado: ${money(t.spent)}`, `Programado: ${money(t.scheduled)}`, `Saldo disponible: ${money(t.balance)}`].map(x=>`<div class="item"><div><strong>${x}</strong></div></div>`).join(''); $('#themeSelect').value = state.settings.theme; $('#currencySelect').value = state.settings.currency; $('#languageSelect').value = state.settings.language; renderIncome(); renderExpenses(); renderCards(); renderLoans(); renderSavings(); renderHistory(); renderChart(); }

$('#menuBtn').onclick = ()=> $('#drawer').classList.toggle('open');
$('#themeToggle').onclick = ()=> { state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark'; save(); };
bindNav();

$('#incomeForm').onsubmit = e => { e.preventDefault(); state.income.push({ title: $('#incomeTitle').value.trim(), amount:+$('#incomeAmount').value, date:nowDate() }); addHistory(`Ingreso: ${$('#incomeTitle').value.trim()}`, +$('#incomeAmount').value); e.target.reset(); save(); };
$('#miscExpenseForm').onsubmit = e => { e.preventDefault(); state.expenses.push({ title: $('#miscTitle').value.trim(), amount:+$('#miscAmount').value, date:nowDate() }); addHistory(`Gasto diverso: ${$('#miscTitle').value.trim()}`, -(+$('#miscAmount').value)); e.target.reset(); save(); };
$('#serviceForm').onsubmit = e => { e.preventDefault(); state.services.push({ type: $('#serviceType').value, amount:+$('#serviceAmount').value, paid:false, date:nowDate() }); addHistory(`Servicio agendado: ${$('#serviceType').value}`, 0); e.target.reset(); save(); };
$('#cardForm').onsubmit = e => { e.preventDefault(); state.cards.push({ name: $('#cardName').value.trim(), limit:+$('#cardLimit').value, cutoffDay:+$('#cardCutoff').value, dueDay:+$('#cardDue').value, color:$('#cardColor').value, paidThisMonth:false, expenses:[] }); addHistory(`Tarjeta creada: ${$('#cardName').value.trim()}`, 0); e.target.reset(); $('#cardColor').value = '#2563eb'; save(); };
$('#loanForm').onsubmit = e => { e.preventDefault(); const amount = +$('#loanAmount').value; const rate = +$('#loanRate').value; const months = +$('#loanMonths').value; const rateType = $('#loanRateType').value; const amortization = generateAmortization(amount, rate, months, rateType).map(r => ({ ...r, paid:false })); state.loans.push({ name:$('#loanName').value.trim(), amount, rate, months, rateType, amortization }); addHistory(`Crédito creado: ${$('#loanName').value.trim()}`, 0); e.target.reset(); save(); };
$('#savingForm').onsubmit = e => { e.preventDefault(); state.savings.push({ name: $('#savingName').value.trim(), contribution:+$('#savingContribution').value, balance:+$('#savingBalance').value }); addHistory(`Ahorro/Inversión: ${$('#savingName').value.trim()}`, +$('#savingBalance').value); e.target.reset(); save(); };
$('#downloadJsonBtn').onclick = ()=> { const blob = new Blob([JSON.stringify(state, null, 2)], { type:'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'finanzas_pro.json'; a.click(); };
$('#requestNotifBtn').onclick = async ()=> { if('Notification' in window){ await Notification.requestPermission(); alert('Permiso solicitado correctamente.'); } };
$('#closeMonthBtn').onclick = ()=> { state.cards.forEach(card => { card.paidThisMonth = false; (card.expenses||[]).forEach(exp => { if(exp.type === 'fixed'){ exp.paid = false; } if(exp.type === 'installment' && exp.remainingMonths <= 0){ exp.finished = true; } }); card.expenses = (card.expenses || []).filter(exp => !(exp.type === 'fixed' && exp.paid) && !exp.finished); }); addHistory('Cierre de mes', 0); save(); alert('Mes cerrado. Se reiniciaron estados mensuales base.'); };
['themeSelect','currencySelect','languageSelect'].forEach(id => { $('#'+id).addEventListener('change', () => { state.settings.theme = $('#themeSelect').value; state.settings.currency = $('#currencySelect').value; state.settings.language = $('#languageSelect').value; save(); }); });

document.addEventListener('submit', e => {
  const cardForm = e.target.closest('[data-card-form]');
  if(cardForm){
    e.preventDefault();
    const idx = +cardForm.dataset.cardForm;
    const fd = new FormData(cardForm);
    const name = String(fd.get('name') || '').trim();
    const amount = +(fd.get('amount') || 0);
    const type = String(fd.get('type') || 'fixed');
    const months = +(fd.get('months') || 0);
    const expense = { name, amount, type, paid:false };
    if(type === 'installment'){
      expense.totalMonths = months || 1;
      expense.paidMonths = 0;
      expense.remainingMonths = months || 1;
      expense.monthlyInstallment = +(amount / expense.totalMonths).toFixed(2);
      expense.remainingBalance = amount;
    }
    state.cards[idx].expenses.push(expense);
    addHistory(`Gasto en tarjeta: ${name}`, 0);
    save();
  }
});

document.addEventListener('click', e => {
  const pay = e.target.closest('[data-pay]');
  const del = e.target.closest('[data-del]');
  const loanRowPay = e.target.closest('[data-loan-row-pay]');
  const cardExpDel = e.target.closest('[data-card-exp-del]');

  if(pay){
    const [type, idxStr] = pay.dataset.pay.split('-');
    const idx = +idxStr;
    if(type === 'service'){
      const s = state.services[idx];
      s.paid = !s.paid;
      addHistory(`Servicio ${s.paid ? 'pagado' : 'reabierto'}: ${s.type}`, s.paid ? -s.amount : s.amount);
    }
    if(type === 'loan'){
      const next = (state.loans[idx].amortization || []).find(r => !r.paid);
      if(next){ next.paid = true; addHistory(`Pago de crédito: ${state.loans[idx].name}`, -next.payment); }
    }
    if(type === 'card'){
      const card = state.cards[idx];
      const due = calcCardMonthlyDue(card);
      card.paidThisMonth = !card.paidThisMonth;
      if(card.paidThisMonth){
        (card.expenses || []).forEach(exp => {
          if(exp.type === 'fixed'){ exp.paid = true; }
          if(exp.type === 'installment' && exp.remainingMonths > 0){ exp.paidMonths += 1; exp.remainingMonths -= 1; exp.remainingBalance = +(Math.max(0, exp.remainingBalance - exp.monthlyInstallment)).toFixed(2); if(exp.remainingMonths <= 0){ exp.finished = true; } }
        });
        addHistory(`Pago tarjeta: ${card.name}`, -due);
      } else {
        addHistory(`Pago de tarjeta revertido: ${card.name}`, due);
      }
      card.expenses = (card.expenses || []).filter(exp => !exp.finished);
    }
    save();
    return;
  }

  if(loanRowPay){
    const [loanIdx,rowIdx] = loanRowPay.dataset.loanRowPay.split('-').map(Number);
    const row = state.loans[loanIdx].amortization[rowIdx];
    if(row && !row.paid){ row.paid = true; addHistory(`Pago de crédito: ${state.loans[loanIdx].name}`, -row.payment); save(); }
    return;
  }

  if(cardExpDel){
    const [cardIdx,expIdx] = cardExpDel.dataset.cardExpDel.split('-').map(Number);
    state.cards[cardIdx].expenses.splice(expIdx,1);
    addHistory('Gasto de tarjeta eliminado', 0);
    save();
    return;
  }

  if(del){
    const [type, idxStr] = del.dataset.del.split('-');
    const idx = +idxStr;
    const map = { income:'income', expense:'expenses', service:'services', card:'cards', loan:'loans', saving:'savings' };
    const key = map[type];
    if(key){ state[key].splice(idx,1); addHistory(`Eliminado en ${key}`, 0); save(); }
  }
});

if('serviceWorker' in navigator){ navigator.serviceWorker.register('service-worker.js').catch(()=>{}); }
render();