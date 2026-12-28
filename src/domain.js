export const EXPENSE_CATEGORIES = ['Combustível', 'Manutenção mecânica', 'Auto elétrica', 'Documentação/multas'];
export const NAV_ITEMS = [
  ['dashboard', 'Painel'], ['vehicles', 'Veículos'], ['plans', 'Plano preventivo'],
  ['history', 'Histórico'], ['expenses', 'Despesas'], ['orders', 'Ordens e pagamentos'],
  ['reports', 'Relatórios'], ['settings', 'Configurações'],
];

const day = 86_400_000;
export function maintenanceStatus({ dueDate, dueKm, currentKm, today = new Date(), leadDays = 30, leadKm = 1000 }) {
  const now = new Date(today); now.setHours(0, 0, 0, 0);
  const deadline = dueDate ? new Date(`${dueDate}T00:00:00`) : null;
  const dateExpired = deadline && deadline < now;
  const dateSoon = deadline && deadline >= now && deadline.getTime() - now.getTime() <= leadDays * day;
  const hasDueKm = dueKm !== undefined && dueKm !== null && dueKm !== '';
  const hasCurrentKm = currentKm !== undefined && currentKm !== null && currentKm !== '';
  const kmExpired = hasDueKm && hasCurrentKm && Number.isFinite(Number(dueKm)) && Number.isFinite(Number(currentKm)) && Number(currentKm) >= Number(dueKm);
  const kmSoon = hasDueKm && hasCurrentKm && Number.isFinite(Number(dueKm)) && Number.isFinite(Number(currentKm)) && !kmExpired && Number(dueKm) - Number(currentKm) <= leadKm;
  if (dateExpired || kmExpired) return 'Vencida';
  if (dateSoon || kmSoon) return 'Programar';
  if (!dueDate && (dueKm === undefined || dueKm === null || dueKm === '')) return 'Sem referência';
  return 'Em dia';
}

export function missingVehicleFields(vehicle) {
  const missing = [];
  if (!vehicle.model?.trim()) missing.push('marca e modelo');
  if (!vehicle.registration?.trim()) missing.push('titular do registro');
  if (vehicle.kind !== 'Maquinário' && !vehicle.plate?.trim()) missing.push('placa');
  if (vehicle.kind === 'Maquinário' && !vehicle.plate?.trim() && !vehicle.assetCode?.trim()) missing.push('placa ou patrimônio');
  if (vehicle.currentKm === undefined || vehicle.currentKm === null || vehicle.currentKm === '') missing.push('quilometragem atual');
  return missing;
}

export function addVehicle(vehicles, draft) {
  const normalized = draft.plate?.replace(/\W/g, '').toUpperCase();
  if (normalized && vehicles.some(v => v.plate?.replace(/\W/g, '').toUpperCase() === normalized)) {
    throw new Error('Já existe um cadastro com esta placa.');
  }
  if (!draft.model?.trim() || !draft.registration?.trim()) throw new Error('Informe modelo e titular do registro.');
  return [...vehicles, { ...draft, id: draft.id || crypto.randomUUID(), plate: normalized || '', docs: draft.docs || [] }];
}

export function updateVehicle(vehicles, vehicleId, draft) {
  const normalized = draft.plate?.replace(/\W/g, '').toUpperCase();
  if (normalized && vehicles.some(v => v.id !== vehicleId && v.plate?.replace(/\W/g, '').toUpperCase() === normalized)) {
    throw new Error('Já existe um cadastro com esta placa.');
  }
  if (!draft.model?.trim() || !draft.registration?.trim()) throw new Error('Informe modelo e titular do registro.');
  return vehicles.map(vehicle => vehicle.id === vehicleId ? { ...vehicle, ...draft, plate: normalized || '' } : vehicle);
}

export function unlinkDocument(vehicle, documentId) {
  return { ...vehicle, docs: (vehicle.docs || []).filter(doc => doc.id !== documentId) };
}

export function filterExpenses(expenses, category = 'Todas as categorias') {
  return category === 'Todas as categorias' ? expenses : expenses.filter(expense => expense.category === category);
}

export function expenseTotals(expenses, categories = EXPENSE_CATEGORIES) {
  return Object.fromEntries(categories.map(category => [category,
    expenses.filter(item => item.category === category).reduce((sum, item) => sum + Number(item.amount || 0), 0),
  ]));
}

export function completeOrder(order, { services = [], payment = null, date, km, supplierId, type = '' }) {
  if (!order?.id) throw new Error('Ordem de serviço inválida.');
  if (!services.length) throw new Error('Adicione ao menos um serviço realizado.');
  const paymentId = payment ? crypto.randomUUID() : null;
  const records = services.map(service => ({
    id: crypto.randomUUID(), orderId: order.id, vehicleId: order.vehicleId,
    date, km: km ?? null, supplierId: supplierId ?? order.supplierId ?? null, type,
    service: service.name.trim(), category: service.category,
    cost: Number(service.cost || 0), paymentId,
  }));
  const updatedOrder = { ...order, status: 'Concluída', completedAt: date, serviceIds: records.map(record => record.id), paymentId };
  const paymentRecord = payment ? { id: paymentId, orderIds: [order.id], date: payment.date, amount: Number(payment.amount), method: payment.method || '', serviceIds: records.map(record => record.id), expenseIds: [] } : null;
  return { order: updatedOrder, records, payment: paymentRecord };
}

export function makePaymentRecord({ id, reference = '', date, amount, method = '', orderIds = [], serviceIds = [], expenseIds = [], attachment = null }) {
  return {
    id: id || crypto.randomUUID(), reference, date, amount: Number(amount), method,
    orderIds: [...new Set(orderIds)], serviceIds: [...new Set(serviceIds)],
    expenseIds: [...new Set(expenseIds)], attachment,
  };
}

export function dashboardCounts(vehicles, plans, orders, today = new Date()) {
  const statuses = plans.map(plan => maintenanceStatus({ ...plan, today }));
  return {
    vehicles: vehicles.length,
    expired: statuses.filter(status => status === 'Vencida').length,
    schedule: statuses.filter(status => status === 'Programar').length,
    onTrack: statuses.filter(status => status === 'Em dia').length,
    noReference: statuses.filter(status => status === 'Sem referência').length,
    incompleteVehicles: vehicles.filter(vehicle => missingVehicleFields(vehicle).length).length,
    openOrders: orders.filter(order => order.status !== 'Concluída').length,
  };
}
