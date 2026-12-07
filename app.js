/* EduTransit - prototipo. Datos en localStorage (sin backend). */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2 });
const KEY = 'edutransit_db', GPS = 'edutransit_gps';

/* ---------- Datos ---------- */
function seed() {
  const a1 = uid(), a2 = uid(), v1 = uid();
  return {
    alumnos: [
      { id: a1, nombre: 'Sofía Ramírez', grado: '3° A', tutor: 'Laura Ramírez', telefono: '5512345678' },
      { id: a2, nombre: 'Diego Torres', grado: '5° B', tutor: 'Miguel Torres', telefono: '5598765432' }
    ],
    vehiculos: [{ id: v1, placas: 'ABC-123', modelo: 'Toyota HiAce 2022', capacidad: 15, estatus: 'Activo', conductor: 'Juan Pérez', telConductor: '5555555555' }],
    rutas: [{ id: uid(), nombre: 'Ruta Norte Matutina', vehiculoId: v1, alumnoIds: [a1, a2] }],
    cargos: [
      { id: uid(), alumnoId: a1, concepto: 'Mensualidad Octubre', monto: 1200, pagado: true, fechaPago: '2026-10-05' },
      { id: uid(), alumnoId: a1, concepto: 'Mensualidad Noviembre', monto: 1200, pagado: false },
      { id: uid(), alumnoId: a2, concepto: 'Mensualidad Noviembre', monto: 1200, pagado: false }
    ]
  };
}
let db = JSON.parse(localStorage.getItem(KEY) || 'null') || seed();
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const sesion = { rol: 'admin', alumnoId: null };
const alumno = id => db.alumnos.find(a => a.id === id);
const vehiculo = id => db.vehiculos.find(v => v.id === id);
const rutaDe = id => db.rutas.find(r => r.alumnoIds.includes(id));
const adeudo = id => db.cargos.filter(c => c.alumnoId === id && !c.pagado).reduce((s, c) => s + Number(c.monto), 0);

/* ---------- Navegación y perfiles ---------- */
function ir(v) {
  $$('.vista').forEach(s => s.classList.toggle('visible', s.id === 'v-' + v));
  $$('nav button').forEach(b => b.classList.toggle('activo', b.dataset.vista === v));
  if (v === 'gps') { initMap(); setTimeout(() => map.invalidateSize(), 50); }
}
function aplicarRol() {
  sesion.rol = $('#rol').value;
  const sel = $('#hijo');
  sel.hidden = sesion.rol !== 'padre';
  sel.innerHTML = db.alumnos.map(a => `<option value="${a.id}">Tutor de: ${esc(a.nombre)}</option>`).join('');
  if (sesion.rol === 'padre') sesion.alumnoId = sel.value || null;
  $$('nav button').forEach(b => b.hidden = !b.dataset.roles.split(' ').includes(sesion.rol));
  $('#btn-simular').hidden = sesion.rol === 'padre'; // solo el conductor/admin controla la ruta
  render();
  ir($$('nav button').find(b => !b.hidden).dataset.vista);
}
$('#rol').onchange = aplicarRol;
$('#hijo').onchange = e => { sesion.alumnoId = e.target.value; render(); };
$$('nav button').forEach(b => b.onclick = () => ir(b.dataset.vista));

/* ---------- Render ---------- */
const tabla = (cols, filas) => filas.length
  ? `<table><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>${filas.join('')}</table>` : '<p>Sin registros.</p>';
const acciones = (col, id) => `<button class="chico" data-act="edit" data-col="${col}" data-id="${id}">Editar</button>
  <button class="chico peligro" data-act="del" data-col="${col}" data-id="${id}">Borrar</button>`;

