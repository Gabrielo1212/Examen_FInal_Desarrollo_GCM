// Global application state
let state = {
  currentTab: 'view-venta',
  company: null,
  tanks: [],
  clients: [],
  activeClient: null, // Holds details of looked-up client
  isNewClient: false
};

// Debounce helper
let lookupTimeout = null;

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

async function initApp() {
  await fetchCompanyConfig();
  await refreshTanks();
  await refreshHistory();
  await refreshClients();
  
  // Set initial configuration parameters on form
  populateConfigForm();
}

// Navigation between SPA views
function switchTab(tabId) {
  state.currentTab = tabId;
  
  // Update nav buttons active states
  document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
  if (tabId === 'view-venta') document.getElementById('nav-btn-venta').classList.add('active');
  if (tabId === 'view-tanques') document.getElementById('nav-btn-tanques').classList.add('active');
  if (tabId === 'view-clientes') document.getElementById('nav-btn-clientes').classList.add('active');
  if (tabId === 'view-historial') document.getElementById('nav-btn-historial').classList.add('active');
  if (tabId === 'view-config') document.getElementById('nav-btn-config').classList.add('active');

  // Update view panel visibility
  document.querySelectorAll('.view-section').forEach(sec => sec.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');

  // Trigger contextual refreshes
  if (tabId === 'view-tanques') {
    refreshTanks();
  } else if (tabId === 'view-clientes') {
    refreshClients();
  } else if (tabId === 'view-historial') {
    refreshHistory();
  }
}

// Show feedback toasts
function showToast(message, type = 'success') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span>${type === 'success' ? '✓' : '✗'}</span>
    <span>${message}</span>
  `;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(20px)';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ================= API FETCHERS =================

async function fetchCompanyConfig() {
  try {
    const res = await fetch('/api/empresa');
    if (res.ok) {
      state.company = await res.json();
      // Update heading company name
      document.getElementById('header-company-name').textContent = state.company.nombre;
    }
  } catch (error) {
    console.error('Error fetching company config:', error);
    showToast('No se pudo conectar con el servidor.', 'error');
  }
}

async function refreshTanks() {
  try {
    const res = await fetch('/api/tanques');
    if (res.ok) {
      state.tanks = await res.json();
      renderTanksRealtimeGrid();
      populateTanksDropdowns();
    }
  } catch (error) {
    console.error('Error refreshing tanks:', error);
  }
}

async function refreshClients() {
  try {
    const res = await fetch('/api/clientes');
    if (res.ok) {
      state.clients = await res.json();
      renderClientsTable(state.clients);
    }
  } catch (error) {
    console.error('Error refreshing clients:', error);
  }
}

async function refreshHistory() {
  try {
    // Refresh Sales
    const resSales = await fetch('/api/ventas');
    if (resSales.ok) {
      const sales = await resSales.json();
      renderSalesHistory(sales);
    }
    // Refresh Refills
    const resRefills = await fetch('/api/ingresos');
    if (resRefills.ok) {
      const refills = await resRefills.json();
      renderRefillsHistory(refills);
    }
  } catch (error) {
    console.error('Error refreshing transaction history:', error);
  }
}

// ================= DYNAMIC VISUALIZATIONS =================

function renderTanksRealtimeGrid() {
  const container = document.getElementById('tanks-realtime-grid');
  if (!container) return;

  container.innerHTML = '';
  
  if (state.tanks.length === 0) {
    container.innerHTML = `<p style="grid-column: 1/-1; text-align: center; color: var(--text-muted);">No hay tanques registrados en el sistema.</p>`;
    return;
  }

  state.tanks.forEach(tank => {
    const percent = Math.min(100, Math.max(0, (tank.stock_actual / tank.capacidad_maxima) * 100));
    const isLow = tank.alerta_stock;
    const colorClass = tank.tipo_carburante.toLowerCase() === 'gasolina' ? 'gasolina' : 'diesel';
    
    const card = document.createElement('div');
    card.className = `glass-card tank-visual-card`;
    card.innerHTML = `
      <div class="tank-header">
        <div>
          <h3 style="font-weight: 700; font-size: 1.1rem; margin-bottom: 0.1rem;">${tank.identificador}</h3>
          <span class="tank-badge ${colorClass}">${tank.tipo_carburante}</span>
        </div>
        <div style="text-align: right;">
          <span style="font-size: 0.8rem; color: var(--text-secondary);">Capacidad</span>
          <div style="font-weight: 700; font-size: 0.95rem;">${tank.capacidad_maxima.toLocaleString()} L</div>
        </div>
      </div>
      
      <div class="cylinder-outer">
        <div class="cylinder-fill ${colorClass}" style="height: ${percent}%"></div>
        <div class="cylinder-overlay-info">
          <div class="cylinder-percentage">${percent.toFixed(1)}%</div>
          <div class="cylinder-liters">${tank.stock_actual.toLocaleString()} / ${tank.capacidad_maxima.toLocaleString()} L</div>
        </div>
      </div>

      <div class="tank-footer-metrics">
        <span>Mínimo Seguridad: <strong>${tank.stock_minimo} L</strong></span>
        <span>Disp: <strong>${(tank.capacidad_maxima - tank.stock_actual).toFixed(0)} L Libres</strong></span>
      </div>

      ${isLow ? `
        <div class="tank-alert-banner">
          ⚠️ <strong>Alerta:</strong> Nivel inferior al stock mínimo de seguridad (${tank.stock_minimo} L)
        </div>
      ` : ''}
    `;
    container.appendChild(card);
  });
}

function populateTanksDropdowns() {
  const saleTankDropdown = document.getElementById('venta-tanque');
  const refillTankDropdown = document.getElementById('ingreso-tanque');
  
  if (saleTankDropdown) {
    const selectedVal = saleTankDropdown.value;
    saleTankDropdown.innerHTML = '<option value="">Seleccione Tanque / Surtidor</option>';
    state.tanks.forEach(tank => {
      const option = document.createElement('option');
      option.value = tank.id;
      option.textContent = `${tank.identificador} (${tank.tipo_carburante}) - Stock: ${tank.stock_actual.toFixed(1)} L`;
      saleTankDropdown.appendChild(option);
    });
    saleTankDropdown.value = selectedVal;
  }

  if (refillTankDropdown) {
    const selectedVal = refillTankDropdown.value;
    refillTankDropdown.innerHTML = '<option value="">Seleccione Tanque Destino</option>';
    state.tanks.forEach(tank => {
      const option = document.createElement('option');
      option.value = tank.id;
      option.textContent = `${tank.identificador} (${tank.tipo_carburante}) - Disponible: ${(tank.capacidad_maxima - tank.stock_actual).toFixed(1)} L`;
      refillTankDropdown.appendChild(option);
    });
    refillTankDropdown.value = selectedVal;
  }
}

// ================= FASE 4: REAL-TIME VEHICLE PLATE LOOKUP =================

function handlePlateInput(value) {
  clearTimeout(lookupTimeout);
  
  const cleanPlate = value.trim().toUpperCase();
  if (cleanPlate.length < 3) {
    resetSaleClientCard();
    return;
  }

  lookupTimeout = setTimeout(async () => {
    try {
      const res = await fetch(`/api/clientes/buscar?placa=${encodeURIComponent(cleanPlate)}`);
      
      if (res.ok) {
        // Client found!
        const clientData = await res.json();
        state.activeClient = clientData;
        state.isNewClient = false;
        
        renderClientStatusCard(clientData);
        collapseNewClientForm();
      } else if (res.status === 404) {
        // New client plate!
        const data = await res.json();
        state.activeClient = {
          placa: cleanPlate,
          nombre_completo: '',
          cedula_nit: '',
          tipo_cliente: 'Particular',
          estado: 'Activo',
          quota: {
            promedioSemanal: state.company ? state.company.cupo_base : 50.0,
            limitePermitido: state.company ? (state.company.cupo_base * (1 + state.company.factor_holgura)) : 55.0,
            esClienteNuevo: true
          }
        };
        state.isNewClient = true;
        
        renderNewClientStatusCard(cleanPlate);
        expandNewClientForm();
      }
      
      // Re-trigger validations on quantity input if anything was already typed
      validateVentaQuantity();
    } catch (err) {
      console.error('Error in plate lookup:', err);
    }
  }, 400); // 400ms debounce
}

function renderClientStatusCard(client) {
  const card = document.getElementById('client-validation-status');
  if (!card) return;

  const isSuspended = client.estado === 'Suspendido';
  const badgeClass = isSuspended ? 'red' : 'green';
  const statusLabel = isSuspended ? 'Suspendido' : 'Habilitado';
  const cardClass = isSuspended ? 'suspended' : 'active';
  
  card.className = `validation-card ${cardClass}`;
  card.innerHTML = `
    <div class="status-badge-container">
      <div style="font-weight: 800; font-size: 1.15rem; color: #fff;">${client.placa}</div>
      <span class="badge-pill ${badgeClass}">${statusLabel}</span>
    </div>
    
    <div style="margin-top: 0.25rem;">
      <div style="font-weight: 600; font-size: 0.95rem;">${client.nombre_completo}</div>
      <div style="font-size: 0.8rem; color: var(--text-secondary);">CI/NIT: ${client.cedula_nit} | Tipo: ${client.tipo_cliente}</div>
    </div>

    <div class="quota-stats-grid">
      <div class="quota-stat-box">
        <span>Promedio Semanal (Ps)</span>
        <span style="color: var(--color-diesel);">${client.quota.promedioSemanal.toFixed(2)} L</span>
      </div>
      <div class="quota-stat-box">
        <span>Límite (+Holgura)</span>
        <span style="color: var(--color-success);">${client.quota.limitePermitido.toFixed(2)} L</span>
      </div>
    </div>

    ${isSuspended ? `
      <div class="live-alert-message warning" style="margin-top: 0.5rem;">
        ⛔ CLIENTE SUSPENDIDO. Las ventas están totalmente bloqueadas para este vehículo.
      </div>
    ` : ''}
  `;
}

function renderNewClientStatusCard(placa) {
  const card = document.getElementById('client-validation-status');
  if (!card) return;

  const quota = state.activeClient.quota;

  card.className = `validation-card new`;
  card.innerHTML = `
    <div class="status-badge-container">
      <div style="font-weight: 800; font-size: 1.15rem; color: #fff;">${placa}</div>
      <span class="badge-pill orange">Nuevo</span>
    </div>
    
    <div style="margin-top: 0.25rem;">
      <div style="font-weight: 500; font-size: 0.9rem; color: var(--text-secondary);">El vehículo no está registrado.</div>
      <div style="font-size: 0.8rem; color: var(--color-warning); font-weight: 500;">
        ⚠️ Complete los datos del cliente a la izquierda.
      </div>
    </div>

    <div class="quota-stats-grid">
      <div class="quota-stat-box">
        <span>Cupo Base Inicial</span>
        <span style="color: var(--color-diesel);">${quota.promedioSemanal.toFixed(2)} L</span>
      </div>
      <div class="quota-stat-box">
        <span>Límite (+Holgura)</span>
        <span style="color: var(--color-success);">${quota.limitePermitido.toFixed(2)} L</span>
      </div>
    </div>
  `;
}

function resetSaleClientCard() {
  state.activeClient = null;
  state.isNewClient = false;
  collapseNewClientForm();
  
  const card = document.getElementById('client-validation-status');
  if (card) {
    card.className = 'validation-card idle';
    card.innerHTML = `
      <div style="text-align: center; padding: 2rem 0; color: var(--text-muted);">
        <span style="font-size: 3rem; display: block; margin-bottom: 0.5rem;">🚗</span>
        Digite la placa para verificar el estado y los límites de cupo permitidos.
      </div>
    `;
  }
  
  validateVentaQuantity();
}

function expandNewClientForm() {
  const formSection = document.getElementById('new-client-fields');
  formSection.classList.add('expanded');
  
  // Set required attribute on subfields
  document.getElementById('venta-cliente-nombre').required = true;
  document.getElementById('venta-cliente-cedula').required = true;
}

function collapseNewClientForm() {
  const formSection = document.getElementById('new-client-fields');
  formSection.classList.remove('expanded');
  
  // Remove required attribute
  document.getElementById('venta-cliente-nombre').required = false;
  document.getElementById('venta-cliente-cedula').required = false;
}

// ================= LIVE QUANTITY VALIDATOR =================

function validateVentaQuantity() {
  const qtyInput = document.getElementById('venta-cantidad');
  const alertContainer = document.getElementById('venta-validation-alert');
  const btnProcess = document.getElementById('btn-procesar-venta');
  const tankSelect = document.getElementById('venta-tanque');
  
  if (!qtyInput || !btnProcess) return;

  const qty = parseFloat(qtyInput.value);
  
  // 1. Check if plate is loaded
  if (!state.activeClient) {
    alertContainer.style.display = 'none';
    btnProcess.disabled = true;
    return;
  }

  // 2. Check if client is suspended
  if (state.activeClient.estado === 'Suspendido') {
    alertContainer.className = 'live-alert-message warning';
    alertContainer.innerHTML = '⛔ Transacción denegada: El cliente se encuentra suspendido.';
    alertContainer.style.display = 'flex';
    btnProcess.disabled = true;
    return;
  }

  // 3. Check tank choice and inventory
  let tankStock = 0;
  let selectedTankId = tankSelect.value;
  if (selectedTankId) {
    const tank = state.tanks.find(t => t.id == selectedTankId);
    if (tank) {
      tankStock = tank.stock_actual;
    }
  }

  // 4. Validate numbers
  if (isNaN(qty) || qty <= 0) {
    alertContainer.style.display = 'none';
    btnProcess.disabled = true;
    return;
  }

  const limit = state.activeClient.quota.limitePermitido;

  // Scenario A: Exceeds Limit
  if (qty > limit) {
    alertContainer.className = 'live-alert-message warning';
    alertContainer.innerHTML = `
      <div>
        <strong>⚠️ Excede Límite Excedido:</strong> La cantidad solicitada (${qty} L) supera el cupo máximo permitido (${limit.toFixed(2)} L).
        <button type="button" class="btn btn-secondary btn-small" style="margin-top: 0.5rem; width: auto; display: block;" onclick="autofillMaxLimit(${limit})">
          ⚙️ Ajustar al Límite Máximo (${limit.toFixed(2)} L)
        </button>
      </div>
    `;
    alertContainer.style.display = 'flex';
    btnProcess.disabled = true;
    return;
  }

  // Scenario B: Exceeds Tank stock
  if (selectedTankId && qty > tankStock) {
    alertContainer.className = 'live-alert-message warning';
    alertContainer.innerHTML = `⚠️ <strong>Stock Insuficiente:</strong> El surtidor seleccionado solo cuenta con ${tankStock.toFixed(2)} Litros disponibles.`;
    alertContainer.style.display = 'flex';
    btnProcess.disabled = true;
    return;
  }

  // Scenario C: Perfect Approval
  alertContainer.className = 'live-alert-message success';
  alertContainer.innerHTML = `✓ <strong>Cupo Autorizado:</strong> Venta dentro del límite permitido. Cupo remanente posterior: ${(limit - qty).toFixed(2)} Litros.`;
  alertContainer.style.display = 'flex';
  btnProcess.disabled = false;
}

function handleTankSelectionChange() {
  validateVentaQuantity();
}

function autofillMaxLimit(limit) {
  const qtyInput = document.getElementById('venta-cantidad');
  if (qtyInput) {
    qtyInput.value = Number(limit.toFixed(2));
    validateVentaQuantity();
  }
}

// ================= PROCESS ACTIONS (POST) =================

async function processVenta(event) {
  event.preventDefault();
  
  if (!state.activeClient) return;

  const btnProcess = document.getElementById('btn-procesar-venta');
  btnProcess.disabled = true;
  btnProcess.textContent = 'Procesando...';

  // Gather values
  const placa = document.getElementById('venta-placa').value;
  const tankId = document.getElementById('venta-tanque').value;
  const quantity = document.getElementById('venta-cantidad').value;
  
  let bodyData = {
    placa,
    tanque_id: parseInt(tankId),
    cantidad: parseFloat(quantity)
  };

  // If client is new, append subform data
  if (state.isNewClient) {
    bodyData.nombre_completo = document.getElementById('venta-cliente-nombre').value;
    bodyData.cedula_nit = document.getElementById('venta-cliente-cedula').value;
    bodyData.tipo_cliente = document.getElementById('venta-cliente-tipo').value;
  } else {
    // Existing client - backend searches by CI or Plate. Let's send the existing client properties
    bodyData.nombre_completo = state.activeClient.nombre_completo;
    bodyData.cedula_nit = state.activeClient.cedula_nit;
    bodyData.tipo_cliente = state.activeClient.tipo_cliente;
  }

  try {
    const response = await fetch('/api/ventas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyData)
    });

    const result = await response.json();
    
    if (response.ok) {
      showToast('Venta registrada con éxito.', 'success');
      
      // Render ticket voucher
      renderTicketVoucher(result.venta, result.stock_restante, result.limite_restante);
      openTicketModal();
      
      // Clear venta form & resets
      document.getElementById('venta-form').reset();
      resetSaleClientCard();
      
      // Refresh DB visual states
      await refreshTanks();
      await refreshHistory();
      await refreshClients();
    } else {
      showToast(result.error || 'No se pudo realizar la venta.', 'error');
    }
  } catch (error) {
    console.error('Error processing sale:', error);
    showToast('Error de red al procesar venta.', 'error');
  } finally {
    btnProcess.disabled = false;
    btnProcess.textContent = '⚡ Procesar Venta';
  }
}

async function processIngreso(event) {
  event.preventDefault();
  
  const tankId = document.getElementById('ingreso-tanque').value;
  const quantity = document.getElementById('ingreso-cantidad').value;
  const invoice = document.getElementById('ingreso-factura').value;

  try {
    const response = await fetch('/api/ingresos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tanque_id: parseInt(tankId),
        cantidad: parseFloat(quantity),
        nro_factura: invoice
      })
    });

    const result = await response.json();
    if (response.ok) {
      showToast('Reabastecimiento registrado con éxito.', 'success');
      document.getElementById('ingreso-form').reset();
      
      await refreshTanks();
      await refreshHistory();
    } else {
      showToast(result.error || 'Error al registrar abastecimiento.', 'error');
    }
  } catch (error) {
    console.error('Error processing refill:', error);
    showToast('Error de conexión.', 'error');
  }
}

// ================= COMBO PRINT VOUCHER MODAL =================

function renderTicketVoucher(venta, stockRestante, limiteRestante) {
  const content = document.getElementById('ticket-receipt-content');
  if (!content) return;

  const comp = state.company || { nombre: 'GCM Petrol', nit: '123456789-0', direccion: 'Av. Circunvalación', ciudad: 'Cochabamba', contacto: 'info' };
  const d = new Date(venta.fecha_hora);
  const dateStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString();

  content.innerHTML = `
    <div class="ticket-header">
      <div class="ticket-title">${comp.nombre}</div>
      <div style="font-size: 0.8rem; color: #4b5563;">Estación de Servicio Autorizada</div>
      <div style="font-size: 0.75rem; color: #6b7280; margin-top: 0.2rem;">NIT: ${comp.nit}</div>
      <div style="font-size: 0.75rem; color: #6b7280;">${comp.direccion}, ${comp.ciudad}</div>
    </div>
    
    <div class="ticket-line">
      <span>Nro. Ticket:</span>
      <strong>#${String(venta.id).padStart(6, '0')}</strong>
    </div>
    <div class="ticket-line">
      <span>Fecha/Hora:</span>
      <span>${dateStr}</span>
    </div>
    <div class="ticket-line" style="border-bottom: 1px dashed #d1d5db; padding-bottom: 0.4rem; margin-bottom: 0.4rem;">
      <span>Surtidor:</span>
      <span>${venta.tanque_identificador}</span>
    </div>
    
    <div class="ticket-line">
      <span>Placa:</span>
      <strong>${venta.cliente_placa}</strong>
    </div>
    <div class="ticket-line" style="border-bottom: 1px dashed #d1d5db; padding-bottom: 0.4rem; margin-bottom: 0.4rem;">
      <span>Cliente:</span>
      <span>${venta.cliente_nombre}</span>
    </div>
    
    <div class="ticket-line" style="font-size: 1.05rem; font-weight: 800; margin: 0.25rem 0;">
      <span>CARBURANTE:</span>
      <span>${venta.tipo_carburante.toUpperCase()}</span>
    </div>
    <div class="ticket-line" style="font-size: 1.15rem; font-weight: 800; border-top: 1px solid #111827; border-bottom: 1px solid #111827; padding: 0.25rem 0; margin-bottom: 0.5rem;">
      <span>VOLUMEN DESPACHO:</span>
      <span>${venta.cantidad.toFixed(2)} LTS</span>
    </div>
    
    <div class="ticket-line" style="font-size: 0.75rem; color: #4b5563;">
      <span>Cupo Remanente Semanal:</span>
      <span>${limiteRestante.toFixed(2)} Litros</span>
    </div>
    
    <div class="ticket-footer">
      <div>*** CONTROLADO POR LÍMITE DE CUPO ***</div>
      <div style="margin-top: 0.25rem; font-size: 0.75rem;">¡Gracias por su preferencia!</div>
    </div>
  `;
}

function openTicketModal() {
  document.getElementById('ticket-modal').classList.add('active');
}

function closeTicketModal() {
  document.getElementById('ticket-modal').classList.remove('active');
}

// ================= HISTORY TABLES RENDERING =================

function renderSalesHistory(sales) {
  const tbody = document.getElementById('ventas-history-table-body');
  if (!tbody) return;

  tbody.innerHTML = '';
  if (sales.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted);">No se registran ventas realizadas.</td></tr>`;
    return;
  }

  sales.forEach(sale => {
    const d = new Date(sale.fecha_hora);
    const dateStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString();
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${dateStr}</td>
      <td><strong>${sale.cliente_placa}</strong></td>
      <td>${sale.cliente_nombre}</td>
      <td>${sale.tanque_identificador}</td>
      <td><span class="tank-badge ${sale.tipo_carburante.toLowerCase() === 'gasolina' ? 'gasolina' : 'diesel'}">${sale.tipo_carburante}</span></td>
      <td style="font-weight: 700;">${sale.cantidad.toFixed(2)} L</td>
    `;
    tbody.appendChild(tr);
  });
}

function renderRefillsHistory(refills) {
  const tbody = document.getElementById('ingresos-history-table-body');
  if (!tbody) return;

  tbody.innerHTML = '';
  if (refills.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted);">No se registran ingresos de carburante.</td></tr>`;
    return;
  }

  refills.forEach(refill => {
    const d = new Date(refill.fecha_hora);
    const dateStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString();
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${dateStr}</td>
      <td>${refill.tanque_identificador} (${refill.tipo_carburante})</td>
      <td><code>${refill.nro_factura}</code></td>
      <td style="font-weight: 700; color: var(--color-success);">+ ${refill.cantidad.toFixed(2)} L</td>
    `;
    tbody.appendChild(tr);
  });
}

// ================= CLIENT MANAGEMENT & FILTERING =================

function renderClientsTable(list) {
  const tbody = document.getElementById('clientes-table-body');
  if (!tbody) return;

  tbody.innerHTML = '';
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted);">No se encontraron registros de clientes.</td></tr>`;
    return;
  }

  list.forEach(c => {
    const d = new Date(c.fecha_registro);
    const dateStr = d.toLocaleDateString();
    const isSusp = c.estado === 'Suspendido';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><code>${c.cedula_nit}</code></td>
      <td><strong>${c.nombre_completo}</strong></td>
      <td><strong>${c.placa}</strong></td>
      <td>${c.tipo_cliente}</td>
      <td><span class="badge-pill ${isSusp ? 'red' : 'green'}" style="padding: 0.15rem 0.5rem; font-size: 0.7rem;">${c.estado}</span></td>
      <td>${dateStr}</td>
      <td class="row-actions">
        <button class="action-btn edit" onclick="editClient(${c.id})" title="Editar Cliente">✏️</button>
        <button class="action-btn delete" onclick="deleteClient(${c.id})" title="Eliminar Cliente">🗑️</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function filterClientes(queryText) {
  const q = queryText.toLowerCase().trim();
  if (!q) {
    renderClientsTable(state.clients);
    return;
  }

  const filtered = state.clients.filter(c => 
    c.nombre_completo.toLowerCase().includes(q) || 
    c.placa.toLowerCase().includes(q) || 
    c.cedula_nit.includes(q)
  );
  renderClientsTable(filtered);
}

function openClientModal() {
  document.getElementById('modal-client-id').value = '';
  document.getElementById('modal-client-form').reset();
  document.getElementById('client-modal-title').textContent = 'Registrar Cliente';
  document.getElementById('btn-modal-client-submit').textContent = 'Registrar';
  document.getElementById('client-modal').classList.add('active');
}

function closeClientModal() {
  document.getElementById('client-modal').classList.remove('active');
}

async function editClient(id) {
  try {
    const res = await fetch(`/api/clientes/${id}`);
    if (res.ok) {
      const client = await res.json();
      document.getElementById('modal-client-id').value = client.id;
      document.getElementById('modal-client-nombre').value = client.nombre_completo;
      document.getElementById('modal-client-cedula').value = client.cedula_nit;
      document.getElementById('modal-client-placa').value = client.placa;
      document.getElementById('modal-client-tipo').value = client.tipo_cliente;
      document.getElementById('modal-client-estado').value = client.estado;
      
      document.getElementById('client-modal-title').textContent = 'Modificar Cliente';
      document.getElementById('btn-modal-client-submit').textContent = 'Guardar Cambios';
      document.getElementById('client-modal').classList.add('active');
    }
  } catch (error) {
    console.error('Error fetching client details:', error);
  }
}

async function submitClientModal(event) {
  event.preventDefault();
  
  const id = document.getElementById('modal-client-id').value;
  const nombre_completo = document.getElementById('modal-client-nombre').value;
  const cedula_nit = document.getElementById('modal-client-cedula').value;
  const placa = document.getElementById('modal-client-placa').value;
  const tipo_cliente = document.getElementById('modal-client-tipo').value;
  const estado = document.getElementById('modal-client-estado').value;

  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/clientes/${id}` : '/api/clientes';

  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre_completo, cedula_nit, placa, tipo_cliente, estado })
    });

    const result = await res.json();
    if (res.ok) {
      showToast(result.message, 'success');
      closeClientModal();
      await refreshClients();
    } else {
      showToast(result.error || 'Ocurrió un error en el registro.', 'error');
    }
  } catch (error) {
    console.error('Error submitting client modal:', error);
    showToast('Error de red.', 'error');
  }
}

async function deleteClient(id) {
  if (!confirm('¿Está seguro de que desea eliminar a este cliente? Esto podría eliminar su historial de compras en cascada.')) {
    return;
  }

  try {
    const res = await fetch(`/api/clientes/${id}`, { method: 'DELETE' });
    const result = await res.json();
    if (res.ok) {
      showToast(result.message, 'success');
      await refreshClients();
      await refreshHistory(); // History might cascade delete
    } else {
      showToast(result.error || 'No se pudo eliminar el cliente.', 'error');
    }
  } catch (error) {
    console.error('Error deleting client:', error);
    showToast('Error de conexión.', 'error');
  }
}

// ================= TANK MANAGEMENT (ADD/EDIT) =================

function openTankModal() {
  document.getElementById('modal-tank-id').value = '';
  document.getElementById('modal-tank-form').reset();
  document.getElementById('tank-modal-title').textContent = 'Crear Tanque / Surtidor';
  document.getElementById('btn-modal-tank-submit').textContent = 'Crear';
  document.getElementById('tank-modal').classList.add('active');
}

function closeTankModal() {
  document.getElementById('tank-modal').classList.remove('active');
}

async function editTank(id) {
  try {
    const res = await fetch(`/api/tanques/${id}`);
    if (res.ok) {
      const tank = await res.json();
      document.getElementById('modal-tank-id').value = tank.id;
      document.getElementById('modal-tank-identificador').value = tank.identificador;
      document.getElementById('modal-tank-tipo').value = tank.tipo_carburante;
      document.getElementById('modal-tank-capacidad').value = tank.capacidad_maxima;
      document.getElementById('modal-tank-stockminimo').value = tank.stock_minimo;
      
      document.getElementById('tank-modal-title').textContent = 'Modificar Parámetros de Tanque';
      document.getElementById('btn-modal-tank-submit').textContent = 'Guardar Parámetros';
      document.getElementById('tank-modal').classList.add('active');
    }
  } catch (error) {
    console.error('Error fetching tank details:', error);
  }
}

async function submitTankModal(event) {
  event.preventDefault();

  const id = document.getElementById('modal-tank-id').value;
  const identificador = document.getElementById('modal-tank-identificador').value;
  const tipo_carburante = document.getElementById('modal-tank-tipo').value;
  const capacidad_maxima = parseFloat(document.getElementById('modal-tank-capacidad').value);
  const stock_minimo = parseFloat(document.getElementById('modal-tank-stockminimo').value);

  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/tanques/${id}` : '/api/tanques';

  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identificador, tipo_carburante, capacidad_maxima, stock_minimo })
    });

    const result = await res.json();
    if (res.ok) {
      showToast(result.message, 'success');
      closeTankModal();
      await refreshTanks();
    } else {
      showToast(result.error || 'Ocurrió un error en el registro.', 'error');
    }
  } catch (error) {
    console.error('Error submitting tank modal:', error);
    showToast('Error de red.', 'error');
  }
}

