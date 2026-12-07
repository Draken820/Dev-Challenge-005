class ControladorAdmin {
  constructor(repositorio, autenticacion) {
    this.repositorio = repositorio;
    this.autenticacion = autenticacion;
    this.registroContextualActivo = null;
    this.temporizadorPulsacionLarga = null;

    this.textosOriginalesBotones = {
      'form-alumno': { boton: 'btn-submit-alumno', titulo: 'titulo-form-alumno', textoBoton: 'Guardar Alumno', textoTitulo: 'Registrar Alumno' },
      'form-tutor': { boton: 'btn-submit-tutor', titulo: 'titulo-form-tutor', textoBoton: 'Guardar Tutor', textoTitulo: 'Registrar Padre o Tutor' },
      'form-vehiculo': { boton: 'btn-submit-vehiculo', titulo: 'titulo-form-vehiculo', textoBoton: 'Guardar Unidad', textoTitulo: 'Registrar Vehículo' },
      'form-conductor': { boton: 'btn-submit-conductor', titulo: 'titulo-form-conductor', textoBoton: 'Guardar Conductor', textoTitulo: 'Registrar Conductor' },
      'form-ruta': { boton: 'btn-submit-ruta', titulo: 'titulo-form-ruta', textoBoton: 'Guardar Ruta', textoTitulo: 'Crear Ruta Escolar' },
      'form-pago': { boton: 'btn-submit-pago', titulo: 'titulo-form-pago', textoBoton: 'Generar Cargo', textoTitulo: 'Generar Cargo / Mensualidad' },
      'form-concepto': { boton: 'btn-submit-concepto', titulo: 'titulo-form-concepto', textoBoton: 'Guardar Concepto', textoTitulo: 'Nuevo Concepto de Cobro' }
    };
  }

  inicializar() {
    this.autenticacion.verificarAccesoPorRol('ADMIN');
    this.configurarFormularios();
    this.configurarMenuContextualYPulsacionLarga();
    this.renderizarTodo();

    setInterval(() => {
      this.repositorio.sincronizarDesdePostgres();
    }, 3000);
  }

  cambiarPestana(nombreVista, botonPresionado) {
    this.ocultarMenuContextual();
    document.querySelectorAll('.seccion-vista').forEach(s => s.classList.remove('visible'));
    document.querySelectorAll('.boton-tab').forEach(b => b.classList.remove('activo'));
    document.getElementById('vista-' + nombreVista).classList.add('visible');
    botonPresionado.classList.add('activo');
  }

  // Configuración de Clic Derecho (PC) y Mantener Pulsado (Celular/Tablet)
  configurarMenuContextualYPulsacionLarga() {
    const menu = document.getElementById('menu-contextual-admin');

    // 1. Clic derecho en escritorio
    document.addEventListener('contextmenu', (evento) => {
      const fila = evento.target.closest('tr.fila-interactiva');
      if (!fila) {
        this.ocultarMenuContextual();
        return;
      }
      evento.preventDefault();
      this.abrirMenuContextual(fila, evento.clientX, evento.clientY);
    });

    // 2. Dejar pulsado en pantalla táctil (500 ms)
    document.addEventListener('touchstart', (evento) => {
      const fila = evento.target.closest('tr.fila-interactiva');
      if (!fila) return;

      const toque = evento.touches[0];
      this.temporizadorPulsacionLarga = setTimeout(() => {
        this.abrirMenuContextual(fila, toque.clientX, toque.clientY);
      }, 500);
    }, { passive: true });

    document.addEventListener('touchend', () => {
      if (this.temporizadorPulsacionLarga) {
        clearTimeout(this.temporizadorPulsacionLarga);
        this.temporizadorPulsacionLarga = null;
      }
    });

    document.addEventListener('touchmove', () => {
      if (this.temporizadorPulsacionLarga) {
        clearTimeout(this.temporizadorPulsacionLarga);
        this.temporizadorPulsacionLarga = null;
      }
    });

    // Cerrar menú al hacer clic fuera
    document.addEventListener('click', (evento) => {
      if (!menu.contains(evento.target)) {
        this.ocultarMenuContextual();
      }
    });

    // Botón Actualizar del menú contextual
    document.getElementById('btn-contextual-actualizar').addEventListener('click', () => {
      if (!this.registroContextualActivo) return;
      const { entidad, id } = this.registroContextualActivo;
      this.ocultarMenuContextual();
      this.cargarRegistroEnFormularioParaActualizar(entidad, id);
    });

    // Botón Borrar del menú contextual
    document.getElementById('btn-contextual-borrar').addEventListener('click', async () => {
      if (!this.registroContextualActivo) return;
      const { entidad, id } = this.registroContextualActivo;
      this.ocultarMenuContextual();
      await this.borrarRegistroSeleccionado(entidad, id);
    });
  }

  abrirMenuContextual(filaElemento, posX, posY) {
    document.querySelectorAll('tr.fila-seleccionada').forEach(tr => tr.classList.remove('fila-seleccionada'));
    filaElemento.classList.add('fila-seleccionada');

    const entidad = filaElemento.dataset.entidad;
    const id = filaElemento.dataset.id;
    this.registroContextualActivo = { entidad, id };

    const menu = document.getElementById('menu-contextual-admin');
    document.getElementById('menu-contextual-info').textContent = `${entidad.toUpperCase()}: ${id}`;

    menu.classList.remove('oculto');

    const anchoMenu = 220;
    const altoMenu = 120;
    const xFinal = Math.min(posX, window.innerWidth - anchoMenu - 12);
    const yFinal = Math.min(posY, window.innerHeight - altoMenu - 12);

    menu.style.left = `${Math.max(10, xFinal)}px`;
    menu.style.top = `${Math.max(10, yFinal)}px`;
  }

  ocultarMenuContextual() {
    const menu = document.getElementById('menu-contextual-admin');
    if (menu) menu.classList.add('oculto');
    document.querySelectorAll('tr.fila-seleccionada').forEach(tr => tr.classList.remove('fila-seleccionada'));
  }

  activarModoActualizarEnFormulario(idFormulario, textoBotonActualizar, textoTituloActualizar) {
    const config = this.textosOriginalesBotones[idFormulario];
    if (!config) return;

    document.getElementById(config.boton).textContent = textoBotonActualizar;
    document.getElementById(config.titulo).textContent = textoTituloActualizar;

    const formulario = document.getElementById(idFormulario);
    const panel = formulario.closest('.panel');
    if (panel) panel.classList.add('modo-edicion-activo');
    formulario.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  cancelarEdicionFormulario(idFormulario) {
    const formulario = document.getElementById(idFormulario);
    if (!formulario) return;
    formulario.reset();

    if (idFormulario === 'form-tutor') {
      formulario.id_tutor.value = '';
      document.getElementById('input-correo-tutor').required = true;
    }

    const config = this.textosOriginalesBotones[idFormulario];
    if (config) {
      document.getElementById(config.boton).textContent = config.textoBoton;
      document.getElementById(config.titulo).textContent = config.textoTitulo;
    }

    const panel = formulario.closest('.panel');
    if (panel) panel.classList.remove('modo-edicion-activo');
  }

  cargarRegistroEnFormularioParaActualizar(entidad, id) {
    if (entidad === 'alumnos') {
      const alumno = (this.repositorio.datos.alumnos || []).find(a => a.matricula === id);
      const rel = (this.repositorio.datos.alumno_tutor || []).find(r => r.matricula_alumno === id);
      const asig = (this.repositorio.datos.asignaciones || []).find(a => a.matricula_alumno === id);
      if (!alumno) return;

      const f = document.getElementById('form-alumno');
      f.matricula.value = alumno.matricula;
      f.nombre.value = alumno.nombre;
      f.apellido_paterno.value = alumno.apellido_paterno;
      f.apellido_materno.value = alumno.apellido_materno || '';
      f.nivel.value = alumno.nivel;
      f.grado_grupo.value = alumno.grado_grupo;
      if (rel) {
        f.id_tutor.value = rel.id_tutor;
        f.parentesco_tutor.value = rel.parentesco;
      }
      if (asig) {
        f.codigo_ruta.value = asig.codigo_ruta;
        f.parada_abordaje.value = asig.parada_abordaje;
      }
      this.activarModoActualizarEnFormulario('form-alumno', 'Actualizar Alumno', `Actualizar Alumno (${id})`);
    }

    if (entidad === 'tutores') {
      const tutor = (this.repositorio.datos.tutores || []).find(t => String(t.id_tutor) === String(id));
      if (!tutor) return;

      const usuario = (this.repositorio.datos.usuarios || []).find(u => Number(u.id_usuario) === Number(tutor.id_usuario));
      const f = document.getElementById('form-tutor');
      f.id_tutor.value = tutor.id_tutor;
      f.nombre.value = tutor.nombre;
      f.apellido_paterno.value = tutor.apellido_paterno;
      f.apellido_materno.value = tutor.apellido_materno || '';
      f.telefono.value = tutor.telefono;
      f.direccion.value = tutor.direccion;
      f.municipio.value = tutor.municipio || 'Tecámac';
      f.correo.value = usuario ? usuario.correo : '';
      document.getElementById('input-correo-tutor').required = false;

      this.activarModoActualizarEnFormulario('form-tutor', 'Actualizar Tutor', `Actualizar Tutor (#${id})`);
    }

    if (entidad === 'vehiculos') {
      const vehiculo = (this.repositorio.datos.vehiculos || []).find(v => v.placas === id);
      if (!vehiculo) return;

      const f = document.getElementById('form-vehiculo');
      f.placas.value = vehiculo.placas;
      f.modelo.value = vehiculo.modelo;
      f.color.value = vehiculo.color;
      f.capacidad.value = vehiculo.capacidad;
      f.poliza_seguro.value = vehiculo.poliza_seguro;
      f.estatus.value = vehiculo.estatus;

      this.activarModoActualizarEnFormulario('form-vehiculo', 'Actualizar Vehículo', `Actualizar Vehículo (${id})`);
    }

    if (entidad === 'conductores') {
      const conductor = (this.repositorio.datos.conductores || []).find(c => c.licencia === id);
      if (!conductor) return;

      const f = document.getElementById('form-conductor');
      f.licencia.value = conductor.licencia;
      f.nombre.value = conductor.nombre;
      f.apellido_paterno.value = conductor.apellido_paterno;
      f.apellido_materno.value = conductor.apellido_materno || '';
      f.telefono.value = conductor.telefono;
      f.estatus.value = conductor.estatus;

      this.activarModoActualizarEnFormulario('form-conductor', 'Actualizar Conductor', `Actualizar Conductor (${id})`);
    }

    if (entidad === 'rutas') {
      const ruta = (this.repositorio.datos.rutas || []).find(r => r.codigo_ruta === id);
      if (!ruta) return;

      const f = document.getElementById('form-ruta');
      f.codigo_ruta.value = ruta.codigo_ruta;
      f.nombre_ruta.value = ruta.nombre_ruta;
      f.turno.value = ruta.turno;
      f.horario.value = ruta.horario;
      f.placas_vehiculo.value = ruta.placas_vehiculo || '';
      f.licencia_conductor.value = ruta.licencia_conductor || '';

      this.activarModoActualizarEnFormulario('form-ruta', 'Actualizar Ruta', `Actualizar Ruta (${id})`);
    }

    if (entidad === 'pagos') {
      const pago = (this.repositorio.datos.pagos || []).find(p => p.folio_pago === id);
      if (!pago) return;

      const f = document.getElementById('form-pago');
      f.folio_pago.value = pago.folio_pago;
      f.matricula_alumno.value = pago.matricula_alumno;
      f.clave_concepto.value = pago.clave_concepto;
      f.periodo.value = pago.periodo;

      this.activarModoActualizarEnFormulario('form-pago', 'Actualizar Cargo', `Actualizar Folio (${id})`);
    }
  }

  async borrarRegistroSeleccionado(entidad, id) {
    const confirmar = confirm(`¿Estás seguro de que deseas borrar el registro "${id}" de la tabla ${entidad}?`);
    if (!confirmar) return;

    await this.repositorio.enviarPeticionPhp('eliminar_registro', {
      entidad: entidad,
      id: id
    });
    this.renderizarTodo();
  }

  configurarFormularios() {
    // 1. Guardar o Actualizar Alumno
    document.getElementById('form-alumno').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const f = evento.target;
      const matricula = f.matricula.value.trim().toUpperCase();
      const codigoRuta = f.codigo_ruta.value;
      const idTutor = Number(f.id_tutor.value);
      const parentesco = f.parentesco_tutor.value;

      const ruta = (this.repositorio.datos.rutas || []).find(r => r.codigo_ruta === codigoRuta);
      const vehiculo = ruta
        ? (this.repositorio.datos.vehiculos || []).find(v => v.placas === ruta.placas_vehiculo)
        : null;
      const inscritosActuales = (this.repositorio.datos.asignaciones || []).filter(
        a => a.codigo_ruta === codigoRuta && a.matricula_alumno !== matricula
      ).length;

      if (vehiculo && inscritosActuales >= vehiculo.capacidad) {
        alert(`La unidad ${vehiculo.placas} ya alcanzó su capacidad máxima (${vehiculo.capacidad} alumnos).`);
        return;
      }

      await this.repositorio.enviarPeticionPhp('guardar_alumno', {
        matricula,
        nombre: f.nombre.value.trim(),
        apellido_paterno: f.apellido_paterno.value.trim(),
        apellido_materno: f.apellido_materno.value.trim(),
        nivel: f.nivel.value,
        grado_grupo: f.grado_grupo.value.trim(),
        id_tutor: idTutor,
        parentesco: parentesco,
        codigo_ruta: codigoRuta,
        parada_abordaje: f.parada_abordaje.value.trim()
      });

      this.cancelarEdicionFormulario('form-alumno');
      this.renderizarTodo();
    });

    // 2. Guardar o Actualizar Tutor
    document.getElementById('form-tutor').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const f = evento.target;
      const idTutorExistente = f.id_tutor.value.trim();

      if (idTutorExistente !== '') {
        await this.repositorio.enviarPeticionPhp('actualizar_tutor', {
          id_tutor: Number(idTutorExistente),
          nombre: f.nombre.value.trim(),
          apellido_paterno: f.apellido_paterno.value.trim(),
          apellido_materno: f.apellido_materno.value.trim(),
          telefono: f.telefono.value.trim(),
          direccion: f.direccion.value.trim(),
          municipio: f.municipio.value.trim(),
          correo: f.correo.value.trim()
        });
      } else {
        await this.repositorio.enviarPeticionPhp('registro_tutor', {
          nombre: f.nombre.value.trim(),
          apellido_paterno: f.apellido_paterno.value.trim(),
          apellido_materno: f.apellido_materno.value.trim(),
          telefono: f.telefono.value.trim(),
          direccion: f.direccion.value.trim(),
          municipio: f.municipio.value.trim(),
          correo: f.correo.value.trim(),
          password: '123'
        });
      }

      this.cancelarEdicionFormulario('form-tutor');
      this.renderizarTodo();
    });

    // 3. Guardar o Actualizar Vehículo
    document.getElementById('form-vehiculo').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const f = evento.target;
      await this.repositorio.enviarPeticionPhp('guardar_vehiculo', {
        placas: f.placas.value.trim().toUpperCase(),
        modelo: f.modelo.value.trim(),
        color: f.color.value.trim(),
        capacidad: Number(f.capacidad.value),
        poliza_seguro: f.poliza_seguro.value.trim(),
        estatus: f.estatus.value
      });

      this.cancelarEdicionFormulario('form-vehiculo');
      this.renderizarTodo();
    });

    // 4. Guardar o Actualizar Conductor
    document.getElementById('form-conductor').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const f = evento.target;
      await this.repositorio.enviarPeticionPhp('guardar_conductor', {
        licencia: f.licencia.value.trim().toUpperCase(),
        nombre: f.nombre.value.trim(),
        apellido_paterno: f.apellido_paterno.value.trim(),
        apellido_materno: f.apellido_materno.value.trim(),
        telefono: f.telefono.value.trim(),
        estatus: f.estatus.value
      });

      this.cancelarEdicionFormulario('form-conductor');
      this.renderizarTodo();
    });

    // 5. Guardar o Actualizar Ruta
    document.getElementById('form-ruta').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const f = evento.target;
      await this.repositorio.enviarPeticionPhp('guardar_ruta', {
        codigo_ruta: f.codigo_ruta.value.trim().toUpperCase(),
        nombre_ruta: f.nombre_ruta.value.trim(),
        turno: f.turno.value,
        horario: f.horario.value.trim(),
        placas_vehiculo: f.placas_vehiculo.value,
        licencia_conductor: f.licencia_conductor.value
      });

      this.cancelarEdicionFormulario('form-ruta');
      this.renderizarTodo();
    });

    // 6. Guardar o Actualizar Concepto de Cobro
    document.getElementById('form-concepto').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const f = evento.target;
      await this.repositorio.enviarPeticionPhp('guardar_concepto', {
        clave_concepto: f.clave_concepto.value.trim().toUpperCase(),
        nombre_concepto: f.nombre_concepto.value.trim(),
        costo: Number(f.costo.value)
      });

      this.cancelarEdicionFormulario('form-concepto');
      this.renderizarTodo();
    });

    // 7. Generar o Actualizar Cargo en Pagos
    document.getElementById('form-pago').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const f = evento.target;
      const concepto = this.repositorio.obtenerConceptoPago(f.clave_concepto.value);
      if (!concepto) return;

      const matriculasObjetivo = f.matricula_alumno.value === 'TODOS'
        ? (this.repositorio.datos.alumnos || []).map(a => a.matricula)
        : [f.matricula_alumno.value];

      for (let i = 0; i < matriculasObjetivo.length; i++) {
        const sufijo = matriculasObjetivo.length > 1 ? `-${i + 1}` : '';
        await this.repositorio.enviarPeticionPhp('generar_cargo_pago', {
          folio_pago: `${f.folio_pago.value.trim().toUpperCase()}${sufijo}`,
          matricula_alumno: matriculasObjetivo[i],
          clave_concepto: concepto.clave_concepto,
          periodo: f.periodo.value.trim(),
          monto_total: Number(concepto.costo)
        });
      }

      this.cancelarEdicionFormulario('form-pago');
      this.renderizarTodo();
    });
  }

  async registrarAbonoFisicoEnVentanilla(folioPago) {
    const pago = (this.repositorio.datos.pagos || []).find(p => p.folio_pago === folioPago);
    if (!pago) return;

    const entradaMonto = prompt(
      `Cobro físico en ventanilla - Folio: ${folioPago}\nAdeudo actual: $${Number(pago.adeudo).toFixed(2)} MXN\nMonto recibido en efectivo:`,
      pago.adeudo
    );
    if (entradaMonto === null) return;

    const abono = Number(entradaMonto);
    if (isNaN(abono) || abono <= 0 || abono > Number(pago.adeudo)) {
      alert('Ingresa un monto válido que no supere el adeudo.');
      return;
    }

    await this.repositorio.enviarPeticionPhp('registrar_pago_fisico', {
      folio_pago: folioPago,
      monto_abono: abono
    });
    this.renderizarTodo();
  }

  renderizarTodo() {
    this.poblarSelectoresRelacionales();
    this.renderizarTablasAlumnosYTutores();
    this.renderizarTablasFlotaYConductores();
    this.renderizarTablaRutas();
    this.renderizarTablaPagos();
  }

  poblarSelectoresRelacionales() {
    document.getElementById('select-tutor-alumno').innerHTML = (this.repositorio.datos.tutores || []).map(t =>
      `<option value="${t.id_tutor}">${t.nombre} ${t.apellido_paterno} (Tel: ${t.telefono})</option>`
    ).join('');

    document.getElementById('select-ruta-alumno').innerHTML = (this.repositorio.datos.rutas || []).map(r =>
      `<option value="${r.codigo_ruta}">${r.codigo_ruta} - ${r.nombre_ruta}</option>`
    ).join('');

    document.getElementById('select-vehiculo-ruta').innerHTML = (this.repositorio.datos.vehiculos || []).map(v =>
      `<option value="${v.placas}">${v.placas} - ${v.modelo} (Cap: ${v.capacidad})</option>`
    ).join('');

    document.getElementById('select-conductor-ruta').innerHTML = (this.repositorio.datos.conductores || []).map(c =>
      `<option value="${c.licencia}">${c.licencia} - ${c.nombre} ${c.apellido_paterno}</option>`
    ).join('');

    document.getElementById('select-alumno-pago').innerHTML =
      `<option value="TODOS">-- Todos los alumnos --</option>` +
      (this.repositorio.datos.alumnos || []).map(a =>
        `<option value="${a.matricula}">${a.matricula} - ${a.nombre} ${a.apellido_paterno}</option>`
      ).join('');

    document.getElementById('select-concepto-pago').innerHTML = (this.repositorio.datos.conceptos_pago || []).map(c =>
      `<option value="${c.clave_concepto}">${c.clave_concepto} - ${c.nombre_concepto} ($${Number(c.costo).toFixed(2)})</option>`
    ).join('');
  }

  renderizarTablasAlumnosYTutores() {
    const filasAlumnos = (this.repositorio.datos.alumnos || []).map(alumno => {
      const asig = (this.repositorio.datos.asignaciones || []).find(a => a.matricula_alumno === alumno.matricula);
      const tutorRel = this.repositorio.obtenerRelacionTutorDeAlumno(alumno.matricula);
      const textoTutor = tutorRel
        ? `${tutorRel.nombre} ${tutorRel.apellido_paterno} (${tutorRel.parentesco})`
        : 'Sin tutor';

      return `
        <tr class="fila-interactiva" data-entidad="alumnos" data-id="${alumno.matricula}">
          <td><strong>${alumno.matricula}</strong></td>
          <td>${alumno.nombre} ${alumno.apellido_paterno} ${alumno.apellido_materno || ''}</td>
          <td>${alumno.nivel} (${alumno.grado_grupo})</td>
          <td>${textoTutor}</td>
          <td>${asig ? `${asig.codigo_ruta}: ${asig.parada_abordaje}` : 'Sin ruta'}</td>
        </tr>
      `;
    }).join('');

    document.getElementById('tabla-admin-alumnos').innerHTML = `
      <table>
        <thead>
          <tr><th>Matrícula (PK)</th><th>Alumno</th><th>Nivel / Grado</th><th>Tutor</th><th>Asignación</th></tr>
        </thead>
        <tbody>${filasAlumnos}</tbody>
      </table>
    `;

    const filasTutores = (this.repositorio.datos.tutores || []).map(t => `
      <tr class="fila-interactiva" data-entidad="tutores" data-id="${t.id_tutor}">
        <td><strong>#${t.id_tutor}</strong></td>
        <td>${t.nombre} ${t.apellido_paterno} ${t.apellido_materno || ''}</td>
        <td>${t.telefono}</td>
        <td>${t.direccion}, ${t.municipio}</td>
      </tr>
    `).join('');

    document.getElementById('tabla-admin-tutores').innerHTML = `
      <table>
        <thead>
          <tr><th>id_tutor</th><th>Nombre Completo</th><th>Teléfono</th><th>Dirección y Municipio</th></tr>
        </thead>
        <tbody>${filasTutores}</tbody>
      </table>
    `;
  }

  renderizarTablasFlotaYConductores() {
    const filasVehiculos = (this.repositorio.datos.vehiculos || []).map(v => `
      <tr class="fila-interactiva" data-entidad="vehiculos" data-id="${v.placas}">
        <td><strong>${v.placas}</strong></td>
        <td>${v.modelo} (${v.color})</td>
        <td>${v.capacidad}</td>
        <td>${v.poliza_seguro}</td>
        <td><span class="etiqueta-estado">${v.estatus}</span></td>
      </tr>
    `).join('');

    document.getElementById('tabla-admin-vehiculos').innerHTML = `
      <table>
        <thead>
          <tr><th>Placas (PK)</th><th>Modelo y Color</th><th>Capacidad</th><th>Póliza Seguro</th><th>Estatus</th></tr>
        </thead>
        <tbody>${filasVehiculos}</tbody>
      </table>
    `;

    const filasConductores = (this.repositorio.datos.conductores || []).map(c => `
      <tr class="fila-interactiva" data-entidad="conductores" data-id="${c.licencia}">
        <td><strong>${c.licencia}</strong></td>
        <td>${c.nombre} ${c.apellido_paterno} ${c.apellido_materno || ''}</td>
        <td>${c.telefono}</td>
        <td><span class="etiqueta-estado">${c.estatus}</span></td>
      </tr>
    `).join('');

    document.getElementById('tabla-admin-conductores').innerHTML = `
      <table>
        <thead>
          <tr><th>Licencia (PK)</th><th>Conductor</th><th>Teléfono</th><th>Estatus</th></tr>
        </thead>
        <tbody>${filasConductores}</tbody>
      </table>
    `;
  }

  renderizarTablaRutas() {
    const ahora = new Date();
    const minutosActuales = ahora.getHours() * 60 + ahora.getMinutes();

    const filasRutas = (this.repositorio.datos.rutas || []).map(ruta => {
      const vehiculo = (this.repositorio.datos.vehiculos || []).find(v => v.placas === ruta.placas_vehiculo);
      const asignacionesRuta = (this.repositorio.datos.asignaciones || []).filter(a => a.codigo_ruta === ruta.codigo_ruta);

      const inscritos = asignacionesRuta.length;
      const aBordo = asignacionesRuta.filter(a => a.estatus_alumno === 'A_BORDO' || a.estatus_alumno === 'ENTREGADO').length;
      const ausentes = asignacionesRuta.filter(a => a.estatus_alumno === 'NO_SE_PRESENTO').length;
      const enEspera = inscritos - aBordo - ausentes;
      const cupoTexto = vehiculo ? `${inscritos} / ${vehiculo.capacidad}` : `${inscritos}`;

      let estadoHorarioTexto = 'Horario abierto';
      const matchHorario = String(ruta.horario || '').match(/(\d{1,2}):(\d{2})\s*a\s*(\d{1,2}):(\d{2})/i);
      if (matchHorario) {
        const inicio = Number(matchHorario[1]) * 60 + Number(matchHorario[2]);
        const fin = Number(matchHorario[3]) * 60 + Number(matchHorario[4]);
        estadoHorarioTexto = (minutosActuales >= inicio && minutosActuales <= fin)
          ? '<span class="texto-pagado">En horario</span>'
          : '<span class="texto-alerta">Fuera de horario</span>';
      }

      let descripcionEstadoViaje = ruta.estatus_recorrido;
      if (ruta.estatus_recorrido === 'FINALIZADO') {
        descripcionEstadoViaje = 'FINALIZADO (Recorrido concluido)';
      } else if (ruta.estatus_recorrido === 'EN_RUTA') {
        descripcionEstadoViaje = 'EN_RUTA (En circulación)';
      }

      return `
        <tr class="fila-interactiva" data-entidad="rutas" data-id="${ruta.codigo_ruta}">
          <td><strong>${ruta.codigo_ruta}</strong></td>
          <td>${ruta.nombre_ruta}</td>
          <td>${ruta.turno} (${ruta.horario})<br><small>${estadoHorarioTexto}</small></td>
          <td>${ruta.placas_vehiculo || '-'}<br><small>${ruta.licencia_conductor || '-'}</small></td>
          <td><strong>${cupoTexto}</strong></td>
          <td>
            <span class="texto-pagado">A bordo: ${aBordo}</span><br>
            <span class="texto-deuda">No se presentó: ${ausentes}</span><br>
            <small>Pendientes: ${enEspera}</small>
          </td>
          <td><span class="etiqueta-estado">${descripcionEstadoViaje}</span></td>
        </tr>
      `;
    }).join('');

    document.getElementById('tabla-admin-rutas').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Código Ruta</th>
            <th>Nombre</th>
            <th>Horario y Validación</th>
            <th>Unidad / Licencia</th>
            <th>Cupo</th>
            <th>Asistencia de Alumnos</th>
            <th>Estado del Recorrido</th>
          </tr>
        </thead>
        <tbody>${filasRutas}</tbody>
      </table>
    `;
  }

  renderizarTablaPagos() {
    const filasPagos = (this.repositorio.datos.pagos || []).map(pago => {
      const alumno = (this.repositorio.datos.alumnos || []).find(a => a.matricula === pago.matricula_alumno);
      const concepto = this.repositorio.obtenerConceptoPago(pago.clave_concepto);
      const nombreAlumno = alumno ? `${alumno.nombre} ${alumno.apellido_paterno}` : pago.matricula_alumno;

      const accionCobro = pago.estatus === 'PAGADO'
        ? `<span class="texto-pagado">PAGADO (${pago.fecha_pago})</span>`
        : `<button class="boton-chico boton-azul" onclick="controladorAdmin.registrarAbonoFisicoEnVentanilla('${pago.folio_pago}')">
             Cobrar Efectivo
           </button>`;

      return `
        <tr class="fila-interactiva" data-entidad="pagos" data-id="${pago.folio_pago}">
          <td><strong>${pago.folio_pago}</strong></td>
          <td>${pago.matricula_alumno} (${nombreAlumno})</td>
          <td>${pago.clave_concepto} - ${concepto ? concepto.nombre_concepto : ''}</td>
          <td>${pago.periodo}</td>
          <td>$${Number(pago.monto_total).toFixed(2)}</td>
          <td>$${Number(pago.monto_pagado).toFixed(2)}</td>
          <td class="${pago.adeudo > 0 ? 'texto-deuda' : 'texto-pagado'}">$${Number(pago.adeudo).toFixed(2)}</td>
          <td><span class="etiqueta-estado">${pago.estatus}</span></td>
          <td>${accionCobro}</td>
        </tr>
      `;
    }).join('');

    document.getElementById('tabla-admin-pagos').innerHTML = `
      <table>
        <thead>
          <tr><th>folio_pago</th><th>Alumno</th><th>clave_concepto</th><th>Periodo</th><th>Total</th><th>Pagado</th><th>Adeudo</th><th>Estatus</th><th>Ventanilla</th></tr>
        </thead>
        <tbody>${filasPagos}</tbody>
      </table>
    `;
  }
}

const controladorAdmin = new ControladorAdmin(baseDatos, servicioAutenticacion);
controladorAdmin.inicializar();