function render() {
  $('#lista-alumnos').innerHTML = tabla(['Alumno', 'Grado', 'Tutor', 'Teléfono', ''],
    db.alumnos.map(a => `<tr><td>${esc(a.nombre)}</td><td>${esc(a.grado)}</td><td>${esc(a.tutor)}</td><td>${esc(a.telefono)}</td><td>${acciones('alumnos', a.id)}</td></tr>`));

  $('#lista-vehiculos').innerHTML = tabla(['Placas', 'Modelo', 'Cap.', 'Estatus', 'Conductor', ''],
    db.vehiculos.map(v => `<tr><td>${esc(v.placas)}</td><td>${esc(v.modelo)}</td><td>${v.capacidad}</td><td>${esc(v.estatus)}</td><td>${esc(v.conductor)}</td><td>${acciones('vehiculos', v.id)}</td></tr>`));

  $('#sel-vehiculo').innerHTML = '<option value="">Selecciona vehículo</option>' +
    db.vehiculos.map(v => `<option value="${v.id}">${esc(v.placas)} - ${esc(v.conductor)}</option>`).join('');
  $('#chk-alumnos').innerHTML = db.alumnos.map(a => `<label><input type="checkbox" name="alumnoIds" value="${a.id}"> ${esc(a.nombre)}</label>`).join('') || 'Registra alumnos primero.';
  $('#lista-rutas').innerHTML = tabla(['Ruta', 'Vehículo', 'Conductor', 'Alumnos', ''],
    db.rutas.map(r => {
      const v = vehiculo(r.vehiculoId);
      return `<tr><td>${esc(r.nombre)}</td><td>${v ? esc(v.placas) : '-'}</td><td>${v ? esc(v.conductor) : '-'}</td>
      <td>${r.alumnoIds.length}${v ? '/' + v.capacidad : ''}</td><td>${acciones('rutas', r.id)}</td></tr>`;
    }));

  $('#sel-alumno-cargo').innerHTML = '<option value="todos">Todos los alumnos</option>' +
    db.alumnos.map(a => `<option value="${a.id}">${esc(a.nombre)}</option>`).join('');
  $('#resumen-adeudos').innerHTML = tabla(['Alumno', 'Adeudo'],
    db.alumnos.map(a => `<tr><td>${esc(a.nombre)}</td><td class="${adeudo(a.id) ? 'deuda' : 'ok'}">${money(adeudo(a.id))}</td></tr>`));
  $('#lista-cargos').innerHTML = tablaCargos(db.cargos, true);

  // Vista restringida del padre: solo su hijo
  const h = alumno(sesion.alumnoId);
  if (h) {
    const r = rutaDe(h.id), v = r && vehiculo(r.vehiculoId);
    $('#info-hijo').innerHTML = `<p><b>${esc(h.nombre)}</b> (${esc(h.grado)})</p><p>Tutor: ${esc(h.tutor)} - ${esc(h.telefono)}</p>
      <p>Ruta: ${r ? esc(r.nombre) : 'Sin asignar'}</p><p>Unidad: ${v ? esc(v.placas + ' - ' + v.modelo) : '-'}</p><p>Conductor: ${v ? esc(v.conductor) : '-'}</p>`;
    $('#cuenta-hijo').innerHTML = `<p>Adeudo total: <span class="${adeudo(h.id) ? 'deuda' : 'ok'}">${money(adeudo(h.id))}</span></p>` +
      tablaCargos(db.cargos.filter(c => c.alumnoId === h.id), false);
  } else { $('#info-hijo').innerHTML = $('#cuenta-hijo').innerHTML = '<p>Selecciona un alumno.</p>'; }
}
function tablaCargos(lista, admin) {
  return tabla(admin ? ['Alumno', 'Concepto', 'Monto', 'Estado', ''] : ['Concepto', 'Monto', 'Estado'],
    lista.map(c => {
      const est = c.pagado ? `<span class="ok">Pagado ${esc(c.fechaPago || '')}</span>` : '<span class="deuda">Adeudo</span>';
      const btn = c.pagado ? '' : `<button class="chico" data-act="pagar" data-id="${c.id}">Registrar pago</button>`;
      return admin
        ? `<tr><td>${esc(alumno(c.alumnoId)?.nombre)}</td><td>${esc(c.concepto)}</td><td>${money(c.monto)}</td><td>${est}</td><td>${btn}</td></tr>`
        : `<tr><td>${esc(c.concepto)}</td><td>${money(c.monto)}</td><td>${est}</td></tr>`;
    }));
}