async function deleteTank(id) {
  if (!confirm('¿Está seguro de que desea eliminar este tanque? Esto es irreversible.')) {
    return;
  }

  try {
    const res = await fetch(`/api/tanques/${id}`, { method: 'DELETE' });
    const result = await res.json();
    if (res.ok) {
      showToast(result.message, 'success');
      await refreshTanks();
    } else {
      showToast(result.error || 'No se pudo eliminar el tanque.', 'error');
    }
  } catch (error) {
    console.error('Error deleting tank:', error);
    showToast('Error de red.', 'error');
  }
}

function renderTanksTable() {
  const tbody = document.getElementById('tanques-table-body');
  if (!tbody) return;

  tbody.innerHTML = '';
  
  state.tanks.forEach(tank => {
    const colorClass = tank.tipo_carburante.toLowerCase() === 'gasolina' ? 'gasolina' : 'diesel';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${tank.identificador}</strong></td>
      <td><span class="tank-badge ${colorClass}">${tank.tipo_carburante}</span></td>
      <td>${tank.capacidad_maxima.toLocaleString()} L</td>
      <td>${tank.stock_minimo.toLocaleString()} L</td>
      <td style="font-weight: 700;">${tank.stock_actual.toLocaleString()} L</td>
      <td>
        <span class="badge-pill ${tank.alerta_stock ? 'red' : 'green'}" style="padding: 0.15rem 0.5rem; font-size: 0.7rem;">
          ${tank.alerta_stock ? 'CRÍTICO' : 'SEGURO'}
        </span>
      </td>
      <td class="row-actions">
        <button class="action-btn edit" onclick="editTank(${tank.id})" title="Editar Parámetros">⚙️</button>
        <button class="action-btn delete" onclick="deleteTank(${tank.id})" title="Eliminar Tanque">🗑️</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// Intercept getTanques to also render the table representation inside the tab
const originalRenderTanks = renderTanksRealtimeGrid;
renderTanksRealtimeGrid = function() {
  originalRenderTanks();
  renderTanksTable();
};

// ================= CONFIGURATION VIEW INTERACTION =================

function populateConfigForm() {
  if (!state.company) return;
  document.getElementById('config-nombre').value = state.company.nombre;
  document.getElementById('config-nit').value = state.company.nit;
  document.getElementById('config-contacto').value = state.company.contacto;
  document.getElementById('config-direccion').value = state.company.direccion;
  document.getElementById('config-ciudad').value = state.company.ciudad;
  document.getElementById('config-holgura').value = state.company.factor_holgura;
  document.getElementById('config-cupobase').value = state.company.cupo_base;
  document.getElementById('config-stockalerta').value = state.company.stock_minimo_alerta;
}

async function saveCompanyConfig(event) {
  event.preventDefault();

  const nombre = document.getElementById('config-nombre').value;
  const nit = document.getElementById('config-nit').value;
  const contacto = document.getElementById('config-contacto').value;
  const direccion = document.getElementById('config-direccion').value;
  const ciudad = document.getElementById('config-ciudad').value;
  const factor_holgura = parseFloat(document.getElementById('config-holgura').value);
  const cupo_base = parseFloat(document.getElementById('config-cupobase').value);
  const stock_minimo_alerta = parseFloat(document.getElementById('config-stockalerta').value);

  try {
    const res = await fetch('/api/empresa', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre,
        nit,
        contacto,
        direccion,
        ciudad,
        factor_holgura,
        cupo_base,
        stock_minimo_alerta
      })
    });

    const result = await res.json();
    if (res.ok) {
      showToast(result.message, 'success');
      state.company = result.empresa;
      document.getElementById('header-company-name').textContent = state.company.nombre;
    } else {
      showToast(result.error || 'Error al guardar la configuración.', 'error');
    }
  } catch (error) {
    console.error('Error saving config:', error);
    showToast('Error de red.', 'error');
  }
}
