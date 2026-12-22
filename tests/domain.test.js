import test from 'node:test';
import assert from 'node:assert/strict';
import { addVehicle, completeOrder, dashboardCounts, expenseTotals, filterExpenses, maintenanceStatus, makePaymentRecord, missingVehicleFields, unlinkDocument, updateVehicle } from '../src/domain.js';

test('classifica vencimento por data e por km', () => {
  const today = new Date('2026-12-22T12:00:00');
  assert.equal(maintenanceStatus({ dueDate: '2026-12-21', today }), 'Vencida');
  assert.equal(maintenanceStatus({ dueDate: '2027-01-02', today, leadDays: 30 }), 'Programar');
  assert.equal(maintenanceStatus({ dueDate: '2026-12-22', today, leadDays: 30 }), 'Programar');
  assert.equal(maintenanceStatus({ dueDate: '2027-04-01', today }), 'Em dia');
  assert.equal(maintenanceStatus({ dueKm: 50000, currentKm: 49500, today, leadKm: 1000 }), 'Programar');
  assert.equal(maintenanceStatus({ dueKm: 50000, currentKm: 50000, today }), 'Vencida');
  assert.equal(maintenanceStatus({ today }), 'Sem referência');
});

test('evita duplicar placa e aponta os campos incompletos', () => {
  const existing = [{ id: 'a', plate: 'ABC1D23' }];
  assert.throws(() => addVehicle(existing, { model: 'Caminhão', plate: 'ABC-1D23', registration: 'Granja UM' }), /Já existe/);
  assert.throws(() => updateVehicle([...existing, { id: 'b', plate: 'XYZ1234' }], 'b', { model: 'Van', plate: 'ABC1D23', registration: 'Diego' }), /Já existe/);
  assert.deepEqual(missingVehicleFields({ model: 'Van', registration: 'Diego', plate: 'XYZ9Z99' }), ['quilometragem atual']);
});

test('desvincula apenas o documento solicitado', () => {
  const vehicle = { docs: [{ id: 'doc1' }, { id: 'doc2' }] };
  assert.deepEqual(unlinkDocument(vehicle, 'doc1').docs.map(doc => doc.id), ['doc2']);
  assert.equal(vehicle.docs.length, 2);
});

test('filtra despesas e totaliza cada categoria', () => {
  const expenses = [
    { category: 'Combustível', amount: 200 },
    { category: 'Auto elétrica', amount: 500 },
    { category: 'Auto elétrica', amount: 50 },
  ];
  assert.equal(filterExpenses(expenses, 'Auto elétrica').length, 2);
  assert.equal(expenseTotals(expenses)['Auto elétrica'], 550);
});

test('uma ordem pode gerar vários serviços ligados a um pagamento só', () => {
  const result = completeOrder({ id: 'os-1', vehicleId: 'v-1', status: 'Aberta' }, {
    date: '2026-12-22', services: [
      { name: 'Troca de óleo', category: 'Manutenção mecânica', cost: 300 },
      { name: 'Filtro', category: 'Manutenção mecânica', cost: 100 },
    ], payment: { date: '2026-12-22', amount: 400, method: 'Pix' },
  });
  assert.equal(result.order.status, 'Concluída');
  assert.equal(result.records.length, 2);
  assert.equal(new Set(result.records.map(record => record.paymentId)).size, 1);
  assert.equal(result.payment.serviceIds.length, 2);
  assert.equal(result.records.reduce((sum, record) => sum + record.cost, 0), 400);
});

test('um pagamento pode vincular várias ordens, manutenções e despesas sem repetir vínculos', () => {
  const payment = makePaymentRecord({ date: '2026-12-22', amount: 800, orderIds: ['os1', 'os1', 'os2'], serviceIds: ['m1', 'm2'], expenseIds: ['e1'] });
  assert.deepEqual(payment.orderIds, ['os1', 'os2']);
  assert.deepEqual(payment.serviceIds, ['m1', 'm2']);
  assert.equal(payment.expenseIds.length, 1);
  assert.equal(payment.amount, 800);
});

test('painel resume planos, pendências e ordens abertas', () => {
  const counts = dashboardCounts([{ model: 'Van', registration: 'Diego', plate: 'ABC1234' }], [
    { dueDate: '2026-12-20' }, { dueDate: '2027-05-01' }, { dueKm: 30000, currentKm: 29000 },
  ], [{ status: 'Aberta' }, { status: 'Concluída' }], new Date('2026-12-22'));
  assert.equal(counts.expired, 1);
  assert.equal(counts.schedule, 1);
  assert.equal(counts.onTrack, 1);
  assert.equal(counts.openOrders, 1);
  assert.equal(counts.incompleteVehicles, 1);
});
