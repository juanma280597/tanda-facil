import './styles/main.css';
import {
  calculateTanda,
  formatMXNFromCents,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  VALID_FREQUENCIES,
  validateTandaInput,
  type Frequency,
  type TandaSchedule,
} from './lib/calculator';
import { formatDateEsMX } from './lib/dates';
import {
  fisherYatesShuffle,
  moveTurn,
  normalizeParticipants,
  parseParticipantLines,
} from './lib/raffle';
import {
  buildWhatsAppShareUrl,
  createDefaultState,
  createEmptyPayments,
  decodeStateFromHash,
  encodeStateToHash,
  exportPaymentsToCSV,
  formatWhatsAppMessage,
  permutePaymentsByTurnOrder,
  resizePaymentsMatrix,
  STORAGE_KEY,
  type TandaState,
} from './lib/state';

function loadSavedState(): TandaState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<TandaState>;
    if (
      typeof parsed.participantCount !== 'number' ||
      typeof parsed.contributionAmount !== 'number' ||
      typeof parsed.startDate !== 'string' ||
      typeof parsed.frequency !== 'string' ||
      !VALID_FREQUENCIES.includes(parsed.frequency as Frequency)
    ) {
      return createDefaultState();
    }
    const frequency = parsed.frequency as Frequency;
    const check = validateTandaInput({
      participantCount: parsed.participantCount,
      contributionAmount: parsed.contributionAmount,
      frequency,
      startDate: parsed.startDate,
    });
    if (!check.valid) return createDefaultState();

    const count = parsed.participantCount;
    const participants = normalizeParticipants(
      Array.isArray(parsed.participants)
        ? parsed.participants.map((x) => (typeof x === 'string' ? x : ''))
        : [],
      count,
    );
    const payments = resizePaymentsMatrix(
      Array.isArray(parsed.payments) ? parsed.payments : [],
      count,
    );

    return {
      title:
        typeof parsed.title === 'string' && parsed.title.trim().length > 0
          ? parsed.title.trim().slice(0, 80)
          : 'Mi Tanda',
      participantCount: count,
      contributionAmount: parsed.contributionAmount,
      frequency,
      startDate: parsed.startDate,
      participants,
      orderMode: parsed.orderMode === 'sorteo' ? 'sorteo' : 'manual',
      raffleTimestamp:
        typeof parsed.raffleTimestamp === 'string' ? parsed.raffleTimestamp : null,
      payments,
    };
  } catch {
    return createDefaultState();
  }
}

function saveStateToLocalStorage(state: TandaState): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    // En modo privado restringido donde localStorage falle, la app sigue operando en memoria.
    return false;
  }
}

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento requerido no encontrado: #${id}`);
  }
  return el as T;
}

