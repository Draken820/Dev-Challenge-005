class ControladorTutor {
  constructor() {
    this.usuarioActivo = servicioAutenticacion.verificarAccesoPorRol('TUTOR');
    this.mapaGps = new ServicioMapaGps('mapa-tutor');
    this.estadoBD = null;
    this.tutorActual = null;
    this.misAlumnos = [];
    this.matriculaSeleccionada = '';
    this.intervaloSync = null;

    if (this.usuarioActivo) {
      this.iniciar();
    }
  }

  async iniciar() {
    document.getElementById('selector-hijo').addEventListener('change', (e) => {
      this.matriculaSeleccionada = e.target.value;
      this.renderizarAlumnoSeleccionado(true);
    });

    await this.sincronizarDatos(true);
    this.intervaloSync = setInterval(() => this.sincronizarDatos(false), 2500);
  }

  async sincronizarDatos(esPrimeraCarga) {
    try {
      const resp = await fetch('api.php?accion=obtener_estado_completo', { cache: 'no-store' });
      const json = await resp.json();
      if (!json.exito || !json.datos) return;

      this.estadoBD = json.datos;

      // 1. Buscar estrictamente el tutor del usuario logueado
      const idUsuario = Number(this.usuarioActivo.id_usuario);
      this.tutorActual = (this.estadoBD.tutores || []).find(
        (t) => Number(t.id_usuario) === idUsuario
      );

      if (!this.tutorActual) {
        document.getElementById('info-tutor-activo').textContent = this.usuarioActivo.correo;
        this.mostrarSinHijos();
        return;
      }

      document.getElementById('info-tutor-activo').textContent =
        `${this.tutorActual.nombre} ${this.tutorActual.apellido_paterno} (${this.usuarioActivo.correo})`;

      // 2. Filtrar estrictamente SOLO las matrículas vinculadas en alumno_tutor
      const idTutorActual = Number(this.tutorActual.id_tutor);
      const matriculasPermitidas = new Set(
        (this.estadoBD.alumno_tutor || [])
          .filter((rel) => Number(rel.id_tutor) === idTutorActual)
          .map((rel) => String(rel.matricula_alumno).trim())
      );

      this.misAlumnos = (this.estadoBD.alumnos || []).filter((al) =>
        matriculasPermitidas.has(String(al.matricula).trim())
      );

      if (this.misAlumnos.length === 0) {
        this.mostrarSinHijos();
        return;
      }

      document.getElementById('mensaje-sin-hijos').classList.add('oculto');
      document.getElementById('contenido-alumno').classList.remove('oculto');

      const selector = document.getElementById('selector-hijo');
      const valorPrevio = this.matriculaSeleccionada || selector.value;
      const sigueValido = this.misAlumnos.some((a) => String(a.matricula) === String(valorPrevio));

      selector.innerHTML = this.misAlumnos
        .map((a) => `<option value="${a.matricula}">${a.nombre} ${a.apellido_paterno} (${a.matricula})</option>`)
        .join('');

      this.matriculaSeleccionada = sigueValido ? valorPrevio : this.misAlumnos[0].matricula;
      selector.value = this.matriculaSeleccionada;

      this.renderizarAlumnoSeleccionado(esPrimeraCarga);
    } catch (error) {
      console.error('Error sincronizando datos del tutor:', error);
    }
  }

  mostrarSinHijos() {
    document.getElementById('selector-hijo').innerHTML = '';
    document.getElementById('contenido-alumno').classList.add('oculto');
    document.getElementById('mensaje-sin-hijos').classList.remove('oculto');
  }

  renderizarAlumnoSeleccionado(centrarMapa) {
    const alumno = this.misAlumnos.find((a) => String(a.matricula) === String(this.matriculaSeleccionada));
    if (!alumno) return;

    const asignacion = (this.estadoBD.asignaciones || []).find(
      (asig) => String(asig.matricula_alumno) === String(alumno.matricula)
    );
    const ruta = asignacion
      ? (this.estadoBD.rutas || []).find((r) => String(r.codigo_ruta) === String(asignacion.codigo_ruta))
      : null;
    const vehiculo = ruta
      ? (this.estadoBD.vehiculos || []).find((v) => String(v.placas) === String(ruta.placas_vehiculo))
      : null;
    const conductor = ruta
      ? (this.estadoBD.conductores || []).find((c) => String(c.licencia) === String(ruta.licencia_conductor))
      : null;

    const ficha = document.getElementById('ficha-transporte');
    if (!asignacion || !ruta) {
      ficha.innerHTML = '<p>Este alumno aún no tiene una ruta asignada.</p>';
      document.getElementById('estado-gps-tutor').textContent = 'Sin ruta asignada';
    } else {
      ficha.innerHTML = `
        <p><strong>Alumno:</strong> ${alumno.nombre} ${alumno.apellido_paterno} ${alumno.apellido_materno || ''} — ${alumno.nivel} ${alumno.grado_grupo}</p>
        <p><strong>Estatus del Alumno:</strong> <span class="etiqueta">${asignacion.estatus_alumno}</span></p>
        <p><strong>Ruta:</strong> ${ruta.nombre_ruta} (${ruta.codigo_ruta}) | <strong>Horario:</strong> ${ruta.horario}</p>
        <p><strong>Estado del Recorrido:</strong> <span class="etiqueta">${ruta.estatus_recorrido}</span></p>
        <p><strong>Parada:</strong> ${asignacion.parada_abordaje}</p>
        <p><strong>Unidad:</strong> ${vehiculo ? `${vehiculo.modelo} (${vehiculo.color}) — Placas: ${vehiculo.placas}` : 'No asignada'}</p>
        <p><strong>Conductor:</strong> ${conductor ? `${conductor.nombre} ${conductor.apellido_paterno} — Tel: <a href="tel:${conductor.telefono}" style="color:#A0D2EB;">${conductor.telefono}</a>` : 'No asignado'}</p>
      `;

      const lat = Number(ruta.latitud_actual);
      const lng = Number(ruta.longitud_actual);
      const estadoGps = document.getElementById('estado-gps-tutor');

      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        this.mapaGps.inicializar(lat, lng, 16);
        this.mapaGps.actualizarPosicion(
          lat,
          lng,
          centrarMapa || ruta.estatus_recorrido === 'EN_RUTA',
          `${ruta.nombre_ruta} (${ruta.estatus_recorrido})`
        );
        estadoGps.textContent =
          ruta.estatus_recorrido === 'EN_RUTA'
            ? `GPS en vivo (${lat.toFixed(5)}, ${lng.toFixed(5)})`
            : `Última ubicación registrada — Recorrido ${ruta.estatus_recorrido}`;
      } else {
        estadoGps.textContent = 'Esperando señal GPS del conductor...';
      }
    }

    // Pagos estrictamente del alumno seleccionado
    const pagosAlumno = (this.estadoBD.pagos || []).filter(
      (p) => String(p.matricula_alumno) === String(alumno.matricula)
    );
    const tbody = document.getElementById('tabla-pagos-tutor');
    if (pagosAlumno.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6">Sin cargos registrados.</td></tr>';
    } else {
      tbody.innerHTML = pagosAlumno
        .map(
          (p) => `
          <tr>
            <td>${p.folio_pago}</td>
            <td>${p.periodo}</td>
            <td>$${Number(p.monto_total).toFixed(2)}</td>
            <td>$${Number(p.monto_pagado).toFixed(2)}</td>
            <td><strong>$${Number(p.adeudo).toFixed(2)}</strong></td>
            <td>${p.estatus}</td>
          </tr>`
        )
        .join('');
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.controladorTutor = new ControladorTutor();
});