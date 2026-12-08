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
    const selector = document.getElementById('selector-hijo');
    if (selector) {
      selector.addEventListener('change', (e) => {
        this.matriculaSeleccionada = e.target.value;
        this.renderizarAlumnoSeleccionado(true);
      });
    }

    await this.sincronizarDatos(true);
    this.intervaloSync = setInterval(() => this.sincronizarDatos(false), 2500);
  }

  async sincronizarDatos(esPrimeraCarga) {
    if (!this.usuarioActivo || !this.usuarioActivo.id_usuario) return;

    try {
      const idUsuario = Number(this.usuarioActivo.id_usuario);
      const resp = await fetch(
        `api.php?accion=obtener_estado_completo&rol=TUTOR&id_usuario=${idUsuario}&t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const json = await resp.json();
      if (!json.exito || !json.datos) return;

      this.estadoBD = json.datos;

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
    const estadoGps = document.getElementById('estado-gps-tutor');

    if (!asignacion || !ruta) {
      ficha.innerHTML = '<p>Este alumno aún no tiene una ruta asignada.</p>';
      estadoGps.textContent = 'Sin ruta asignada';
      this.mapaGps.inicializar(19.7129, -98.9689, 14, false);
      this.mapaGps.ocultarMarcador();
    } else {
      let bloqueEntrega = '';
      if (asignacion.fecha_hora_entrega) {
        const fechaObj = new Date(String(asignacion.fecha_hora_entrega).replace(' ', 'T'));
        const fechaTexto = Number.isNaN(fechaObj.getTime())
          ? asignacion.fecha_hora_entrega
          : fechaObj.toLocaleString('es-MX', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
          });
        bloqueEntrega = `<p><strong>Fecha y Hora de Entrega:</strong> <span style="color: #4ade80; font-weight: bold;">${fechaTexto}</span></p>`;
      }

      ficha.innerHTML = `
        <p><strong>Alumno:</strong> ${alumno.nombre} ${alumno.apellido_paterno} ${alumno.apellido_materno || ''} — ${alumno.nivel} ${alumno.grado_grupo}</p>
        <p><strong>Estatus del Alumno:</strong> <span class="etiqueta">${asignacion.estatus_alumno}</span></p>
        ${bloqueEntrega}
        <p><strong>Ruta:</strong> ${ruta.nombre_ruta} (${ruta.codigo_ruta}) | <strong>Horario:</strong> ${ruta.horario}</p>
        <p><strong>Estado del Recorrido:</strong> <span class="etiqueta">${ruta.estatus_recorrido}</span></p>
        <p><strong>Parada:</strong> ${asignacion.parada_abordaje}</p>
        <p><strong>Unidad:</strong> ${vehiculo ? `${vehiculo.modelo} (${vehiculo.color}) — Placas: ${vehiculo.placas}` : 'No asignada'}</p>
        <p><strong>Conductor:</strong> ${conductor ? `${conductor.nombre} ${conductor.apellido_paterno} — Tel: <a href="tel:${conductor.telefono}" style="color:#A0D2EB;">${conductor.telefono}</a>` : 'No asignado'}</p>
      `;

      const lat = Number(ruta.latitud_actual);
      const lng = Number(ruta.longitud_actual);
      const enRuta = String(ruta.estatus_recorrido || '').toUpperCase() === 'EN_RUTA';
      const tieneCoordsValidas = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);

      if (!enRuta) {
        this.mapaGps.inicializar(tieneCoordsValidas ? lat : 19.7129, tieneCoordsValidas ? lng : -98.9689, 14, false);
        this.mapaGps.ocultarMarcador();
        estadoGps.textContent =
          ruta.estatus_recorrido === 'FINALIZADO'
            ? 'Recorrido finalizado. La unidad ya no está transmitiendo ubicación.'
            : 'Unidad detenida. El ícono aparecerá cuando el conductor inicie el recorrido.';
      } else if (tieneCoordsValidas) {
        this.mapaGps.inicializar(lat, lng, 16, true);
        this.mapaGps.actualizarPosicion(lat, lng, centrarMapa || true, `${ruta.nombre_ruta} (EN RUTA)`);
        estadoGps.textContent = `GPS en vivo (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      } else {
        this.mapaGps.inicializar(19.7129, -98.9689, 14, false);
        this.mapaGps.ocultarMarcador();
        estadoGps.textContent = 'Recorrido iniciado. Esperando señal GPS del conductor...';
      }
    }

    const pagosAlumno = (this.estadoBD.pagos || []).filter(
      (p) => String(p.matricula_alumno) === String(alumno.matricula)
    );
    const tbody = document.getElementById('tabla-pagos-tutor');
    if (pagosAlumno.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6">Sin cargos registrados.</td></tr>';
    } else {
      tbody.innerHTML = pagosAlumno
        .map((p) => {
          const total = Number(p.monto_total || 0);
          const pagado = Number(p.monto_pagado || 0);
          const adeudo = p.adeudo !== undefined ? Number(p.adeudo) : Math.max(0, total - pagado);
          return `
            <tr>
              <td>${p.folio_pago}</td>
              <td>${p.periodo}</td>
              <td>$${total.toFixed(2)}</td>
              <td>$${pagado.toFixed(2)}</td>
              <td><strong>$${adeudo.toFixed(2)}</strong></td>
              <td>${p.estatus}</td>
            </tr>`;
        })
        .join('');
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.controladorTutor = new ControladorTutor();
});
