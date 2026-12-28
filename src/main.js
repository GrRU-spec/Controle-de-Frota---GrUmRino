import { addVehicle, completeOrder, dashboardCounts, EXPENSE_CATEGORIES, expenseTotals, filterExpenses, maintenanceStatus, makePaymentRecord, missingVehicleFields, NAV_ITEMS, unlinkDocument, updateVehicle } from './domain.js';
import { exportAttachments, getAttachment, importAttachments, saveAttachment } from './files.js';
import { readVehicleDocument } from './recognition.js';

const KEY = 'controle-frota-v1';
const app = document.querySelector('#app');
const nav = document.querySelector('#navigation');
const dialog = document.querySelector('#dialog');
const toastNode = document.querySelector('#toast');
const today = () => new Date().toISOString().slice(0, 10);
const id = () => crypto.randomUUID();
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const datePt = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString('pt-BR') : '—';
const initial = { vehicles: [], plans: [], orders: [], maintenance: [], expenses: [], payments: [], suppliers: [], holders: ['Granja UM', 'Diego', 'João', 'Giovanni', 'Talita', 'Outros'], categories: [...EXPENSE_CATEGORIES], maintenanceTypes: ['Preventiva', 'Corretiva'], services: ['Alinhamento e balanceamento', 'Filtro de ar do motor', 'Filtro de cabine', 'Filtro de combustível', 'Fluido de arrefecimento', 'Inspeção da correia de acessórios', 'Inspeção da suspensão e direção', 'Inspeção de luzes e sinalização', 'Inspeção dos freios', 'Inspeção e calibragem dos pneus', 'Lavagem', 'Manutenção elétrica', 'Revisão periódica', 'Rodízio de pneus', 'Troca de óleo e filtro', 'Troca de pastilhas de freio', 'Troca de pneus', 'Verificação da bateria'], settings: { leadDays: 30, leadKm: 1000 } };
let state = load();
let expenseFilter = 'Todas as categorias';
function load() {
  try { const saved = JSON.parse(localStorage.getItem(KEY) || '{}'); return { ...structuredClone(initial), ...saved, holders: saved.holders || structuredClone(initial.holders), categories: saved.categories || structuredClone(initial.categories), maintenanceTypes: saved.maintenanceTypes || structuredClone(initial.maintenanceTypes) }; }
  catch { return structuredClone(initial); }
}
function persist() { localStorage.setItem(KEY, JSON.stringify(state)); }
function notify(message) { toastNode.textContent = message; toastNode.classList.add('visible'); setTimeout(() => toastNode.classList.remove('visible'), 2500); }
function vehicleName(vehicleId) { const v = state.vehicles.find(item => item.id === vehicleId); return v ? `${v.plate || v.assetCode || 'Sem identificação'} · ${v.model}` : 'Veículo não selecionado'; }
function supplierName(supplierId) { return state.suppliers.find(item => item.id === supplierId)?.name || '—'; }
function vehicleOptions(selected = '') { return `<option value="">Selecione</option>${state.vehicles.map(v => `<option value="${v.id}" ${v.id === selected ? 'selected' : ''}>${esc(vehicleName(v))}</option>`).join('')}`; }
function supplierOptions() { return `<option value="">Selecionar, se houver</option>${state.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}`; }
function pageHeader(title, subtitle, actions = '') { return `<header class="page-header"><div><h1>${title}</h1><p>${subtitle}</p></div><div class="header-actions">${actions}</div></header>`; }
function button(label, action, primary = false, extra = '') { return `<button class="button ${primary ? 'primary' : ''}" data-action="${action}" ${extra}>${label}</button>`; }
function card(title, body, className = '', attrs = '') { return `<section class="card ${className}" ${attrs}><h2>${title}</h2>${body}</section>`; }

