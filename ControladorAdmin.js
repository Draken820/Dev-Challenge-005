class ControladorAdmin {
  constructor() {
    this.usuarioActivo = servicioAutenticacion.verificarAccesoPorRol('ADMIN');
    this.estadoBD = null;
    this.registroContextual = null;
    this.temporizadorPulsacion = null;

    if (this.usuarioActivo) {
      this.iniciar();
    }
  }

  async iniciar() {
    this.vincularFormulario('form-alumno', 'guardar_alumno');
    this.vincularFormulario('form-tutor', 'guardar_tutor');
    this.vincularFormulario('form-vehiculo', 'guardar_vehiculo');
    this.vincularFormulario('form-conductor', 'guardar_conductor');
    this.vincularFormulario('form-ruta', 'guardar_ruta');
    this.vincularFormulario('form-pago', 'guardar_pago');
    this.vincularFormulario('form-concepto', 'guardar_concepto');

    this.configurarMenuContextual();
    await this.cargarDatos();
  }

  cambiarPestana(nombreVista, botonPresionado) {
    document.querySelectorAll('.seccion-vista').forEach((sec) => sec.classList.remove('visible'));
    document.querySelectorAll('.boton-tab').forEach((btn) => btn.classList.remove('activo'));

    const vista = document.getElementById(`vista-${nombreVista}`);
    if (vista) vista.classList.add('visible');
    if (botonPresionado) botonPresionado.classList.add('activo');
  }

  vincularFormulario(idForm, accionApi) {
    const form = document.getElementById(idForm);
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const datos = Object.fromEntries(new FormData(form).entries());
      const ok = await this.enviarApi(accionApi, datos);
      if (ok) {
        this.cancelarEdicionFormulario(idForm);
      }
    });
  }

  cancelarEdicionFormulario(idForm) {
    const form = document.getElementById(idForm);
    if (!form) return;
    form.reset();

    const hiddenId = form.querySelector('input[type="hidden"]');
    if (hiddenId) hiddenId.value = '';

    form.querySelectorAll('input').forEach((inp) => {
      inp.readOnly = false;
    });

    const inputCorreo = document.getElementById('input-correo-tutor');
    if (idForm === 'form-tutor' && inputCorreo) {
      inputCorreo.required = true;
      inputCorreo.disabled = false;
    }

    const panel = form.closest('.panel');
    if (panel) panel.classList.remove('modo-edicion-activo');
  }

  async enviarApi(accion, payload) {
    try {
      const resp = await fetch(`api.php?accion=${accion}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await resp.json();
      if (!resp.ok || !json.exito) {
        alert(json.mensaje || 'No se pudo completar la operación.');
        return false;
      }
      await this.cargarDatos();
      return true;
    } catch (error) {
      alert(`Error de conexión con el servidor: ${error.message}`);
      return false;
    }
  }

  async cargarDatos() {
    try {
      const resp = await fetch(`api.php?accion=obtener_estado_completo&t=${Date.now()}`, { cache: 'no-store' });
      const json = await resp.json();
      if (!json.exito || !json.datos) return;

      this.estadoBD = json.datos;
      this.renderizarSelectores();
      this.renderizarTablaAlumnos();
      this.renderizarTablaTutores();
      this.renderizarTablaVehiculos();
      this.renderizarTablaConductores();
      this.renderizarTablaRutas();
      this.renderizarTablaPagos();
    } catch (error) {
      console.error('Error cargando datos del administrador:', error);
    }
  }

  renderizarSelectores() {
    const llenar = (id, html) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    };

    llenar(
      'select-tutor-alumno',
      (this.estadoBD.tutores || [])
        .map((t) => `<option value="${t.id_tutor}">${t.nombre} ${t.apellido_paterno} (ID ${t.id_tutor})</option>`)
        .join('')
    );

    llenar(
      'select-ruta-alumno',
      (this.estadoBD.rutas || [])
        .map((r) => `<option value="${r.codigo_ruta}">${r.codigo_ruta} — ${r.nombre_ruta}</option>`)
        .join('')
    );

    llenar(
      'select-vehiculo-ruta',
      (this.estadoBD.vehiculos || [])
        .map((v) => `<option value="${v.placas}">${v.placas} — ${v.modelo} (Cap: ${v.capacidad})</option>`)
        .join('')
    );

    llenar(
      'select-conductor-ruta',
      (this.estadoBD.conductores || [])
        .map((c) => `<option value="${c.licencia}">${c.licencia} — ${c.nombre} ${c.apellido_paterno}</option>`)
        .join('')
    );

    llenar(
      'select-alumno-pago',
      (this.estadoBD.alumnos || [])
        .map((a) => `<option value="${a.matricula}">${a.matricula} — ${a.nombre} ${a.apellido_paterno}</option>`)
        .join('')
    );

    llenar(
      'select-concepto-pago',
      (this.estadoBD.conceptos_pago || [])
        .map((c) => `<option value="${c.clave_concepto}">${c.nombre_concepto} ($${Number(c.costo).toFixed(2)})</option>`)
        .join('')
    );
  }

  renderizarTablaAlumnos() {
    const cont = document.getElementById('tabla-admin-alumnos');
    if (!cont) return;

    const filas = (this.estadoBD.alumnos || [])
      .map((a) => {
        const rel = (this.estadoBD.alumno_tutor || []).find((r) => r.matricula_alumno === a.matricula);
        const tutor = rel ? (this.estadoBD.tutores || []).find((t) => Number(t.id_tutor) === Number(rel.id_tutor)) : null;
        const asig = (this.estadoBD.asignaciones || []).find((x) => x.matricula_alumno === a.matricula);
        return `
          <tr class="fila-interactiva" data-tipo="alumno" data-id="${a.matricula}" data-label="Alumno ${a.matricula}">
            <td><strong>${a.matricula}</strong></td>
            <td>${a.nombre} ${a.apellido_paterno} ${a.apellido_materno || ''}</td>
            <td>${a.nivel} ${a.grado_grupo}</td>
            <td>${tutor ? `${tutor.nombre} ${tutor.apellido_paterno}` : 'Sin tutor'}</td>
            <td>${asig ? `${asig.codigo_ruta} (${asig.estatus_alumno})` : 'Sin ruta'}</td>
          </tr>`;
      })
      .join('');

    cont.innerHTML = `
      <table>
        <thead>
          <tr><th>Matrícula</th><th>Alumno</th><th>Grado</th><th>Tutor</th><th>Ruta / Estatus</th></tr>
        </thead>
        <tbody>${filas || '<tr><td colspan="5">Sin alumnos registrados.</td></tr>'}</tbody>
      </table>`;
    this.activarFilasContextuales(cont);
  }

  renderizarTablaTutores() {
    const cont = document.getElementById('tabla-admin-tutores');
    if (!cont) return;

    const filas = (this.estadoBD.tutores || [])
      .map((t) => {
        const usr = (this.estadoBD.usuarios || []).find((u) => Number(u.id_usuario) === Number(t.id_usuario));
        return `
          <tr class="fila-interactiva" data-tipo="tutor" data-id="${t.id_tutor}" data-label="Tutor ${t.nombre} ${t.apellido_paterno}">
            <td>#${t.id_tutor}</td>
            <td>${t.nombre} ${t.apellido_paterno} ${t.apellido_materno || ''}</td>
            <td>${t.telefono}</td>
            <td>${usr ? usr.correo : '—'}</td>
            <td>${t.direccion}, ${t.municipio}</td>
          </tr>`;
      })
      .join('');

    cont.innerHTML = `
      <table>
        <thead>
          <tr><th>ID</th><th>Nombre</th><th>Teléfono</th><th>Correo</th><th>Domicilio</th></tr>
        </thead>
        <tbody>${filas || '<tr><td colspan="5">Sin tutores registrados.</td></tr>'}</tbody>
      </table>`;
    this.activarFilasContextuales(cont);
  }

  renderizarTablaVehiculos() {
    const cont = document.getElementById('tabla-admin-vehiculos');
    if (!cont) return;

    const filas = (this.estadoBD.vehiculos || [])
      .map(
        (v) => `
        <tr class="fila-interactiva" data-tipo="vehiculo" data-id="${v.placas}" data-label="Vehículo ${v.placas}">
          <td><strong>${v.placas}</strong></td>
          <td>${v.modelo}</td>
          <td>${v.color}</td>
          <td>${v.capacidad} pas.</td>
          <td><span class="etiqueta-estado">${v.estatus}</span></td>
        </tr>`
      )
      .join('');

    cont.innerHTML = `
      <table>
        <thead>
          <tr><th>Placas</th><th>Modelo</th><th>Color</th><th>Capacidad</th><th>Estatus</th></tr>
        </thead>
        <tbody>${filas || '<tr><td colspan="5">Sin vehículos registrados.</td></tr>'}</tbody>
      </table>`;
    this.activarFilasContextuales(cont);
  }

  renderizarTablaConductores() {
    const cont = document.getElementById('tabla-admin-conductores');
    if (!cont) return;

    const filas = (this.estadoBD.conductores || [])
      .map((c) => {
        const usr = (this.estadoBD.usuarios || []).find((u) => Number(u.id_usuario) === Number(c.id_usuario));
        return `
          <tr class="fila-interactiva" data-tipo="conductor" data-id="${c.licencia}" data-label="Conductor ${c.licencia}">
            <td><strong>${c.licencia}</strong></td>
            <td>${c.nombre} ${c.apellido_paterno} ${c.apellido_materno || ''}</td>
            <td>${c.telefono}</td>
            <td>${usr ? usr.correo : '—'}</td>
            <td><span class="etiqueta-estado">${c.estatus}</span></td>
          </tr>`;
      })
      .join('');

    cont.innerHTML = `
      <table>
        <thead>
          <tr><th>Licencia</th><th>Nombre</th><th>Teléfono</th><th>Correo</th><th>Estatus</th></tr>
        </thead>
        <tbody>${filas || '<tr><td colspan="5">Sin conductores registrados.</td></tr>'}</tbody>
      </table>`;
    this.activarFilasContextuales(cont);
  }

  renderizarTablaRutas() {
    const cont = document.getElementById('tabla-admin-rutas');
    if (!cont) return;

    const filas = (this.estadoBD.rutas || [])
      .map((r) => {
        const veh = (this.estadoBD.vehiculos || []).find((v) => v.placas === r.placas_vehiculo);
        const ocupados = (this.estadoBD.asignaciones || []).filter((a) => a.codigo_ruta === r.codigo_ruta).length;
        const cap = veh ? veh.capacidad : '?';
        return `
          <tr class="fila-interactiva" data-tipo="ruta" data-id="${r.codigo_ruta}" data-label="Ruta ${r.codigo_ruta}">
            <td><strong>${r.codigo_ruta}</strong></td>
            <td>${r.nombre_ruta}</td>
            <td>${r.turno} (${r.horario})</td>
            <td>${r.placas_vehiculo} — <strong>${ocupados}/${cap}</strong></td>
            <td>${r.licencia_conductor}</td>
            <td><span class="etiqueta-estado">${r.estatus_recorrido}</span></td>
          </tr>`;
      })
      .join('');

    cont.innerHTML = `
      <table>
        <thead>
          <tr><th>Código</th><th>Ruta</th><th>Horario</th><th>Unidad / Cupo</th><th>Conductor</th><th>Estado GPS</th></tr>
        </thead>
        <tbody>${filas || '<tr><td colspan="6">Sin rutas registradas.</td></tr>'}</tbody>
      </table>`;
    this.activarFilasContextuales(cont);
  }

  renderizarTablaPagos() {
    const cont = document.getElementById('tabla-admin-pagos');
    if (!cont) return;

    const filas = (this.estadoBD.pagos || [])
      .map((p) => {
        const total = Number(p.monto_total || 0);
        const pagado = Number(p.monto_pagado || 0);
        const adeudo = p.adeudo !== undefined ? Number(p.adeudo) : Math.max(0, total - pagado);
        const claseSaldo = adeudo <= 0 ? 'texto-pagado' : 'texto-deuda';

        return `
          <tr class="fila-interactiva" data-tipo="pago" data-id="${p.folio_pago}" data-label="Folio ${p.folio_pago}">
            <td><strong>${p.folio_pago}</strong></td>
            <td>${p.matricula_alumno}</td>
            <td>${p.periodo}</td>
            <td>$${total.toFixed(2)}</td>
            <td>$${pagado.toFixed(2)}</td>
            <td class="${claseSaldo}">$${adeudo.toFixed(2)}</td>
            <td><span class="etiqueta-estado">${p.estatus}</span></td>
            <td>
              ${adeudo > 0
            ? `<button type="button" class="boton-azul boton-chico" onclick="event.stopPropagation(); controladorAdmin.registrarAbono('${p.folio_pago}')">Abonar</button>`
            : '<span class="texto-pagado">Liquidado</span>'
          }
            </td>
          </tr>`;
      })
      .join('');

    cont.innerHTML = `
      <table>
        <thead>
          <tr><th>Folio</th><th>Alumno</th><th>Periodo</th><th>Total</th><th>Pagado</th><th>Adeudo</th><th>Estatus</th><th>Cobro</th></tr>
        </thead>
        <tbody>${filas || '<tr><td colspan="8">Sin cargos registrados.</td></tr>'}</tbody>
      </table>`;
    this.activarFilasContextuales(cont);
  }

  async registrarAbono(folioPago) {
    const entrada = prompt(`Ingresa el monto a abonar para el folio ${folioPago}:`);
    if (entrada === null) return;

    const monto = Number(entrada);
    if (Number.isNaN(monto) || monto <= 0) {
      alert('Ingresa una cantidad válida mayor a 0.');
      return;
    }

    await this.enviarApi('registrar_abono', {
      folio_pago: folioPago,
      abono: monto
    });
  }

  // =========================================================
  // MENÚ CONTEXTUAL (CLIC DERECHO / PULSACIÓN LARGA)
  // =========================================================
  configurarMenuContextual() {
    const menu = document.getElementById('menu-contextual-admin');
    const btnActualizar = document.getElementById('btn-contextual-actualizar');
    const btnBorrar = document.getElementById('btn-contextual-borrar');

    if (!menu) return;

    document.addEventListener('click', () => {
      menu.classList.add('oculto');
    });

    if (btnActualizar) {
      btnActualizar.addEventListener('click', () => {
        if (this.registroContextual) {
          this.cargarEnFormulario(this.registroContextual.tipo, this.registroContextual.id);
        }
        menu.classList.add('oculto');
      });
    }

    if (btnBorrar) {
      btnBorrar.addEventListener('click', async () => {
        if (this.registroContextual) {
          await this.borrarRegistro(this.registroContextual.tipo, this.registroContextual.id);
        }
        menu.classList.add('oculto');
      });
    }
  }

  activarFilasContextuales(contenedor) {
    contenedor.querySelectorAll('tr.fila-interactiva').forEach((fila) => {
      fila.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.mostrarMenuContextual(e.clientX, e.clientY, fila.dataset.tipo, fila.dataset.id, fila.dataset.label);
      });

      fila.addEventListener('touchstart', (e) => {
        const toque = e.touches[0];
        this.temporizadorPulsacion = setTimeout(() => {
          this.mostrarMenuContextual(toque.clientX, toque.clientY, fila.dataset.tipo, fila.dataset.id, fila.dataset.label);
        }, 550);
      });

      fila.addEventListener('touchend', () => clearTimeout(this.temporizadorPulsacion));
      fila.addEventListener('touchmove', () => clearTimeout(this.temporizadorPulsacion));
    });
  }

  mostrarMenuContextual(x, y, tipo, id, label) {
    const menu = document.getElementById('menu-contextual-admin');
    const info = document.getElementById('menu-contextual-info');
    if (!menu) return;

    this.registroContextual = { tipo, id };
    if (info) info.textContent = label || `${tipo}: ${id}`;

    menu.style.left = `${Math.min(x, window.innerWidth - 230)}px`;
    menu.style.top = `${Math.min(y, window.innerHeight - 140)}px`;
    menu.classList.remove('oculto');
  }

  cargarEnFormulario(tipo, id) {
    const setVal = (form, name, val) => {
      const el = form.querySelector(`[name="${name}"]`);
      if (el) el.value = val ?? '';
    };

    if (tipo === 'alumno') {
      const form = document.getElementById('form-alumno');
      const al = (this.estadoBD.alumnos || []).find((x) => x.matricula === id);
      const rel = (this.estadoBD.alumno_tutor || []).find((x) => x.matricula_alumno === id);
      const asig = (this.estadoBD.asignaciones || []).find((x) => x.matricula_alumno === id);
      if (!form || !al) return;
      setVal(form, 'matricula', al.matricula);
      form.querySelector('[name="matricula"]').readOnly = true;
      setVal(form, 'nombre', al.nombre);
      setVal(form, 'apellido_paterno', al.apellido_paterno);
      setVal(form, 'apellido_materno', al.apellido_materno);
      setVal(form, 'nivel', al.nivel);
      setVal(form, 'grado_grupo', al.grado_grupo);
      if (rel) {
        setVal(form, 'id_tutor', rel.id_tutor);
        setVal(form, 'parentesco_tutor', rel.parentesco);
      }
      if (asig) {
        setVal(form, 'codigo_ruta', asig.codigo_ruta);
        setVal(form, 'parada_abordaje', asig.parada_abordaje);
      }
      form.closest('.panel')?.classList.add('modo-edicion-activo');
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (tipo === 'tutor') {
      const form = document.getElementById('form-tutor');
      const t = (this.estadoBD.tutores || []).find((x) => String(x.id_tutor) === String(id));
      const usr = t ? (this.estadoBD.usuarios || []).find((u) => Number(u.id_usuario) === Number(t.id_usuario)) : null;
      if (!form || !t) return;
      setVal(form, 'id_tutor', t.id_tutor);
      setVal(form, 'nombre', t.nombre);
      setVal(form, 'apellido_paterno', t.apellido_paterno);
      setVal(form, 'apellido_materno', t.apellido_materno);
      setVal(form, 'telefono', t.telefono);
      setVal(form, 'municipio', t.municipio);
      setVal(form, 'direccion', t.direccion);
      setVal(form, 'correo', usr ? usr.correo : '');
      const inputCorreo = document.getElementById('input-correo-tutor');
      if (inputCorreo) {
        inputCorreo.required = false;
        inputCorreo.disabled = true;
      }
      form.closest('.panel')?.classList.add('modo-edicion-activo');
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (tipo === 'vehiculo') {
      const form = document.getElementById('form-vehiculo');
      const v = (this.estadoBD.vehiculos || []).find((x) => x.placas === id);
      if (!form || !v) return;
      setVal(form, 'placas', v.placas);
      form.querySelector('[name="placas"]').readOnly = true;
      setVal(form, 'modelo', v.modelo);
      setVal(form, 'color', v.color);
      setVal(form, 'capacidad', v.capacidad);
      setVal(form, 'poliza_seguro', v.poliza_seguro);
      setVal(form, 'estatus', v.estatus);
      form.closest('.panel')?.classList.add('modo-edicion-activo');
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (tipo === 'conductor') {
      const form = document.getElementById('form-conductor');
      const c = (this.estadoBD.conductores || []).find((x) => x.licencia === id);
      if (!form || !c) return;
      setVal(form, 'licencia', c.licencia);
      form.querySelector('[name="licencia"]').readOnly = true;
      setVal(form, 'nombre', c.nombre);
      setVal(form, 'apellido_paterno', c.apellido_paterno);
      setVal(form, 'apellido_materno', c.apellido_materno);
      setVal(form, 'telefono', c.telefono);
      setVal(form, 'estatus', c.estatus);
      form.closest('.panel')?.classList.add('modo-edicion-activo');
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (tipo === 'ruta') {
      const form = document.getElementById('form-ruta');
      const r = (this.estadoBD.rutas || []).find((x) => x.codigo_ruta === id);
      if (!form || !r) return;
      setVal(form, 'codigo_ruta', r.codigo_ruta);
      form.querySelector('[name="codigo_ruta"]').readOnly = true;
      setVal(form, 'nombre_ruta', r.nombre_ruta);
      setVal(form, 'turno', r.turno);
      setVal(form, 'horario', r.horario);
      setVal(form, 'placas_vehiculo', r.placas_vehiculo);
      setVal(form, 'licencia_conductor', r.licencia_conductor);
      form.closest('.panel')?.classList.add('modo-edicion-activo');
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (tipo === 'pago') {
      const form = document.getElementById('form-pago');
      const p = (this.estadoBD.pagos || []).find((x) => x.folio_pago === id);
      if (!form || !p) return;
      setVal(form, 'folio_pago', p.folio_pago);
      form.querySelector('[name="folio_pago"]').readOnly = true;
      setVal(form, 'matricula_alumno', p.matricula_alumno);
      setVal(form, 'clave_concepto', p.clave_concepto);
      setVal(form, 'periodo', p.periodo);
      form.closest('.panel')?.classList.add('modo-edicion-activo');
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  async borrarRegistro(tipo, id) {
    if (!confirm(`¿Seguro que deseas eliminar ${tipo} (${id})?`)) return;

    const mapaAcciones = {
      alumno: { accion: 'eliminar_alumno', payload: { matricula: id } },
      tutor: { accion: 'eliminar_tutor', payload: { id_tutor: id } },
      vehiculo: { accion: 'eliminar_vehiculo', payload: { placas: id } },
      conductor: { accion: 'eliminar_conductor', payload: { licencia: id } },
      ruta: { accion: 'eliminar_ruta', payload: { codigo_ruta: id } },
      pago: { accion: 'eliminar_pago', payload: { folio_pago: id } }
    };

    const config = mapaAcciones[tipo];
    if (config) {
      await this.enviarApi(config.accion, config.payload);
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.controladorAdmin = new ControladorAdmin();
});