export function initCalculatorApp(): void {
  if (!document.getElementById('tanda-app')) return;

  // Elementos del formulario de calculadora
  const titleInput = getRequiredElement<HTMLInputElement>('tanda-title');
  const countInput = getRequiredElement<HTMLInputElement>('participant-count');
  const amountInput = getRequiredElement<HTMLInputElement>('contribution-amount');
  const frequencySelect = getRequiredElement<HTMLSelectElement>('frequency-select');
  const startDateInput = getRequiredElement<HTMLInputElement>('start-date');
  const validationBox = getRequiredElement<HTMLDivElement>('validation-errors');

  // Banner de enlace compartido
  const sharedBanner = getRequiredElement<HTMLDivElement>('shared-link-banner');
  const saveError = getRequiredElement<HTMLElement>('shared-save-error');
  const manualUrl = getRequiredElement<HTMLInputElement>('manual-share-url');
  const saveSharedBtn = getRequiredElement<HTMLButtonElement>('btn-save-shared');
  const dismissSharedBtn = getRequiredElement<HTMLButtonElement>('btn-dismiss-shared');

  // Tarjetas de resumen
  const statPool = getRequiredElement<HTMLDivElement>('stat-pool');
  const statPoolSub = getRequiredElement<HTMLDivElement>('stat-pool-sub');
  const statTotalPerson = getRequiredElement<HTMLDivElement>('stat-total-person');
  const statTotalPersonSub = getRequiredElement<HTMLDivElement>('stat-total-person-sub');
  const statDuration = getRequiredElement<HTMLDivElement>('stat-duration');
  const statDurationSub = getRequiredElement<HTMLDivElement>('stat-duration-sub');

  // Encabezado exclusivo de impresión
  const printTitle = getRequiredElement<HTMLElement>('print-tanda-title');
  const printSummary = getRequiredElement<HTMLElement>('print-tanda-summary');

  // Sorteo y lista de nombres
  const namesTextarea = getRequiredElement<HTMLTextAreaElement>('bulk-names');
  const applyNamesBtn = getRequiredElement<HTMLButtonElement>('btn-apply-names');
  const matchCountBtn = getRequiredElement<HTMLButtonElement>('btn-match-count');
  const shuffleBtn = getRequiredElement<HTMLButtonElement>('btn-shuffle-turns');
  const orderBadge = getRequiredElement<HTMLSpanElement>('order-mode-badge');
  const raffleMeta = getRequiredElement<HTMLParagraphElement>('raffle-meta');

  // Tabla de calendario y botones de compartir
  const scheduleBody = getRequiredElement<HTMLTableSectionElement>('schedule-tbody');
  const includeLinkCheck = getRequiredElement<HTMLInputElement>('include-share-link');
  const copyWaBtn = getRequiredElement<HTMLButtonElement>('btn-copy-whatsapp');
  const shareWaLink = getRequiredElement<HTMLAnchorElement>('btn-share-whatsapp');
  const copyUrlBtn = getRequiredElement<HTMLButtonElement>('btn-copy-url');
  const printBtn = getRequiredElement<HTMLButtonElement>('btn-print-calendar');
  const waPreviewPre = getRequiredElement<HTMLPreElement>('wa-preview-content');
  const actionToast = getRequiredElement<HTMLDivElement>('action-toast');

  // Control de pagos
  const activeRoundSelect = getRequiredElement<HTMLSelectElement>('active-round-select');
  const markAllRoundBtn = getRequiredElement<HTMLButtonElement>('btn-mark-all-round');
  const unmarkRoundBtn = getRequiredElement<HTMLButtonElement>('btn-unmark-round');
  const roundProgressLabel = getRequiredElement<HTMLSpanElement>('round-progress-label');
  const roundProgressAmount = getRequiredElement<HTMLSpanElement>('round-progress-amount');
  const roundProgressBar = getRequiredElement<HTMLDivElement>('round-progress-bar');
  const roundChecklist = getRequiredElement<HTMLDivElement>('round-checklist');
  const matrixHeadRow = getRequiredElement<HTMLTableRowElement>('matrix-thead-row');
  const matrixBody = getRequiredElement<HTMLTableSectionElement>('matrix-tbody');
  const exportCsvBtn = getRequiredElement<HTMLButtonElement>('btn-export-csv');
  const resetTandaBtn = getRequiredElement<HTMLButtonElement>('btn-reset-tanda');

  const fromHash = decodeStateFromHash(window.location.hash);
  let isViewingUnpersistedHash = fromHash !== null;
  let state: TandaState = fromHash ?? loadSavedState();
  let activeRoundIndex = 0;
  let toastTimer: number | undefined;

  function showToast(message: string): void {
    actionToast.textContent = message;
    if (toastTimer !== undefined) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      actionToast.textContent = '';
    }, 4500);
  }

  function persistIfLocal(): void {
    if (!isViewingUnpersistedHash) {
      saveStateToLocalStorage(state);
    }
  }

  function buildShareUrl(currentState: TandaState): string {
    const hash = encodeStateToHash(currentState);
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}${hash}`;
  }

  function syncFormInputsFromState(): void {
    titleInput.value = state.title;
    countInput.value = String(state.participantCount);
    amountInput.value = String(state.contributionAmount);
    frequencySelect.value = state.frequency;
    startDateInput.value = state.startDate;
    namesTextarea.value = state.participants.join('\n');
  }

  function renderValidationErrors(errors: readonly string[]): void {
    if (errors.length === 0) {
      validationBox.hidden = true;
      validationBox.textContent = '';
      return;
    }
    validationBox.hidden = false;
    validationBox.textContent = errors.join(' ');
  }

  function renderScheduleTable(schedule: TandaSchedule): void {
    scheduleBody.replaceChildren();

    schedule.rounds.forEach((round, idx) => {
      const tr = document.createElement('tr');

      // Columna 1: Número de turno
      const tdTurn = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'turn-badge';
      badge.textContent = String(round.turnNumber);
      tdTurn.appendChild(badge);

      // Columna 2: Nombre editable + texto plano para impresión
      const tdName = document.createElement('td');
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'inline-name-input no-print';
      nameInput.value = round.participantName;
      nameInput.maxLength = 80;
      nameInput.setAttribute(
        'aria-label',
        `Nombre del integrante en el turno ${round.turnNumber}`,
      );

      const printSpan = document.createElement('span');
      printSpan.className = 'print-only';
      printSpan.textContent = round.participantName;

      nameInput.addEventListener('change', () => {
        const cleaned = nameInput.value.trim().slice(0, 80) || `Integrante ${idx + 1}`;
        const updated = [...state.participants];
        updated[idx] = cleaned;
        state = { ...state, participants: updated };
        namesTextarea.value = state.participants.join('\n');
        persistIfLocal();
        renderAll();
      });

      tdName.append(nameInput, printSpan);

      // Columna 3: Fecha de cobro
      const tdDate = document.createElement('td');
      tdDate.textContent = round.payoutDateFormatted;

      // Columna 4: Monto a recibir
      const tdAmount = document.createElement('td');
      tdAmount.style.fontWeight = '700';
      tdAmount.textContent = formatMXNFromCents(round.poolCents);

      // Columna 5: Orden manual ↑ / ↓
      const tdOrder = document.createElement('td');
      tdOrder.className = 'no-print';
      const btnGroup = document.createElement('div');
      btnGroup.className = 'order-btns';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn btn-secondary btn-icon';
      upBtn.textContent = '↑';
      upBtn.disabled = idx === 0;
      upBtn.title = `Subir a ${round.participantName} al turno ${round.turnNumber - 1}`;
      upBtn.setAttribute(
        'aria-label',
        `Subir a ${round.participantName} al turno ${round.turnNumber - 1}`,
      );
      upBtn.addEventListener('click', () => {
        reorderParticipantsManually(idx, idx - 1);
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'btn btn-secondary btn-icon';
      downBtn.textContent = '↓';
      downBtn.disabled = idx === schedule.participantCount - 1;
      downBtn.title = `Bajar a ${round.participantName} al turno ${round.turnNumber + 1}`;
      downBtn.setAttribute(
        'aria-label',
        `Bajar a ${round.participantName} al turno ${round.turnNumber + 1}`,
      );
      downBtn.addEventListener('click', () => {
        reorderParticipantsManually(idx, idx + 1);
      });

      btnGroup.append(upBtn, downBtn);
      tdOrder.appendChild(btnGroup);

      tr.append(tdTurn, tdName, tdDate, tdAmount, tdOrder);
      scheduleBody.appendChild(tr);
    });
  }

  function reorderParticipantsManually(fromIdx: number, toIdx: number): void {
    const indexed = state.participants.map((name, oldIndex) => ({ name, oldIndex }));
    const moved = moveTurn(indexed, fromIdx, toIdx);
    state = {
      ...state,
      participants: moved.map((item) => item.name),
      orderMode: 'manual',
      payments: permutePaymentsByTurnOrder(
        state.payments,
        moved.map((item) => item.oldIndex),
      ),
    };
    namesTextarea.value = state.participants.join('\n');
    persistIfLocal();
    renderAll();
  }

  function setPaymentStatus(roundIdx: number, turnIdx: number, paid: boolean): void {
    const nextPayments = state.payments.map((row, r) =>
      row.map((cell, p) => (r === roundIdx && p === turnIdx ? paid : cell)),
    );
    state = { ...state, payments: nextPayments };
    persistIfLocal();
    renderAll();
  }

  function setWholeRoundPayments(roundIdx: number, paid: boolean): void {
    const nextPayments = state.payments.map((row, r) =>
      r === roundIdx ? row.map(() => paid) : [...row],
    );
    state = { ...state, payments: nextPayments };
    persistIfLocal();
    renderAll();
  }

  function renderPaymentTracker(schedule: TandaSchedule): void {
    if (activeRoundIndex >= schedule.participantCount) {
      activeRoundIndex = schedule.participantCount - 1;
    }
    if (activeRoundIndex < 0) {
      activeRoundIndex = 0;
    }

    // Selector de ronda activa
    activeRoundSelect.replaceChildren();
    schedule.rounds.forEach((round, idx) => {
      const paidInRound =
        state.payments[idx]?.filter(Boolean).length ?? 0;
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `Ronda ${round.turnNumber} (${formatDateEsMX(round.payoutDate, 'compact')}) — Cobra: ${round.participantName} [${paidInRound}/${schedule.participantCount}]`;
      if (idx === activeRoundIndex) {
        opt.selected = true;
      }
      activeRoundSelect.appendChild(opt);
    });

    // Progreso de la ronda activa
    const activeRow = state.payments[activeRoundIndex] ?? [];
    const paidCount = activeRow.filter(Boolean).length;
    const collectedCents = paidCount * schedule.contributionCents;
    const percent = Math.round((paidCount / schedule.participantCount) * 100);

    roundProgressLabel.textContent = `Ronda ${activeRoundIndex + 1}: pagaron ${paidCount} de ${schedule.participantCount} integrantes (${percent} %)`;
    roundProgressAmount.textContent = `${formatMXNFromCents(collectedCents)} de ${formatMXNFromCents(schedule.poolPerRoundCents)}`;
    roundProgressBar.style.width = `${percent}%`;

    // Tarjetas táctiles de la ronda activa
    roundChecklist.replaceChildren();
    schedule.rounds.forEach((participantRound, turnIdx) => {
      const isPaid = Boolean(state.payments[activeRoundIndex]?.[turnIdx]);
      const label = document.createElement('label');
      label.className = `check-tile${isPaid ? ' is-paid' : ''}`;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = isPaid;
      checkbox.addEventListener('change', () => {
        setPaymentStatus(activeRoundIndex, turnIdx, checkbox.checked);
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'check-tile-name';
      nameSpan.textContent = `${participantRound.turnNumber}. ${participantRound.participantName}`;

      const statusSpan = document.createElement('span');
      statusSpan.className = 'check-tile-status';
      statusSpan.textContent = isPaid ? 'Pagado' : 'Pendiente';

      label.append(checkbox, nameSpan, statusSpan);
      roundChecklist.appendChild(label);
    });

    // Matriz completa (Integrantes x Rondas)
    matrixHeadRow.replaceChildren();
    const thName = document.createElement('th');
    thName.scope = 'col';
    thName.textContent = 'Turno / Integrante';
    matrixHeadRow.appendChild(thName);

    schedule.rounds.forEach((round) => {
      const th = document.createElement('th');
      th.scope = 'col';
      th.title = `Ronda ${round.turnNumber}: ${round.payoutDateFormatted}`;
      th.textContent = `R${round.turnNumber}`;
      matrixHeadRow.appendChild(th);
    });

    const thTotal = document.createElement('th');
    thTotal.scope = 'col';
    thTotal.textContent = 'Avance';
    matrixHeadRow.appendChild(thTotal);

    matrixBody.replaceChildren();
    schedule.rounds.forEach((participantRound, turnIdx) => {
      const tr = document.createElement('tr');
      const tdWho = document.createElement('td');
      tdWho.style.fontWeight = '600';
      tdWho.textContent = `${participantRound.turnNumber}. ${participantRound.participantName}`;
      tr.appendChild(tdWho);

      let personPaidCount = 0;
      schedule.rounds.forEach((round, roundIdx) => {
        const isPaid = Boolean(state.payments[roundIdx]?.[turnIdx]);
        if (isPaid) personPaidCount += 1;

        const td = document.createElement('td');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'no-print';
        cb.checked = isPaid;
        cb.setAttribute(
          'aria-label',
          `Pago de ${participantRound.participantName} en ronda ${round.turnNumber} (${round.payoutDateFormatted})`,
        );
        cb.addEventListener('change', () => {
          setPaymentStatus(roundIdx, turnIdx, cb.checked);
        });

        const printMark = document.createElement('span');
        printMark.className = 'print-only';
        printMark.textContent = isPaid ? '✓' : '☐';

        td.append(cb, printMark);
        tr.appendChild(td);
      });

      const tdCount = document.createElement('td');
      tdCount.textContent = `${personPaidCount}/${schedule.participantCount}`;
      tr.appendChild(tdCount);

      matrixBody.appendChild(tr);
    });
  }

  function renderAll(): void {
    manualUrl.hidden = true;
    sharedBanner.hidden = !isViewingUnpersistedHash;

    const schedule = calculateTanda({
      participantCount: state.participantCount,
      contributionAmount: state.contributionAmount,
      frequency: state.frequency,
      startDate: state.startDate,
      participantNames: state.participants,
    });

    // Tarjetas de métricas principales
    statPool.textContent = formatMXNFromCents(schedule.poolPerRoundCents);
    statPoolSub.textContent = `Recibe ${formatMXNFromCents(schedule.netReceivedCents)} de los demás + su aportación de ${formatMXNFromCents(schedule.contributionCents)}`;

    statTotalPerson.textContent = formatMXNFromCents(
      schedule.totalContributionPerPersonCents,
    );
    statTotalPersonSub.textContent = `${schedule.participantCount} aportaciones de ${formatMXNFromCents(schedule.contributionCents)}`;

    statDuration.textContent = `${schedule.participantCount} rondas`;
    statDurationSub.textContent = `${schedule.durationSummary} · Del ${formatDateEsMX(schedule.firstPayoutDate, 'compact')} al ${formatDateEsMX(schedule.endDate, 'long')}`;

    // Encabezado para impresión (@media print)
    printTitle.textContent = `${state.title} — Calendario y control de pagos`;
    printSummary.textContent = `${schedule.participantCount} integrantes · Aportación: ${formatMXNFromCents(schedule.contributionCents)} (${schedule.frequencyLabel}) · Bolsa por ronda: ${formatMXNFromCents(schedule.poolPerRoundCents)} · Del ${formatDateEsMX(schedule.firstPayoutDate, 'long')} al ${formatDateEsMX(schedule.endDate, 'long')}`;

    // Estado del sorteo / orden
    if (state.orderMode === 'sorteo') {
      orderBadge.textContent = 'Orden por sorteo al azar';
      orderBadge.className = 'badge-mode badge-mode-sorteo';
      raffleMeta.textContent = state.raffleTimestamp
        ? `Último sorteo justo (Fisher–Yates + crypto.getRandomValues): ${state.raffleTimestamp}.`
        : 'Turnos asignados mediante sorteo aleatorio criptográfico.';
    } else {
      orderBadge.textContent = 'Orden manual';
      orderBadge.className = 'badge-mode';
      raffleMeta.textContent =
        'Puedes acomodar los turnos con las flechas ↑/↓ o pulsar "Sortear turnos al azar".';
    }

    renderScheduleTable(schedule);

    // Mensaje de WhatsApp y enlace
    const shareUrl = includeLinkCheck.checked ? buildShareUrl(state) : undefined;
    const waMessage = formatWhatsAppMessage(state, schedule, shareUrl);
    waPreviewPre.textContent = waMessage;
    shareWaLink.href = buildWhatsAppShareUrl(waMessage);

    renderPaymentTracker(schedule);
  }

  function handleConfigInputChange(): void {
    const rawTitle = titleInput.value.trim().slice(0, 80) || 'Mi Tanda';
    const parsedCount = Number(countInput.value);
    const parsedAmount = Number(amountInput.value);
    const rawFreq = frequencySelect.value as Frequency;
    const rawDate = startDateInput.value;

    const validation = validateTandaInput({
      participantCount: parsedCount,
      contributionAmount: parsedAmount,
      frequency: rawFreq,
      startDate: rawDate,
    });

    if (!validation.valid) {
      renderValidationErrors(validation.errors);
      return;
    }

    renderValidationErrors([]);

    const resizedParticipants = normalizeParticipants(state.participants, parsedCount);
    const resizedPayments = resizePaymentsMatrix(state.payments, parsedCount);

    state = {
      ...state,
      title: rawTitle,
      participantCount: parsedCount,
      contributionAmount: parsedAmount,
      frequency: rawFreq,
      startDate: rawDate,
      participants: resizedParticipants,
      payments: resizedPayments,
    };

    namesTextarea.value = state.participants.join('\n');
    persistIfLocal();
    renderAll();
  }

  // Eventos de formulario
  titleInput.addEventListener('input', handleConfigInputChange);
  countInput.addEventListener('input', handleConfigInputChange);
  amountInput.addEventListener('input', handleConfigInputChange);
  frequencySelect.addEventListener('change', handleConfigInputChange);
  startDateInput.addEventListener('change', handleConfigInputChange);
  includeLinkCheck.addEventListener('change', () => renderAll());

  // Aplicar nombres desde textarea
  applyNamesBtn.addEventListener('click', () => {
    const lines = parseParticipantLines(namesTextarea.value);
    if (lines.length === 0) {
      showToast('Escribe al menos un nombre por línea para aplicar la lista.');
      return;
    }
    state = {
      ...state,
      participants: normalizeParticipants(lines, state.participantCount),
    };
    namesTextarea.value = state.participants.join('\n');
    persistIfLocal();
    renderAll();
    showToast(
      lines.length !== state.participantCount
        ? `Lista aplicada (${lines.length} nombres ajustados a ${state.participantCount} turnos).`
        : 'Lista de nombres actualizada.',
    );
  });

  // Ajustar número de integrantes a la cantidad de líneas escritas
  matchCountBtn.addEventListener('click', () => {
    const lines = parseParticipantLines(namesTextarea.value);
    if (lines.length < MIN_PARTICIPANTS) {
      renderValidationErrors([
        `Escribe al menos ${MIN_PARTICIPANTS} nombres (uno por línea) para ajustar la tanda.`,
      ]);
      return;
    }
    if (lines.length > MAX_PARTICIPANTS) {
      renderValidationErrors([
        `La lista tiene ${lines.length} nombres; el máximo permitido es ${MAX_PARTICIPANTS}.`,
      ]);
      return;
    }
    renderValidationErrors([]);
    state = {
      ...state,
      participantCount: lines.length,
      participants: normalizeParticipants(lines, lines.length),
      payments: resizePaymentsMatrix(state.payments, lines.length),
    };
    countInput.value = String(state.participantCount);
    namesTextarea.value = state.participants.join('\n');
    persistIfLocal();
    renderAll();
    showToast(`Tanda ajustada a ${lines.length} integrantes.`);
  });

  // Sorteo justo Fisher–Yates con crypto.getRandomValues
  shuffleBtn.addEventListener('click', () => {
    const lines = parseParticipantLines(namesTextarea.value);
    const baseParticipants =
      lines.length > 0
        ? normalizeParticipants(lines, state.participantCount)
        : state.participants;

    const indexed = baseParticipants.map((name, oldIndex) => ({ name, oldIndex }));
    const shuffled = fisherYatesShuffle(indexed);
    const stamp = new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date());

    state = {
      ...state,
      participants: shuffled.map((item) => item.name),
      orderMode: 'sorteo',
      raffleTimestamp: stamp,
      payments: permutePaymentsByTurnOrder(
        state.payments,
        shuffled.map((item) => item.oldIndex),
      ),
    };
    namesTextarea.value = state.participants.join('\n');
    persistIfLocal();
    renderAll();
    showToast('Sorteo justo completado con números aleatorios criptográficos.');
  });

  // Copiar texto para WhatsApp
  copyWaBtn.addEventListener('click', async () => {
    const text = waPreviewPre.textContent ?? '';
    try {
      await navigator.clipboard.writeText(text);
      showToast('Calendario copiado. Pégalo directo en tu grupo de WhatsApp.');
    } catch {
      showToast('No se pudo copiar automáticamente; abre la vista previa abajo para copiarlo.');
    }
  });

  // Copiar enlace con estado en el hash (#t=...)
  copyUrlBtn.addEventListener('click', async () => {
    const fullUrl = buildShareUrl(state);
    manualUrl.hidden = true;
    try {
      await navigator.clipboard.writeText(fullUrl);
      showToast('Enlace de la tanda copiado al portapapeles.');
    } catch {
      if (fullUrl !== buildShareUrl(state)) return;
      manualUrl.value = fullUrl;
      manualUrl.hidden = false;
      manualUrl.focus();
      manualUrl.select();
      showToast('No se pudo copiar automáticamente. Copia el enlace seleccionado.');
    }
  });

  // Imprimir calendario
  printBtn.addEventListener('click', () => {
    window.print();
  });

  // Control de pagos
  activeRoundSelect.addEventListener('change', () => {
    activeRoundIndex = Number(activeRoundSelect.value) || 0;
    renderAll();
  });

  markAllRoundBtn.addEventListener('click', () => {
    setWholeRoundPayments(activeRoundIndex, true);
    showToast(`Todos los pagos de la ronda ${activeRoundIndex + 1} marcados como pagados.`);
  });

  unmarkRoundBtn.addEventListener('click', () => {
    setWholeRoundPayments(activeRoundIndex, false);
    showToast(`Ronda ${activeRoundIndex + 1} marcada como pendiente.`);
  });

  exportCsvBtn.addEventListener('click', () => {
    const csvContent = exportPaymentsToCSV(state);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeSlug =
      state.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'tanda';
    link.href = url;
    link.download = `${safeSlug}-control-pagos.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Archivo CSV descargado.');
  });

  resetTandaBtn.addEventListener('click', () => {
    const confirmed = window.confirm(
      '¿Quieres reiniciar la tanda a los valores iniciales y limpiar los pagos guardados en este navegador?',
    );
    if (!confirmed) return;
    isViewingUnpersistedHash = false;
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    state = {
      ...createDefaultState(),
      payments: createEmptyPayments(10),
    };
    activeRoundIndex = 0;
    saveStateToLocalStorage(state);
    syncFormInputsFromState();
    renderValidationErrors([]);
    renderAll();
    showToast('Tanda reiniciada.');
  });

  // Acciones del banner de enlace compartido
  saveSharedBtn.addEventListener('click', () => {
    if (!saveStateToLocalStorage(state)) {
      saveError.hidden = false;
      return;
    }
    window.history.replaceState(history.state, '', window.location.pathname + window.location.search);
    isViewingUnpersistedHash = false;
    sharedBanner.hidden = true;
    showToast('Tanda compartida guardada en este navegador.');
  });

  dismissSharedBtn.addEventListener('click', () => {
    isViewingUnpersistedHash = false;
    window.history.replaceState(null, '', window.location.pathname);
    state = loadSavedState();
    syncFormInputsFromState();
    renderValidationErrors([]);
    renderAll();
    showToast('Volviste a tu tanda guardada localmente.');
  });

  window.addEventListener('hashchange', () => {
    const nextFromHash = decodeStateFromHash(window.location.hash);
    if (nextFromHash) {
      isViewingUnpersistedHash = true;
      saveError.hidden = true;
      state = nextFromHash;
      syncFormInputsFromState();
      renderValidationErrors([]);
      renderAll();
    }
  });

  syncFormInputsFromState();
  renderAll();
}

initCalculatorApp();