function renderNav(active) {
  nav.innerHTML = NAV_ITEMS.map(([key, label]) => `<a href="#${key}" class="nav-link ${key === active ? 'active' : ''}"><span aria-hidden="true">${({ dashboard: '▦', vehicles: '♧', plans: '▣', history: '◴', expenses: '▤', orders: '▧', reports: '▤', settings: '⚙' })[key]}</span>${label}</a>`).join('');
}
function render() {
  const page = location.hash.slice(1).split('?')[0] || 'dashboard';
  renderNav(page);
  const views = { dashboard: renderDashboard, vehicles: renderVehicles, plans: renderPlans, history: renderHistory, expenses: renderExpenses, orders: renderOrders, reports: renderReports, settings: renderSettings, suppliers: renderSuppliers, services: renderServices };
  app.innerHTML = (views[page] || renderDashboard)();
}
function renderDashboard() {
  const counts = dashboardCounts(state.vehicles, state.plans, state.orders);
  const missingSuppliers = state.suppliers.filter(s => !s.email || !s.phone).length;
  const latest = state.plans.slice(0, 4);
  return `${pageHeader('Controle de frota', 'Planeje as revisões da sua frota e acompanhe as prioridades.', `${button('+ &nbsp; Abrir ordem de serviço', 'add-order')} ${button('+ &nbsp; Registrar manutenção', 'add-maintenance', true)}`)}
    <section class="hero"><div><h2>${counts.expired ? `${counts.expired} vencimento(s) exigem atenção` : 'Nenhum vencimento em alerta'}</h2><p>${counts.vehicles} veículos cadastrados · ${state.plans.length} planos acompanhados</p></div><div class="date-position">Posição em<strong>${datePt(today())}</strong></div></section>
    <div class="stat-grid">${[['Vencidas', counts.expired, 'Ação imediata', 'danger'], ['Programar', counts.schedule, 'Dentro da antecedência', 'warning'], ['Em dia', counts.onTrack, 'Fora da faixa de aviso', 'success'], ['Sem referência', counts.noReference, 'Dados a completar', 'neutral']].map(([label, value, hint, color]) => `<button class="stat-card" data-action="filter-plans" data-status="${label}"><span>${label}<i class="dot ${color}"></i></span><strong>${value}</strong><small>${hint}</small></button>`).join('')}</div>
    ${card('Pendências da frota', `<div class="pending-grid"><button data-action="nav" data-page="vehicles">▧ &nbsp; Veículos com cadastro incompleto <b>${counts.incompleteVehicles}</b></button><button data-action="nav" data-page="suppliers">▤ &nbsp; Fornecedores com cadastro incompleto <b>${missingSuppliers}</b></button><button data-action="nav" data-page="orders">◷ &nbsp; Ordens de serviço em aberto <b>${counts.openOrders}</b></button></div>`)}
    ${card('Vencimento de documentos', `<p>Documentos vencidos ou com prazo nos próximos 30 dias.</p>${state.vehicles.some(v => (v.docs || []).some(d => d.dueDate)) ? `<div class="compact-list">${state.vehicles.flatMap(v => (v.docs || []).filter(d => d.dueDate).map(d => `<div>${esc(vehicleName(v))} · ${esc(d.name)} · ${datePt(d.dueDate)}</div>`)).join('')}</div>` : '<p class="empty-inline">Nenhum documento com vencimento cadastrado em alerta.</p>'}`)}
    <div class="dashboard-lower">${card('Fila de manutenção', `<div class="filter-row"><input aria-label="Buscar veículo" placeholder="Buscar placa ou modelo" data-filter="plan-search"><select aria-label="Filtrar veículo" data-filter="plan-vehicle"><option value="">Todos os veículos</option>${state.vehicles.map(v => `<option value="${v.id}">${esc(vehicleName(v))}</option>`).join('')}</select><select aria-label="Filtrar situação" data-filter="plan-status"><option value="">Todas as situações</option>${['Vencida', 'Programar', 'Em dia', 'Sem referência'].map(x => `<option>${x}</option>`).join('')}</select></div><div id="dashboard-plan-table">${renderPlanRows(latest)}</div>`)}${card('Situação dos planos', `<div class="donut">${state.plans.length}<small>planos</small></div>${[['Vencidas', counts.expired], ['Programar', counts.schedule], ['Em dia', counts.onTrack], ['Sem referência', counts.noReference]].map(([name, count]) => `<div class="legend"><span>${name}</span><b>${count}</b></div>`).join('')}`)}</div>`;
}
function renderVehicles() {
  return `${pageHeader('Veículos e maquinário', 'Consulte os cadastros por titular do registro e por setor.', `${button('Editar titulares', 'manage-holders')} ${button('+ &nbsp; Adicionar manualmente', 'add-vehicle')} ${button('⇧ &nbsp; Cadastrar por documento', 'upload-vehicle', true)}`)}${card('Cadastros por titular', `<div class="filter-row"><input placeholder="Buscar placa, patrimônio ou modelo" data-filter="vehicle-search"><select data-filter="vehicle-owner"><option value="">Todos os titulares</option>${state.holders.map(x => `<option>${esc(x)}</option>`).join('')}</select><select data-filter="vehicle-sector"><option value="">Todos os setores</option>${[...new Set(state.vehicles.map(v => v.sector))].filter(Boolean).map(x => `<option>${esc(x)}</option>`).join('')}</select></div>${state.vehicles.length ? `<div class="table-wrap"><table><thead><tr><th>Identificação</th><th>Setor</th><th>Hodômetro atual</th><th>Planos</th><th>Atenção</th><th>Ação</th></tr></thead><tbody>${state.vehicles.map(v => `<tr data-owner="${esc(v.registration)}" data-sector="${esc(v.sector)}"><td><strong>${esc(v.plate || v.assetCode || 'Sem identificação')}</strong><br>${esc(v.model)}<br><small>${esc(v.description || '')} · ${v.kind || 'Veículo'}</small><br><small>Titular: ${esc(v.registration)}</small><br><button class="text-button" data-action="documents" data-id="${v.id}">Documentos (${(v.docs || []).length})</button></td><td>${esc(v.sector || '—')}</td><td>${v.currentKm ? `${v.currentKm} km` : '—'}</td><td>${state.plans.filter(p => p.vehicleId === v.id).length}</td><td>${missingVehicleFields(v).length ? `Falta: ${esc(missingVehicleFields(v).join(', '))}` : '—'}</td><td><button class="icon-button" aria-label="Editar ${esc(v.plate)}" data-action="edit-vehicle" data-id="${v.id}">✎</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state">Nenhum veículo cadastrado. Adicione manualmente ou carregue um documento.</div>'}`)}`;
}
function renderPlanRows(plans = state.plans) {
  if (!plans.length) return '<div class="empty-state">Nenhum plano preventivo cadastrado.</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Veículo</th><th>Serviço</th><th>Próxima data</th><th>Próximo km</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${plans.map(plan => { const status = maintenanceStatus({ ...plan, today: new Date(), leadDays: state.settings.leadDays, leadKm: state.settings.leadKm }); return `<tr data-status="${status}" data-vehicle="${plan.vehicleId}"><td>${esc(vehicleName(plan.vehicleId))}</td><td>${esc(plan.service)}</td><td>${datePt(plan.dueDate)}</td><td>${plan.dueKm || '—'}</td><td><span class="pill">${status}</span></td><td><button class="text-button" data-action="execute-plan" data-id="${plan.id}">Registrar execução</button></td></tr>`; }).join('')}</tbody></table></div>`;
}
function renderPlans() { return `${pageHeader('Plano preventivo', 'Escolha os serviços de cada veículo e registre as execuções para recalcular os vencimentos.', `${button('⚙ &nbsp; Serviços de manutenção', 'nav', false, 'data-page="services"')} ${button('+ &nbsp; Adicionar plano', 'add-plan', true)}`)}${card('Planos preventivos', `<p>Registre a execução de um serviço para atualizar os próximos limites.</p><div class="filter-row"><input placeholder="Buscar placa, patrimônio ou serviço" data-filter="plans-search"><select data-filter="plans-vehicle"><option value="">Todos os veículos</option>${state.vehicles.map(v => `<option value="${v.id}">${esc(vehicleName(v))}</option>`).join('')}</select><select data-filter="plans-status"><option value="">Todas as situações</option>${['Vencida', 'Programar', 'Em dia', 'Sem referência'].map(x => `<option>${x}</option>`).join('')}</select></div><div id="plan-table">${renderPlanRows()}</div>`)}`; }
function renderHistory() { return `${pageHeader('Histórico', 'Acompanhe as manutenções realizadas e seus custos por veículo.', `${button('Fornecedores', 'nav', false, 'data-page="suppliers"')} ${button('Ordens e pagamentos', 'nav', false, 'data-page="orders"')} ${button('+ &nbsp; Registrar manutenção', 'add-maintenance', true)}`)}${card(`Serviços realizados <small>${state.maintenance.length} registros · Custo total ${brl(state.maintenance.reduce((s, m) => s + Number(m.cost || 0), 0))}</small>`, state.maintenance.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Veículo</th><th>Tipo</th><th>Serviço</th><th>Fornecedor</th><th>Peças</th><th>Garantia</th><th>Mão de obra</th><th>Custo</th></tr></thead><tbody>${state.maintenance.map(m => `<tr><td>${datePt(m.date)}</td><td>${esc(vehicleName(m.vehicleId))}</td><td>${esc(m.type || '—')}</td><td>${esc(m.service)}</td><td>${esc(supplierName(m.supplierId))}</td><td>${esc(m.parts || '—')}</td><td>${esc(m.warranty || '—')}</td><td>${esc(m.labor || '—')}</td><td>${brl(m.cost)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state">Nenhum serviço registrado. Cadastre uma execução para atualizar o histórico e o plano preventivo.</div>')}`; }
function renderExpenses() {
  const expenses = filterExpenses(state.expenses, expenseFilter);
  const totals = expenseTotals(state.expenses, state.categories);
  return `${pageHeader('Despesas', 'Os custos das manutenções aparecem aqui automaticamente. Lance gastos avulsos, como abastecimentos e multas.', `${button('Fornecedores', 'nav', false, 'data-page="suppliers"')} ${button('Ordens e pagamentos', 'nav', false, 'data-page="orders"')} ${button('+ &nbsp; Lançar despesa', 'add-expense', true)}`)}<div class="stat-grid expenses-grid">${state.categories.map(category => `<button class="stat-card" data-action="expense-filter" data-category="${esc(category)}"><span>${esc(category)}</span><strong>${brl(totals[category])}</strong></button>`).join('')}</div>${card('Lançamentos de despesas', `<div class="filter-row"><input placeholder="Buscar identificação ou descrição" data-filter="expenses-search"><select data-filter="expenses-category"><option ${expenseFilter === 'Todas as categorias' ? 'selected' : ''}>Todas as categorias</option>${state.categories.map(c => `<option ${expenseFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>${expenses.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Veículo</th><th>Categoria</th><th>Descrição</th><th>Fornecedor</th><th>Valor</th></tr></thead><tbody>${expenses.map(e => `<tr><td>${datePt(e.date)}</td><td>${esc(vehicleName(e.vehicleId))}</td><td>${esc(e.category)}</td><td>${esc(e.description)}</td><td>${esc(supplierName(e.supplierId))}</td><td>${brl(e.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state">Nenhuma despesa registrada. Compras de peças podem ser lançadas aqui sem criar uma manutenção.</div>'}`)}`;
}
function renderOrders() { return `${pageHeader('Ordens e pagamentos', 'Acompanhe os pedidos de manutenção e vincule serviços executados, despesas e comprovantes.', `${button('+ &nbsp; Abrir ordem de serviço', 'add-order', true)} ${button('⇧ &nbsp; Anexar comprovante', 'add-payment')}`)}${card(`Ordens de serviço <small>${state.orders.filter(o => o.status !== 'Concluída').length} ordens pendentes</small>`, state.orders.length ? `<div class="order-list">${state.orders.map(o => `<article class="order"><div><strong>${esc(o.code)}${o.title ? ` · ${esc(o.title)}` : ''}</strong><small>${datePt(o.date)}</small><span class="pill">${o.status}</span><p>${esc(vehicleName(o.vehicleId))} · ${esc(supplierName(o.supplierId))}</p><p>${esc(o.description)}</p><details><summary>Ver vínculos</summary><p>Serviços: ${(o.serviceIds || []).length} · Pagamentos: ${(o.paymentIds || (o.paymentId ? [o.paymentId] : [])).length}</p><p>Anexos: ${(o.files || []).map(f => esc(f.name)).join(', ') || 'nenhum'}</p></details></div><div class="row-actions">${o.status !== 'Concluída' ? button('Registrar execução', 'complete-order', true, `data-id="${o.id}"`) : '<span class="success-text">Concluída</span>'}</div></article>`).join('')}</div>` : '<div class="empty-state">Nenhuma ordem de serviço. Abra uma ordem prévia para acompanhar os pedidos.</div>')}${card('Pagamentos', state.payments.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Identificação</th><th>Ordens/serviços/despesas vinculadas</th><th>Valor</th></tr></thead><tbody>${state.payments.map(p => `<tr><td>${datePt(p.date)}</td><td>${esc(p.reference || 'Pagamento')}</td><td>${(p.orderIds || []).length} ordem(ns) · ${(p.serviceIds || []).length} serviço(s) · ${(p.expenseIds || []).length} despesa(s)</td><td>${brl(p.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-inline">Nenhum pagamento cadastrado.</p>')}`; }
function renderReports() { return `${pageHeader('Relatórios de manutenção', 'Consulte o que foi feito e o que está programado para cada veículo.', '<button class="button" onclick="window.print()">⇩ &nbsp; Imprimir ou salvar PDF</button>')}<section class="card"><div class="filter-row"><label>Veículo ou maquinário<select data-filter="report-vehicle"><option value="">Todos os veículos</option>${state.vehicles.map(v => `<option value="${v.id}">${esc(vehicleName(v))}</option>`).join('')}</select></label><label>Manutenções desde<input type="date" data-filter="report-start"></label><label>Manutenções até<input type="date" data-filter="report-end"></label></div></section><div id="report-cards">${state.vehicles.map(v => card(`${esc(vehicleName(v))} · ${esc(v.sector || '')}`, `<p>${esc(v.registration || '')} · Hodômetro atual ${v.currentKm || '—'}</p><h3>Próximos vencimentos</h3>${state.plans.filter(p => p.vehicleId === v.id).map(p => `<p>${esc(p.service)} · ${maintenanceStatus(p)} · ${datePt(p.dueDate)} · ${p.dueKm || '—'} km</p>`).join('') || '<p>Nenhum plano preventivo cadastrado.</p>'}<h3>Manutenções realizadas</h3>${state.maintenance.filter(m => m.vehicleId === v.id).map(m => `<p class="report-maintenance" data-date="${m.date || ''}">${datePt(m.date)} · ${esc(m.service)} · ${brl(m.cost)} · ${esc(supplierName(m.supplierId))} · Peças: ${esc(m.parts || '—')} · Garantia: ${esc(m.warranty || '—')} · Mão de obra: ${esc(m.labor || '—')}</p>`).join('') || '<p>Nenhuma manutenção no período selecionado.</p>'}`, '', `data-report-vehicle="${v.id}"`)).join('') || '<section class="card empty-state">Cadastre um veículo para montar relatórios por veículo.</section>'}</div>`; }
function renderSuppliers() { return `${pageHeader('Fornecedores', 'Cadastre quem vende peças ou realiza serviços.', button('+ &nbsp; Cadastrar fornecedor', 'add-supplier', true))}${card('Fornecedores e prestadores', state.suppliers.length ? `<div class="order-list">${state.suppliers.map(s => `<article class="order"><div><strong>${esc(s.name)}</strong><p>${esc(s.type || 'Peças e serviços')}</p><details><summary>Ver dados cadastrais</summary><p>CNPJ/CPF: ${esc(s.document || '—')} · Contato: ${esc(s.phone || '—')} · E-mail: ${esc(s.email || '—')}</p></details></div>${button('Editar cadastro', 'edit-supplier', false, `data-id="${s.id}"`)}</article>`).join('')}</div>` : '<div class="empty-state">Nenhum fornecedor cadastrado.</div>')}`; }
function renderServices() { return `${pageHeader('Serviços de manutenção', 'Consulte a lista inicial de serviços ou cadastre um novo.', `${button('Voltar ao plano preventivo', 'nav', false, 'data-page="plans"')} ${button('+ &nbsp; Cadastrar serviço', 'add-service', true)}`)}${card(`Catálogo de serviços <small>${state.services.length} serviços disponíveis</small>`, `<input placeholder="Buscar serviço" data-filter="service-search"><div class="simple-list">${state.services.map(service => `<div>${esc(service)} <span>${state.plans.filter(p => p.service === service).length} plano(s)</span></div>`).join('')}</div>`)}`; }
function renderSettings() { return `${pageHeader('Configurações', 'Ajuste alertas e cadastre categorias de despesas e tipos de manutenção.')}
    <div class="settings-grid">${card('Alertas preventivos', `<p>Um serviço entra em Programar quando chega a uma destas antecedências.</p><form id="settings-form"><label>Dias de antecedência<input name="leadDays" type="number" min="0" value="${state.settings.leadDays}"></label><label>Km de antecedência<input name="leadKm" type="number" min="0" value="${state.settings.leadKm}"></label><button class="button primary">Salvar alertas</button></form>`)}${card('Categorias de despesas', `<p>As categorias cadastradas aparecem no lançamento, nos filtros e no painel de despesas.</p><form id="category-form" class="inline-form"><label>Nova categoria<input name="category" placeholder="Ex.: Pneus" required maxlength="50"></label><button class="button primary">Adicionar categoria</button></form><div class="simple-list">${state.categories.map(c => `<div>${esc(c)} <span>Categoria ativa</span></div>`).join('')}</div>`)}${card('Tipos de serviço', `<p>Escolha um tipo ao registrar cada manutenção. O catálogo de serviços fica na área Plano preventivo.</p><form id="maintenance-type-form" class="inline-form"><label>Novo tipo<input name="maintenanceType" placeholder="Ex.: Inspeção" required maxlength="50"></label><button class="button primary">Adicionar tipo</button></form><div class="simple-list">${state.maintenanceTypes.map(t => `<div>${esc(t)} <span>Tipo ativo</span></div>`).join('')}</div>`)}${card('Dados da frota', '<p>Baixe uma cópia JSON dos dados salvos neste navegador. Anexos são guardados localmente no IndexedDB.</p><div class="button-row"><button class="button" data-action="backup">⇩ &nbsp; Baixar cópia</button><label class="button file-button">⇧ &nbsp; Restaurar cópia<input type="file" accept="application/json" data-action="restore" hidden></label></div>')}</div>${card('Armazenamento e acesso', '<p>Esta reconstrução ainda usa armazenamento local do navegador. Para sincronizar a frota entre usuários, é necessário conectar uma base de dados e configurar autenticação no servidor.</p>')}`; }

function modal(title, subtitle, content) {
  dialog.innerHTML = `<form id="modal-form"><div class="modal-head"><div><h2>${title}</h2><p>${subtitle}</p></div><button type="button" class="icon-button" data-action="close" aria-label="Fechar">×</button></div><div class="modal-body">${content}</div><div class="modal-foot"><button type="button" class="button" data-action="close">Cancelar</button><button class="button primary">Salvar</button></div></form>`;
  dialog.showModal();
}
function openVehicle(editId) {
  const v = state.vehicles.find(item => item.id === editId) || {};
  modal(editId ? 'Editar veículo' : 'Adicionar veículo', 'Envie um documento para preencher os campos reconhecidos automaticamente. Confira os dados e informe o setor.', `<input type="hidden" name="id" value="${esc(v.id || '')}"><div class="form-grid"><label>Marca e modelo<input name="model" required value="${esc(v.model)}"></label><label>Placa<input name="plate" value="${esc(v.plate)}"></label><label>Tipo<select name="kind"><option ${v.kind !== 'Maquinário' ? 'selected' : ''}>Veículo</option><option ${v.kind === 'Maquinário' ? 'selected' : ''}>Maquinário</option></select></label><label>Patrimônio<input name="assetCode" value="${esc(v.assetCode)}"></label><label>Descrição<input name="description" value="${esc(v.description)}"></label><label>Cor<input name="color" value="${esc(v.color)}"></label><label>Ano de fabricação<input name="manufactureYear" type="number" value="${esc(v.manufactureYear)}"></label><label>Ano modelo<input name="modelYear" type="number" value="${esc(v.modelYear)}"></label><label>Quilometragem atual<input name="currentKm" type="number" value="${esc(v.currentKm)}"></label><label>Titular do registro<input name="registration" required list="owners" value="${esc(v.registration)}"><datalist id="owners"><option>Granja UM</option><option>Diego</option><option>João</option><option>Giovanni</option><option>Talita</option><option>Outros</option></datalist></label><label>Setor<input name="sector" value="${esc(v.sector)}"></label><label class="wide">Documento (PDF ou foto)<input name="file" type="file" accept=".pdf,image/*" data-action="vehicle-document"><small class="helper" data-role="document-status">O arquivo é lido no navegador; revise os campos antes de salvar.</small></label></div>`); dialog.querySelector('#modal-form').dataset.kind = 'vehicle';
}
function openPlan() { modal('Adicionar plano preventivo', 'Use os intervalos do manual do veículo. Quando os dois forem preenchidos, vale o primeiro a vencer.', `<div class="form-grid"><label>Veículo ou maquinário<select name="vehicleId" required>${vehicleOptions()}</select></label><label>Serviço de manutenção<select name="service" required><option value="">Selecione</option>${state.services.map(s => `<option>${esc(s)}</option>`).join('')}</select></label><label>A cada (km)<input name="everyKm" type="number"></label><label>A cada (meses)<input name="everyMonths" type="number"></label><label>Data de referência inicial<input name="lastDate" type="date"></label><label>Km de referência inicial<input name="lastKm" type="number"></label></div>`); }
function openOrder() { const code = `OS-${String(state.orders.length + 1).padStart(6, '0')}`; modal('Abrir ordem de serviço', `Registre o pedido quando chegar. Vincule serviços à medida que forem realizados. · ${code}`, `<input type="hidden" name="code" value="${code}"><div class="form-grid"><label>Assunto (opcional)<input name="title"></label><label>Data de abertura<input name="date" type="date" value="${today()}" required></label><label>Veículo ou maquinário<select name="vehicleId" required>${vehicleOptions()}</select></label><label>Fornecedor ou prestador<select name="supplierId">${supplierOptions()}</select></label><label>Prazo previsto<input name="deadline" type="date"></label><label class="wide">O que precisa ser feito<textarea name="description" rows="3" required></textarea></label><label class="wide">PDF ou foto da ordem<input name="file" type="file" accept=".pdf,image/*"></label></div>`); }
function openExpense() { modal('Lançar despesa', 'Informe o veículo ou maquinário e a categoria do gasto.', `<div class="form-grid"><label>Veículo ou maquinário<select name="vehicleId" required>${vehicleOptions()}</select></label><label>Categoria da despesa<select name="category" required>${state.categories.map(c => `<option>${esc(c)}</option>`).join('')}</select></label><label>Fornecedor ou prestador<select name="supplierId">${supplierOptions()}</select></label><label>Data<input name="date" type="date" value="${today()}" required></label><label>Valor (R$)<input name="amount" type="number" step="0.01" min="0" required></label><label>Descrição<input name="description" required></label><label class="wide">Observações<textarea name="note"></textarea></label><label class="wide">Comprovante PDF ou foto<input name="file" type="file" accept=".pdf,image/*"></label></div>`); }
function openMaintenance(planId, orderId) { const plan = state.plans.find(p => p.id === planId); const order = state.orders.find(o => o.id === orderId); modal('Registrar manutenção', 'Vincule uma manutenção a um plano para recalcular o próximo vencimento.', `<input type="hidden" name="planId" value="${esc(planId || '')}"><input type="hidden" name="orderId" value="${esc(orderId || '')}"><div class="form-grid"><label>Veículo ou maquinário<select name="vehicleId" required>${vehicleOptions(order?.vehicleId || plan?.vehicleId || '')}</select></label><label>Tipo<select name="type">${state.maintenanceTypes.map(t => `<option>${esc(t)}</option>`).join('')}</select></label><label>Plano preventivo<select name="selectedPlan"><option value="">Sem vínculo</option>${state.plans.map(p => `<option value="${p.id}" ${p.id === planId ? 'selected' : ''}>${esc(vehicleName(p.vehicleId))} · ${esc(p.service)}</option>`).join('')}</select></label><label>Fornecedor ou prestador<select name="supplierId">${supplierOptions()}</select></label><label>Serviço de manutenção<input name="service" value="${esc(plan?.service || order?.title || '')}" required></label><label>Data<input type="date" name="date" value="${today()}" required></label><label>Km no serviço<input type="number" name="km"></label><label>Custo (R$)<input type="number" step="0.01" min="0" name="cost"></label><label>Categoria da despesa<select name="category">${state.categories.filter(c => c !== state.categories[0]).map(c => `<option>${esc(c)}</option>`).join('')}</select></label><label>Peças trocadas<input name="parts"></label><label>Garantia<input name="warranty"></label><label>Mão de obra<input name="labor"></label><label class="wide">Observações<textarea name="note"></textarea></label></div>`); }
function openCompleteOrder(orderId) { const order = state.orders.find(o => o.id === orderId); if (!order) return; modal(`Registrar execução · ${esc(order.code)}`, 'Uma ordem pode gerar vários serviços e um pagamento pode cobrir vários itens.', `<input type="hidden" name="orderId" value="${order.id}"><p>${esc(vehicleName(order.vehicleId))} · ${esc(order.description)}</p><div class="form-grid"><label>Data da execução<input type="date" name="date" value="${today()}" required></label><label>Km no serviço<input type="number" name="km"></label><label>Fornecedor<select name="supplierId">${supplierOptions()}</select></label><label>Tipo de serviço<select name="type">${state.maintenanceTypes.map(t => `<option>${esc(t)}</option>`).join('')}</select></label><label>Serviços realizados (um por linha)<textarea name="services" rows="4" required placeholder="Troca de óleo\nFiltro de óleo"></textarea></label><label>Categoria dos serviços<select name="category">${state.categories.filter(c => c !== state.categories[0]).map(c => `<option>${esc(c)}</option>`).join('')}</select></label><label>Custo total (R$)<input type="number" name="cost" step="0.01" min="0"></label><label>Data do pagamento (opcional)<input type="date" name="paymentDate"></label><label>Valor pago<input type="number" name="paymentAmount" step="0.01" min="0"></label><label>Forma de pagamento<input name="paymentMethod"></label><label>Comprovante de pagamento<input type="file" name="file" accept=".pdf,image/*"></label></div>`); }
function openSupplier(editId) { const s = state.suppliers.find(x => x.id === editId) || {}; modal(editId ? 'Editar fornecedor' : 'Cadastrar fornecedor', 'Cadastre quem vende peças ou realiza serviços.', `<input type="hidden" name="id" value="${s.id || ''}"><div class="form-grid"><label>Nome / razão social<input name="name" required value="${esc(s.name)}"></label><label>CNPJ ou CPF<input name="document" value="${esc(s.document)}"></label><label>Contato<input name="phone" value="${esc(s.phone)}"></label><label>E-mail<input type="email" name="email" value="${esc(s.email)}"></label><label>Endereço<input name="address" value="${esc(s.address)}"></label><label>Tipo<select name="type"><option>Peças e serviços</option><option>Peças</option><option>Serviços</option></select></label><label class="wide">Documento do fornecedor (PDF ou foto)<input name="file" type="file" accept=".pdf,image/*"></label></div><p class="helper">O arquivo é anexado ao cadastro. A leitura automática e a consulta por CNPJ precisam de um serviço de servidor; não estão ativas.</p>`); }

async function handleForm(form) {
  const data = Object.fromEntries(new FormData(form));
  const file = form.querySelector('[name="file"]')?.files?.[0];
  if (file && file.size > 10 * 1024 * 1024) throw new Error('O arquivo deve ter até 10 MB.');
  const attachment = file ? await saveAttachment(file) : null;
  switch (form.dataset.kind) {
    case 'vehicle': {
      const draft = { ...data, currentKm: data.currentKm === '' ? null : Number(data.currentKm), manufactureYear: Number(data.manufactureYear) || null, modelYear: Number(data.modelYear) || null, docs: state.vehicles.find(v => v.id === data.id)?.docs || [] };
      if (attachment) draft.docs.push({ ...attachment, name: file.name, dueDate: '' });
      if (data.id) state.vehicles = updateVehicle(state.vehicles, data.id, draft); else state.vehicles = addVehicle(state.vehicles, draft);
      break;
    }
    case 'plan': state.plans.push({ id: id(), vehicleId: data.vehicleId, service: data.service, everyKm: Number(data.everyKm) || null, everyMonths: Number(data.everyMonths) || null, lastKm: Number(data.lastKm) || null, lastDate: data.lastDate || null, dueKm: Number(data.lastKm) && Number(data.everyKm) ? Number(data.lastKm) + Number(data.everyKm) : null, dueDate: data.lastDate && Number(data.everyMonths) ? addMonths(data.lastDate, Number(data.everyMonths)) : '' }); break;
    case 'order': state.orders.push({ id: id(), code: data.code, title: data.title, date: data.date, deadline: data.deadline, vehicleId: data.vehicleId, supplierId: data.supplierId, description: data.description, status: 'Aberta', files: attachment ? [attachment] : [], serviceIds: [] }); break;
    case 'expense': state.expenses.push({ id: id(), vehicleId: data.vehicleId, category: data.category, supplierId: data.supplierId, date: data.date, amount: Number(data.amount), description: data.description, note: data.note, attachment }); break;
    case 'supplier': {
      const value = { id: data.id || id(), name: data.name, document: data.document, phone: data.phone, email: data.email, address: data.address, type: data.type, attachment: attachment || state.suppliers.find(s => s.id === data.id)?.attachment || null };
      if (data.id) state.suppliers = state.suppliers.map(s => s.id === data.id ? value : s); else state.suppliers.push(value);
      break;
    }
    case 'holders': {
      const previous = state.holders;
      const next = [...new Set([...new FormData(form).getAll('holder').map(value => value.trim()).filter(Boolean), data.newHolder?.trim()].filter(Boolean))];
      for (let index = 0; index < previous.length; index++) {
        if (previous[index] !== next[index] && next[index]) state.vehicles.forEach(vehicle => { if (vehicle.registration === previous[index]) vehicle.registration = next[index]; });
      }
      state.holders = next;
      break;
    }
    case 'maintenance': {
      const order = state.orders.find(o => o.id === data.orderId);
      const record = { id: id(), orderId: data.orderId || null, vehicleId: data.vehicleId, type: data.type, service: data.service, date: data.date, km: Number(data.km) || null, supplierId: data.supplierId, cost: Number(data.cost) || 0, category: data.category, parts: data.parts, warranty: data.warranty, labor: data.labor, note: data.note };
      state.maintenance.push(record);
      if (record.cost) state.expenses.push({ id: id(), vehicleId: record.vehicleId, category: record.category, supplierId: record.supplierId, date: record.date, amount: record.cost, description: record.service, maintenanceId: record.id });
      const plan = state.plans.find(p => p.id === data.selectedPlan);
      if (plan) { plan.lastDate = record.date; plan.lastKm = record.km; plan.dueDate = plan.everyMonths ? addMonths(record.date, plan.everyMonths) : ''; plan.dueKm = plan.everyKm && record.km ? record.km + plan.everyKm : null; }
      if (order) { order.status = 'Concluída'; order.serviceIds = [record.id]; }
      break;
    }
    case 'complete-order': {
      const order = state.orders.find(o => o.id === data.orderId);
      const serviceNames = data.services.split('\n').map(s => s.trim()).filter(Boolean);
      const total = Number(data.cost) || 0;
      const services = serviceNames.map((name, index) => ({ name, category: data.category, cost: serviceNames.length ? total / serviceNames.length : 0 }));
      const completion = completeOrder(order, { services, date: data.date, km: Number(data.km) || null, supplierId: data.supplierId, type: data.type, payment: data.paymentAmount ? { date: data.paymentDate || data.date, amount: Number(data.paymentAmount), method: data.paymentMethod, settlesTotal: Number(data.paymentAmount) === total } : null });
      state.orders = state.orders.map(o => o.id === order.id ? completion.order : o);
      state.maintenance.push(...completion.records);
      const createdExpenses = completion.records.filter(r => r.cost).map(r => ({ id: id(), vehicleId: r.vehicleId, category: r.category, supplierId: r.supplierId, date: r.date, amount: r.cost, description: r.service, maintenanceId: r.id, orderId: r.orderId, paymentId: r.paymentId }));
      state.expenses.push(...createdExpenses);
      if (completion.payment) {
        completion.payment.expenseIds = createdExpenses.map(e => e.id);
        state.orders.find(o => o.id === order.id).paymentIds = [completion.payment.id];
        completion.records.forEach(record => { record.paymentIds = [completion.payment.id]; });
        state.payments.push({ ...completion.payment, reference: order.code, attachment });
      } else if (attachment) state.orders.find(o => o.id === order.id).files.push(attachment);
      break;
    }
    case 'service': if (!data.service?.trim()) throw new Error('Informe o nome do serviço.'); else if (!state.services.some(s => s.toLowerCase() === data.service.trim().toLowerCase())) state.services.push(data.service.trim()); break;
    default: throw new Error('Formulário desconhecido.');
  }
  persist(); dialog.close(); render(); notify('Registro salvo.');
}
function addMonths(date, months) { const d = new Date(`${date}T00:00:00`); d.setMonth(d.getMonth() + months); return d.toISOString().slice(0, 10); }

document.addEventListener('click', async event => {
  const target = event.target.closest('[data-action]'); if (!target) return;
  const action = target.dataset.action;
  if (action === 'nav') { location.hash = target.dataset.page; return; }
  if (action === 'close') { dialog.close(); return; }
  if (action === 'add-vehicle' || action === 'upload-vehicle') { openVehicle(); return; }
  if (action === 'edit-vehicle') { openVehicle(target.dataset.id); return; }
  if (action === 'add-plan') { openPlan(); return; }
  if (action === 'add-order') { openOrder(); return; }
  if (action === 'add-expense') { openExpense(); return; }
  if (action === 'add-maintenance') { openMaintenance(); return; }
  if (action === 'execute-plan') { openMaintenance(target.dataset.id); return; }
  if (action === 'complete-order') { openCompleteOrder(target.dataset.id); return; }
  if (action === 'add-supplier') { openSupplier(); return; }
  if (action === 'edit-supplier') { openSupplier(target.dataset.id); return; }
  if (action === 'add-service') { modal('Cadastrar serviço', 'O serviço ficará disponível no catálogo e na busca dos planos.', '<label>Nome do serviço<input name="service" required></label>'); return; }
  if (action === 'manage-holders') { modal('Titulares do registro', 'Edite os nomes disponíveis no cadastro de veículos.', `<div class="form-grid">${state.holders.map((holder, index) => `<label>Titular ${index + 1}<input name="holder" value="${esc(holder)}"></label>`).join('')}<label>Novo titular<input name="newHolder"></label></div>`); dialog.querySelector('#modal-form').dataset.kind = 'holders'; return; }
  if (action === 'documents') { const vehicle = state.vehicles.find(v => v.id === target.dataset.id); modal('Documentos do veículo', esc(vehicleName(vehicle.id)), (vehicle.docs || []).map(doc => `<div class="doc-row"><span>${esc(doc.name)}</span><button type="button" class="button" data-action="unlink-document" data-vehicle="${vehicle.id}" data-id="${doc.id}">Desvincular</button><button type="button" class="button" data-action="download-file" data-id="${doc.id}">Baixar</button></div>`).join('') || '<p>Nenhum documento anexado.</p>'); return; }
  if (action === 'unlink-document') { const vehicle = state.vehicles.find(v => v.id === target.dataset.vehicle); vehicle.docs = unlinkDocument(vehicle, target.dataset.id).docs; persist(); render(); notify('Documento desvinculado.'); return; }
  if (action === 'download-file') { const stored = await getAttachment(target.dataset.id); if (stored) { const link = document.createElement('a'); link.href = URL.createObjectURL(stored.blob); link.download = stored.name; link.click(); URL.revokeObjectURL(link.href); } return; }
  if (action === 'expense-filter') { expenseFilter = target.dataset.category; location.hash = 'expenses'; render(); return; }
  if (action === 'filter-plans') { location.hash = 'plans'; render(); document.querySelector('[data-filter="plans-status"]').value = target.dataset.status; filterPlanTable(); return; }
  if (action === 'backup') { const attachmentIds = findAttachmentIds(state); const files = await exportAttachments(attachmentIds); const blob = new Blob([JSON.stringify({ ...state, files }, null, 2)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `controle-frota-${today()}.json`; link.click(); URL.revokeObjectURL(link.href); return; }
  if (action === 'add-payment') { modal('Comprovante de pagamento', 'Marque todos os itens cobertos por este pagamento. O comprovante será guardado no navegador.', `<div class="form-grid"><label>Identificação do pagamento<input name="reference"></label><label>Data do pagamento<input name="date" type="date" value="${today()}" required></label><label>Valor pago (R$)<input name="amount" type="number" step="0.01" required></label><label>Forma de pagamento<input name="method"></label><label class="wide">PDF ou foto<input name="file" type="file" accept=".pdf,image/*"></label><fieldset class="wide link-list"><legend>Ordens de serviço</legend>${state.orders.map(o => `<label><input type="checkbox" name="orderIds" value="${o.id}">${o.code} · ${datePt(o.date)}</label>`).join('') || '<span>Nenhuma ordem cadastrada.</span>'}</fieldset><fieldset class="wide link-list"><legend>Manutenções</legend>${state.maintenance.map(m => `<label><input type="checkbox" name="serviceIds" value="${m.id}">${datePt(m.date)} · ${esc(m.service)} · ${brl(m.cost)}</label>`).join('') || '<span>Nenhuma manutenção cadastrada.</span>'}</fieldset><fieldset class="wide link-list"><legend>Despesas e peças</legend>${state.expenses.map(e => `<label><input type="checkbox" name="expenseIds" value="${e.id}">${datePt(e.date)} · ${esc(e.description)} · ${brl(e.amount)}</label>`).join('') || '<span>Nenhuma despesa cadastrada.</span>'}</fieldset></div>`); dialog.querySelector('#modal-form').dataset.kind = 'payment'; return; }
});

document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id === 'settings-form') { event.preventDefault(); state.settings = Object.fromEntries(new FormData(form)); state.settings.leadDays = Number(state.settings.leadDays); state.settings.leadKm = Number(state.settings.leadKm); persist(); render(); notify('Alertas salvos.'); return; }
  if (form.id === 'category-form' || form.id === 'maintenance-type-form') {
    event.preventDefault();
    const data = new FormData(form);
    const field = form.id === 'category-form' ? 'category' : 'maintenanceType';
    const list = form.id === 'category-form' ? state.categories : state.maintenanceTypes;
    const value = String(data.get(field) || '').trim();
    if (!value) return;
    if (list.some(item => item.toLocaleLowerCase('pt-BR') === value.toLocaleLowerCase('pt-BR'))) { notify('Esse nome já está cadastrado.'); return; }
    list.push(value); persist(); render(); notify(form.id === 'category-form' ? 'Categoria adicionada.' : 'Tipo de serviço adicionado.'); return;
  }
  if (form.id !== 'modal-form') return;
  event.preventDefault();
  if (form.dataset.kind === 'vehicle' && form.dataset.documentReading === 'true') { notify('Aguarde a leitura do documento terminar.'); return; }
  const submitter = event.submitter;
  const title = dialog.querySelector('h2')?.textContent || '';
  if (!form.dataset.kind) form.dataset.kind = ({ 'Adicionar veículo': 'vehicle', 'Editar veículo': 'vehicle', 'Adicionar plano preventivo': 'plan', 'Abrir ordem de serviço': 'order', 'Lançar despesa': 'expense', 'Cadastrar fornecedor': 'supplier', 'Editar fornecedor': 'supplier', 'Cadastrar serviço': 'service' })[title] || (title.startsWith('Registrar execução') ? 'complete-order' : title === 'Registrar manutenção' ? 'maintenance' : '');
  if (form.dataset.kind === 'payment') { const data = Object.fromEntries(new FormData(form)); const payload = new FormData(form); const file = form.querySelector('[name="file"]').files[0]; if (file && file.size > 10 * 1024 * 1024) { notify('O arquivo deve ter até 10 MB.'); return; } const attachment = file ? await saveAttachment(file) : null; const payment = makePaymentRecord({ reference: data.reference, date: data.date, amount: data.amount, method: data.method, orderIds: payload.getAll('orderIds'), serviceIds: payload.getAll('serviceIds'), expenseIds: payload.getAll('expenseIds'), attachment }); state.payments.push(payment); state.orders.forEach(order => { if (payment.orderIds.includes(order.id)) order.paymentIds = [...new Set([...(order.paymentIds || []), payment.id])]; }); state.maintenance.forEach(record => { if (payment.serviceIds.includes(record.id)) record.paymentIds = [...new Set([...(record.paymentIds || []), payment.id])]; }); state.expenses.forEach(expense => { if (payment.expenseIds.includes(expense.id)) expense.paymentIds = [...new Set([...(expense.paymentIds || []), payment.id])]; }); persist(); dialog.close(); render(); notify('Pagamento registrado.'); return; }
  try { await handleForm(form); } catch (error) { notify(error.message || 'Não foi possível salvar.'); }
});

document.addEventListener('input', event => {
  if (event.target.dataset.filter === 'expenses-search') applyExpenseFilters();
  if (event.target.dataset.filter?.startsWith('plans-') || event.target.dataset.filter?.startsWith('plan-')) filterPlanTable();
  if (event.target.dataset.filter === 'service-search') { const term = event.target.value.toLowerCase(); document.querySelectorAll('.simple-list > div').forEach(row => row.hidden = !row.textContent.toLowerCase().includes(term)); }
  if (event.target.dataset.filter?.startsWith('vehicle-')) applyVehicleFilters();
  if (event.target.dataset.filter?.startsWith('report-')) applyReportFilters();
});
document.addEventListener('change', async event => {
  if (event.target.dataset.action === 'vehicle-document' && event.target.files[0]) {
    const form = event.target.closest('form');
    const status = form.querySelector('[data-role="document-status"]');
    const file = event.target.files[0];
    if (file.size > 10 * 1024 * 1024) { status.textContent = 'O arquivo deve ter até 10 MB.'; return; }
    form.dataset.documentReading = 'true';
    status.setAttribute('aria-live', 'polite');
    status.textContent = 'Iniciando leitura…';
    try {
      const fields = await readVehicleDocument(file, message => { status.textContent = message; });
      for (const [name, value] of Object.entries(fields)) {
        const input = form.elements.namedItem(name);
        if (input && value) input.value = value;
      }
      form.dataset.documentReading = 'false';
      status.textContent = `Leitura concluída: ${Object.keys(fields).length} campo(s) preenchido(s). Confira os dados; informe o setor manualmente.`;
    } catch (error) {
      form.dataset.documentReading = 'false';
      status.textContent = error.message || 'Não consegui ler o documento. Preencha os dados manualmente e mantenha o anexo.';
    }
  }
  if (event.target.dataset.action === 'restore' && event.target.files[0]) restoreBackup(event.target.files[0]);
  if (event.target.dataset.filter === 'expenses-category') { expenseFilter = event.target.value; applyExpenseFilters(); }
  if (event.target.dataset.filter?.startsWith('plans-') || event.target.dataset.filter?.startsWith('plan-')) filterPlanTable();
  if (event.target.dataset.filter?.startsWith('vehicle-')) applyVehicleFilters();
  if (event.target.dataset.filter?.startsWith('report-')) applyReportFilters();
});
function filterPlanTable() {
  const vehicle = document.querySelector('[data-filter="plans-vehicle"], [data-filter="plan-vehicle"]')?.value || '';
  const status = document.querySelector('[data-filter="plans-status"], [data-filter="plan-status"]')?.value || '';
  const search = document.querySelector('[data-filter="plans-search"], [data-filter="plan-search"]')?.value.toLowerCase() || '';
  const plans = state.plans.filter(p => (!vehicle || p.vehicleId === vehicle) && (!status || maintenanceStatus(p) === status) && (!search || `${vehicleName(p.vehicleId)} ${p.service}`.toLowerCase().includes(search)));
  const table = document.querySelector('#plan-table, #dashboard-plan-table'); if (table) table.innerHTML = renderPlanRows(plans);
}
function applyVehicleFilters() {
  const search = document.querySelector('[data-filter="vehicle-search"]')?.value.toLowerCase() || '';
  const owner = document.querySelector('[data-filter="vehicle-owner"]')?.value || '';
  const sector = document.querySelector('[data-filter="vehicle-sector"]')?.value || '';
  document.querySelectorAll('#app tbody tr[data-owner]').forEach(row => { row.hidden = (owner && row.dataset.owner !== owner) || (sector && row.dataset.sector !== sector) || (search && !row.textContent.toLowerCase().includes(search)); });
}
function applyExpenseFilters() {
  const search = document.querySelector('[data-filter="expenses-search"]')?.value.toLowerCase() || '';
  document.querySelectorAll('#app .table-wrap tbody tr').forEach(row => { row.hidden = Boolean(search && !row.textContent.toLowerCase().includes(search)); });
}
function applyReportFilters() {
  const vehicleId = document.querySelector('[data-filter="report-vehicle"]')?.value || '';
  const start = document.querySelector('[data-filter="report-start"]')?.value || '';
  const end = document.querySelector('[data-filter="report-end"]')?.value || '';
  document.querySelectorAll('[data-report-vehicle]').forEach(section => {
    section.hidden = Boolean(vehicleId && section.dataset.reportVehicle !== vehicleId);
    section.querySelectorAll('.report-maintenance').forEach(row => { row.hidden = Boolean((start && row.dataset.date < start) || (end && row.dataset.date > end)); });
  });
}
function findAttachmentIds(value, ids = new Set()) {
  if (Array.isArray(value)) value.forEach(item => findAttachmentIds(item, ids));
  else if (value && typeof value === 'object') {
    if (value.id && value.name && value.type && Number.isFinite(Number(value.size))) ids.add(value.id);
    Object.values(value).forEach(item => findAttachmentIds(item, ids));
  }
  return [...ids];
}
async function restoreBackup(file) {
  try {
    const backup = JSON.parse(await file.text());
    await importAttachments(backup.files || []);
    delete backup.files;
    state = { ...structuredClone(initial), ...backup, holders: backup.holders || structuredClone(initial.holders) };
    persist(); render(); notify('Cópia restaurada.');
  } catch { notify('Arquivo de cópia inválido.'); }
}
window.addEventListener('hashchange', render);
render();