/* ---------- Formularios (alta y edición) ---------- */
function manejarForm(col, extra) {
  const f = $('#f-' + col);
  f.onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    if (extra) extra(d, f);
    if (d.id) Object.assign(db[col].find(x => x.id === d.id), d);
    else { d.id = uid(); db[col].push(d); }
    save(); f.reset(); render();
  };
}
manejarForm('alumnos');
manejarForm('vehiculos', d => d.capacidad = Number(d.capacidad));
manejarForm('rutas', (d, f) => {
  d.alumnoIds = new FormData(f).getAll('alumnoIds');
  const v = vehiculo(d.vehiculoId);
  if (v && d.alumnoIds.length > v.capacidad) alert(`Aviso: se asignaron ${d.alumnoIds.length} alumnos y la unidad tiene capacidad para ${v.capacidad}.`);
});
$('#f-cargos').onsubmit = e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const ids = d.alumnoId === 'todos' ? db.alumnos.map(a => a.id) : [d.alumnoId];
  ids.forEach(id => db.cargos.push({ id: uid(), alumnoId: id, concepto: d.concepto, monto: Number(d.monto), pagado: false }));
  save(); e.target.reset(); render();
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, col, id } = b.dataset;
  if (act === 'pagar') {
    db.cargos.find(c => c.id === id).pagado = true;
    db.cargos.find(c => c.id === id).fechaPago = new Date().toISOString().slice(0, 10);
  } else if (act === 'del') {
    if (!confirm('¿Eliminar registro?')) return;
    db[col] = db[col].filter(x => x.id !== id);
    if (col === 'alumnos') { db.cargos = db.cargos.filter(c => c.alumnoId !== id); db.rutas.forEach(r => r.alumnoIds = r.alumnoIds.filter(a => a !== id)); }
    if (col === 'vehiculos') db.rutas.forEach(r => { if (r.vehiculoId === id) r.vehiculoId = ''; });
  } else if (act === 'edit') {
    const o = db[col].find(x => x.id === id), f = $('#f-' + col);
    for (const k in o) if (f.elements[k] && k !== 'alumnoIds') f.elements[k].value = o[k];
    if (col === 'rutas') $$('#chk-alumnos input').forEach(c => c.checked = o.alumnoIds.includes(c.value));
    f.scrollIntoView({ behavior: 'smooth' });
    return;
  }
  save(); render();
});

/* ---------- GPS (SIMULADO) ---------- */
const TRAYECTO = [[19.49, -99.14], [19.475, -99.138], [19.46, -99.133], [19.448, -99.135], [19.435, -99.14], [19.427, -99.15]];
let map, marker, timer = null, avance = 0;
function initMap() {
  if (map) return;
  map = L.map('map').setView(TRAYECTO[0], 13);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '© OpenStreetMap contributors © CARTO', subdomains: 'abcd', maxZoom: 19
  }).addTo(map);
  L.polyline(TRAYECTO, { color: '#2563eb' }).addTo(map);
  marker = L.marker(TRAYECTO[0], { icon: L.divIcon({ html: '🚌', className: 'bus', iconSize: [30, 30] }) }).addTo(map);
  const g = JSON.parse(localStorage.getItem(GPS) || 'null');
  if (g) pintar(g);
}
function pintar(g) {
  marker.setLatLng([g.lat, g.lng]);
  $('#estado-gps').textContent = g.activo ? 'Unidad en ruta (simulación)' : 'Unidad detenida';
  $('#btn-simular').textContent = timer ? 'Detener Ruta' : 'Iniciar Simulador de Ruta (Conductor)';
}
function publicar(activo) {
  const i = Math.min(Math.floor(avance), TRAYECTO.length - 2), t = avance - i;
  const [a, b] = [TRAYECTO[i], TRAYECTO[i + 1]];
  const g = { lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t, activo };
  localStorage.setItem(GPS, JSON.stringify(g)); // otra pestaña (vista Padre) lo recibe vía evento storage
  initMap(); pintar(g);
}
function detener() { clearInterval(timer); timer = null; publicar(false); }
$('#btn-simular').onclick = () => {
  if (timer) return detener();
  avance = 0;
  timer = setInterval(() => { avance += 0.05; avance >= TRAYECTO.length - 1 ? detener() : publicar(true); }, 500);
};
window.addEventListener('storage', e => { if (e.key === GPS && e.newValue) { initMap(); pintar(JSON.parse(e.newValue)); } });

aplicarRol();
