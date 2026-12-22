import './styles/main.css';

export function initPrintableSheet(): void {
  const rowsInput = document.getElementById('sheet-rows') as HTMLSelectElement | null;
  const titleInput = document.getElementById('sheet-title') as HTMLInputElement | null;
  const organizerInput = document.getElementById('sheet-organizer') as HTMLInputElement | null;
  const amountInput = document.getElementById('sheet-amount') as HTMLInputElement | null;
  const freqInput = document.getElementById('sheet-freq') as HTMLInputElement | null;
  const printBtn = document.getElementById('btn-print-sheet') as HTMLButtonElement | null;

  const outTitle = document.getElementById('out-sheet-title');
  const outOrganizer = document.getElementById('out-sheet-organizer');
  const outAmount = document.getElementById('out-sheet-amount');
  const outFreq = document.getElementById('out-sheet-freq');
  const outPool = document.getElementById('out-sheet-pool');

  const turnsBody = document.getElementById('sheet-turns-tbody');
  const gridHeadRow = document.getElementById('sheet-grid-head');
  const gridBody = document.getElementById('sheet-grid-tbody');

  if (!rowsInput || !turnsBody || !gridHeadRow || !gridBody) return;

  function renderSheet(): void {
    const count = Math.min(30, Math.max(2, Number(rowsInput!.value) || 10));
    const titleVal = titleInput?.value.trim() || '______________________';
    const orgVal = organizerInput?.value.trim() || '______________________';
    const rawAmount = Number(amountInput?.value);
    const freqVal = freqInput?.value.trim() || '______________________';

    if (outTitle) outTitle.textContent = titleVal;
    if (outOrganizer) outOrganizer.textContent = orgVal;
    if (outFreq) outFreq.textContent = freqVal;

    if (Number.isFinite(rawAmount) && rawAmount > 0) {
      const fmt = new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
      });
      if (outAmount) outAmount.textContent = fmt.format(rawAmount);
      if (outPool) outPool.textContent = fmt.format(rawAmount * count);
    } else {
      if (outAmount) outAmount.textContent = '$ ______________';
      if (outPool) outPool.textContent = '$ ______________';
    }

    // Tabla 1: Registro de turnos y firma de recibido
    turnsBody!.replaceChildren();
    for (let i = 1; i <= count; i++) {
      const tr = document.createElement('tr');
      const cells = [String(i), '', '', '', ''];
      cells.forEach((txt, idx) => {
        const td = document.createElement('td');
        td.textContent = txt;
        if (idx === 0) {
          td.style.fontWeight = '700';
          td.style.width = '3.2rem';
        } else {
          td.style.height = '1.95rem';
        }
        tr.appendChild(td);
      });
      turnsBody!.appendChild(tr);
    }

    // Tabla 2: Cuadrícula de control de aportaciones por ronda
    gridHeadRow!.replaceChildren();
    const thWho = document.createElement('th');
    thWho.scope = 'col';
    thWho.textContent = 'Turno / Nombre';
    gridHeadRow!.appendChild(thWho);

    for (let r = 1; r <= count; r++) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = `R${r}`;
      gridHeadRow!.appendChild(th);
    }

    gridBody!.replaceChildren();
    for (let i = 1; i <= count; i++) {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      tdName.textContent = `${i}. `;
      tdName.style.minWidth = '9rem';
      tdName.style.height = '1.8rem';
      tr.appendChild(tdName);

      for (let r = 1; r <= count; r++) {
        const td = document.createElement('td');
        td.textContent = '';
        tr.appendChild(td);
      }
      gridBody!.appendChild(tr);
    }
  }

  rowsInput.addEventListener('change', renderSheet);
  titleInput?.addEventListener('input', renderSheet);
  organizerInput?.addEventListener('input', renderSheet);
  amountInput?.addEventListener('input', renderSheet);
  freqInput?.addEventListener('input', renderSheet);
  printBtn?.addEventListener('click', () => window.print());

  renderSheet();
}

initPrintableSheet();
