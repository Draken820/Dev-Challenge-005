class ControladorTutor {
    constructor(repositorio, autenticacion) {
        this.repositorio = repositorio;
        this.autenticacion = autenticacion;
        this.servicioMapa = new ServicioMapaGps('contenedor-mapa');
        this.matriculaSeleccionada = null;
    }

    inicializar() {
        this.autenticacion.verificarAccesoPorRol('TUTOR');
        this.cargarSelectorDeHijos();
        this.configurarEventos();
        this.renderizarDatosAlumno();

        setInterval(() => {
            this.repositorio.recargarDesdeAlmacenamiento();
            this.renderizarDatosAlumno();
            if (document.getElementById('seccion-mapa-tutor').classList.contains('visible')) {
                this.actualizarMapaGps();
            }
        }, 2000);
    }

    cargarSelectorDeHijos() {
        const selector = document.getElementById('selector-hijo');
        const alumnos = this.repositorio.datos.alumnos;

        selector.innerHTML = alumnos.map(alumno =>
            `<option value="${alumno.matricula}">
        ${alumno.nombre} ${alumno.apellido_paterno} (${alumno.grado_grupo})
      </option>`
        ).join('');

        this.matriculaSeleccionada = alumnos[0]?.matricula || null;
    }

    configurarEventos() {
        document.getElementById('selector-hijo').addEventListener('change', (evento) => {
            this.matriculaSeleccionada = evento.target.value;
            this.renderizarDatosAlumno();
            this.actualizarMapaGps();
        });

        document.getElementById('boton-ir-mapa').addEventListener('click', () => {
            document.getElementById('seccion-resumen-hijo').classList.remove('visible');
            document.getElementById('seccion-mapa-tutor').classList.add('visible');
            this.actualizarMapaGps();
        });

        document.getElementById('boton-volver-ficha').addEventListener('click', () => {
            document.getElementById('seccion-mapa-tutor').classList.remove('visible');
            document.getElementById('seccion-resumen-hijo').classList.add('visible');
        });
    }

    renderizarDatosAlumno() {
        const alumno = this.repositorio.datos.alumnos.find(
            alu => alu.matricula === this.matriculaSeleccionada
        );
        if (!alumno) return;

        const asignacion = this.repositorio.datos.asignaciones.find(
            asig => asig.matricula_alumno === alumno.matricula
        );
        const ruta = asignacion
            ? this.repositorio.datos.rutas.find(r => r.codigo_ruta === asignacion.codigo_ruta)
            : null;
        const vehiculo = ruta
            ? this.repositorio.datos.vehiculos.find(v => v.placas === ruta.placas_vehiculo)
            : null;
        const conductor = ruta
            ? this.repositorio.datos.conductores.find(c => c.licencia === ruta.licencia_conductor)
            : null;

        document.getElementById('contenedor-ficha-alumno').innerHTML = `
      <div style="background: rgba(0,0,0,0.2); padding: 14px; border-radius: 10px; margin-bottom: 12px;">
        <p style="margin: 4px 0;"><strong>Alumno:</strong> ${alumno.nombre} ${alumno.apellido_paterno} ${alumno.apellido_materno || ''}</p>
        <p style="margin: 4px 0;"><strong>Matrícula y Grado:</strong> ${alumno.matricula} | ${alumno.nivel} (${alumno.grado_grupo})</p>
        <p style="margin: 8px 0 4px 0;"><strong>estatus_alumno:</strong>
          <span class="etiqueta-estado">${asignacion ? asignacion.estatus_alumno : 'SIN ASIGNACIÓN'}</span>
        </p>
        <p style="margin: 4px 0;"><strong>parada_abordaje:</strong> ${asignacion ? asignacion.parada_abordaje : '-'}</p>
      </div>

      <div style="background: rgba(0,0,0,0.2); padding: 14px; border-radius: 10px;">
        <p style="margin: 4px 0;"><strong>Ruta Escolar:</strong> ${ruta ? `${ruta.codigo_ruta} - ${ruta.nombre_ruta} (${ruta.horario})` : '-'}</p>
        <p style="margin: 4px 0;"><strong>estatus_recorrido:</strong> <span class="etiqueta-estado">${ruta ? ruta.estatus_recorrido : '-'}</span></p>
        <p style="margin: 4px 0;"><strong>Vehículo:</strong> ${vehiculo ? `${vehiculo.modelo} | Placas: ${vehiculo.placas} (Póliza: ${vehiculo.poliza_seguro})` : '-'}</p>
        <p style="margin: 4px 0;"><strong>Conductor:</strong> ${conductor ? `${conductor.nombre} ${conductor.apellido_paterno} | Tel: <a href="tel:${conductor.telefono}" style="color:#A0D2EB;">${conductor.telefono}</a>` : '-'}</p>
      </div>
    `;

        this.renderizarTablaPagosAlumno(alumno.matricula);
    }

    renderizarTablaPagosAlumno(matricula) {
        const pagosAlumno = this.repositorio.datos.pagos.filter(
            pago => pago.matricula_alumno === matricula
        );

        const adeudoTotal = pagosAlumno.reduce((acumulado, pago) => acumulado + Number(pago.adeudo), 0);

        const filasHtml = pagosAlumno.map(pago => {
            const concepto = this.repositorio.obtenerConceptoPago(pago.clave_concepto);
            return `
        <tr>
          <td><strong>${pago.folio_pago}</strong></td>
          <td>${pago.periodo}<br><small style="color:#D0BDF4;">${concepto ? concepto.nombre_concepto : pago.clave_concepto}</small></td>
          <td>$${Number(pago.monto_total).toFixed(2)}</td>
          <td>$${Number(pago.monto_pagado).toFixed(2)}</td>
          <td class="${pago.adeudo > 0 ? 'texto-deuda' : 'texto-pagado'}">$${Number(pago.adeudo).toFixed(2)}</td>
          <td><span class="etiqueta-estado">${pago.estatus}</span></td>
        </tr>
      `;
        }).join('');

        document.getElementById('contenedor-pagos-alumno').innerHTML = `
      <p style="font-size: 1.05rem;"><strong>Adeudo Total:</strong>
        <span class="${adeudoTotal > 0 ? 'texto-deuda' : 'texto-pagado'}">$${adeudoTotal.toFixed(2)} MXN</span>
      </p>
      <table>
        <thead>
          <tr>
            <th>folio_pago</th>
            <th>Periodo / Concepto</th>
            <th>monto_total</th>
            <th>monto_pagado</th>
            <th>adeudo</th>
            <th>estatus</th>
          </tr>
        </thead>
        <tbody>${filasHtml}</tbody>
      </table>
    `;
    }

    actualizarMapaGps() {
        const asignacion = this.repositorio.datos.asignaciones.find(
            asig => asig.matricula_alumno === this.matriculaSeleccionada
        );
        if (!asignacion) return;

        const ruta = this.repositorio.datos.rutas.find(
            r => r.codigo_ruta === asignacion.codigo_ruta
        );
        if (!ruta) return;

        document.getElementById('estado-abordaje-mapa').textContent = asignacion.estatus_alumno;
        document.getElementById('estado-recorrido-mapa').textContent = ruta.estatus_recorrido;

        this.servicioMapa.inicializarMapa(Number(ruta.latitud_actual), Number(ruta.longitud_actual));
        this.servicioMapa.actualizarPosicionMarcador(Number(ruta.latitud_actual), Number(ruta.longitud_actual));
    }
}

const controladorTutor = new ControladorTutor(baseDatos, servicioAutenticacion);
controladorTutor.inicializar();