class ControladorConductor {
    constructor() {
        this.usuarioActivo = servicioAutenticacion.verificarAccesoPorRol('CONDUCTOR');
        this.mapaGps = new ServicioMapaGps('mapa-conductor');
        this.estadoBD = null;
        this.conductorActual = null;
        this.misRutas = [];
        this.rutaActiva = null;
        this.alumnoEnfocado = null;
        this.ultimoEnvioGps = 0;

        if (this.usuarioActivo) {
            this.iniciar();
        }
    }

    async iniciar() {
        document.getElementById('selector-ruta-conductor').addEventListener('change', (e) => {
            this.seleccionarRuta(e.target.value);
        });
        document.getElementById('btn-iniciar-recorrido').addEventListener('click', () => this.iniciarRecorrido());
        document.getElementById('btn-finalizar-recorrido').addEventListener('click', () => this.finalizarRecorrido());
        document.getElementById('btn-marcar-afuera').addEventListener('click', () => this.cambiarEstadoEnfocado('AFUERA', false));
        document.getElementById('btn-marcar-abordo').addEventListener('click', () => this.cambiarEstadoEnfocado('A_BORDO', true));
        document.getElementById('btn-marcar-ausente').addEventListener('click', () => this.cambiarEstadoEnfocado('NO_SE_PRESENTO', true));
        document.getElementById('btn-volver-lista').addEventListener('click', () => this.cerrarVistaEnfocada());

        await this.cargarDatos();
    }

    async cargarDatos() {
        const resp = await fetch('api.php?accion=obtener_estado_completo', { cache: 'no-store' });
        const json = await resp.json();
        if (!json.exito || !json.datos) return;

        this.estadoBD = json.datos;

        // 1. Buscar estrictamente el conductor de este usuario
        const idUsuario = Number(this.usuarioActivo.id_usuario);
        this.conductorActual = (this.estadoBD.conductores || []).find(
            (c) => Number(c.id_usuario) === idUsuario
        );

        if (!this.conductorActual) {
            document.getElementById('info-conductor-activo').textContent = 'Usuario sin licencia de conductor vinculada.';
            return;
        }

        document.getElementById('info-conductor-activo').textContent =
            `${this.conductorActual.nombre} ${this.conductorActual.apellido_paterno} (${this.conductorActual.licencia})`;

        // 2. Filtrar estrictamente las rutas asignadas a su licencia
        this.misRutas = (this.estadoBD.rutas || []).filter(
            (r) => String(r.licencia_conductor) === String(this.conductorActual.licencia)
        );

        const selector = document.getElementById('selector-ruta-conductor');
        if (this.misRutas.length === 0) {
            selector.innerHTML = '<option value="">Sin rutas asignadas</option>';
            document.getElementById('btn-iniciar-recorrido').disabled = true;
            return;
        }

        selector.innerHTML = this.misRutas
            .map((r) => `<option value="${r.codigo_ruta}">${r.nombre_ruta} (${r.codigo_ruta}) — ${r.horario}</option>`)
            .join('');

        const codigoInicial = this.rutaActiva ? this.rutaActiva.codigo_ruta : this.misRutas[0].codigo_ruta;
        selector.value = codigoInicial;
        this.seleccionarRuta(codigoInicial);
    }

    seleccionarRuta(codigoRuta) {
        this.rutaActiva = this.misRutas.find((r) => String(r.codigo_ruta) === String(codigoRuta)) || null;
        if (!this.rutaActiva) return;

        document.getElementById('aviso-horario').textContent =
            `Horario asignado: ${this.rutaActiva.horario} | Estado actual: ${this.rutaActiva.estatus_recorrido}`;

        this.mapaGps.inicializar(this.rutaActiva.latitud_actual, this.rutaActiva.longitud_actual, 16);

        const enRuta = this.rutaActiva.estatus_recorrido === 'EN_RUTA';
        document.getElementById('btn-iniciar-recorrido').disabled = enRuta;
        document.getElementById('btn-finalizar-recorrido').disabled = !enRuta;

        this.renderizarAlumnosRuta();
    }

    renderizarAlumnosRuta() {
        const contenedor = document.getElementById('lista-alumnos-conductor');
        const asignaciones = (this.estadoBD.asignaciones || []).filter(
            (a) => String(a.codigo_ruta) === String(this.rutaActiva.codigo_ruta)
        );

        if (asignaciones.length === 0) {
            contenedor.innerHTML = '<p>No hay alumnos asignados a esta ruta.</p>';
            return;
        }

        contenedor.innerHTML = asignaciones
            .map((asig) => {
                const al = (this.estadoBD.alumnos || []).find((x) => String(x.matricula) === String(asig.matricula_alumno));
                if (!al) return '';
                return `
          <div class="panel" style="margin-bottom: 10px; padding: 12px;">
            <strong>${al.nombre} ${al.apellido_paterno}</strong> (${al.grado_grupo})<br>
            <small style="color: #D0BDF4;">Parada: ${asig.parada_abordaje}</small><br>
            <small>Estado: <strong>${asig.estatus_alumno}</strong></small>
            <div style="margin-top: 8px;">
              <button type="button" class="boton-azul" style="width: 100%;"
                onclick="controladorConductor.enfocarAlumno('${al.matricula}')">
                Ir por alumno
              </button>
            </div>
          </div>`;
            })
            .join('');
    }

    async iniciarRecorrido() {
        if (!this.rutaActiva) return;

        await this.enviarActualizacionApi({
            codigo_ruta: this.rutaActiva.codigo_ruta,
            estatus_recorrido: 'EN_RUTA',
            es_simulacion: false
        });

        this.rutaActiva.estatus_recorrido = 'EN_RUTA';
        document.getElementById('btn-iniciar-recorrido').disabled = true;
        document.getElementById('btn-finalizar-recorrido').disabled = false;
        document.getElementById('aviso-horario').textContent =
            `Horario asignado: ${this.rutaActiva.horario} | Estado actual: EN_RUTA`;
        document.getElementById('estado-gps-conductor').textContent = 'Buscando señal GPS satelital real...';

        this.mapaGps.iniciarRastreoReal(
            async (lat, lng, precision) => {
                const aviso = precision > 200
                    ? `Señal muy imprecisa (±${precision}m). Activa "Ubicación precisa" en Android.`
                    : `Transmitiendo GPS real: ${lat.toFixed(5)}, ${lng.toFixed(5)} (±${precision}m)`;
                document.getElementById('estado-gps-conductor').textContent = aviso;

                if (precision > 500) return; // Ignora saltos falsos de antena/IP

                const ahora = Date.now();
                if (ahora - this.ultimoEnvioGps >= 2000) {
                    this.ultimoEnvioGps = ahora;
                    await this.enviarActualizacionApi({
                        codigo_ruta: this.rutaActiva.codigo_ruta,
                        estatus_recorrido: 'EN_RUTA',
                        latitud_actual: lat,
                        longitud_actual: lng,
                        es_simulacion: false
                    });
                }
            },
            (mensajeError) => {
                document.getElementById('estado-gps-conductor').textContent = `Error GPS: ${mensajeError}`;
            }
        );
    }

    async finalizarRecorrido() {
        if (!this.rutaActiva) return;

        this.mapaGps.detenerRastreoReal();
        await this.enviarActualizacionApi({
            codigo_ruta: this.rutaActiva.codigo_ruta,
            estatus_recorrido: 'FINALIZADO',
            es_simulacion: false
        });

        this.rutaActiva.estatus_recorrido = 'FINALIZADO';
        document.getElementById('btn-iniciar-recorrido').disabled = false;
        document.getElementById('btn-finalizar-recorrido').disabled = true;
        document.getElementById('estado-gps-conductor').textContent = 'Recorrido finalizado. GPS detenido.';
        document.getElementById('aviso-horario').textContent =
            `Horario asignado: ${this.rutaActiva.horario} | Estado actual: FINALIZADO`;
        this.cerrarVistaEnfocada();
    }

    async enfocarAlumno(matricula) {
        const al = (this.estadoBD.alumnos || []).find((x) => String(x.matricula) === String(matricula));
        const asig = (this.estadoBD.asignaciones || []).find((x) => String(x.matricula_alumno) === String(matricula));
        const rel = (this.estadoBD.alumno_tutor || []).find((x) => String(x.matricula_alumno) === String(matricula));
        const tutor = rel ? (this.estadoBD.tutores || []).find((t) => Number(t.id_tutor) === Number(rel.id_tutor)) : null;

        if (!al || !asig) return;
        this.alumnoEnfocado = al.matricula;

        await this.enviarActualizacionApi({
            matricula_alumno: al.matricula,
            estatus_alumno: 'EN_CAMINO'
        });

        document.getElementById('detalle-alumno-enfocado').innerHTML = `
      <p><strong>Alumno:</strong> ${al.nombre} ${al.apellido_paterno} (${al.grado_grupo})</p>
      <p><strong>Dirección / Parada:</strong> ${asig.parada_abordaje}</p>
      <p><strong>Teléfono Tutor:</strong> ${tutor ? `<a href="tel:${tutor.telefono}" style="color:#A0D2EB;">${tutor.telefono}</a>` : 'No registrado'}</p>
    `;

        document.getElementById('panel-lista-alumnos').classList.add('oculto');
        document.getElementById('panel-alumno-enfocado').classList.remove('oculto');
    }

    async cambiarEstadoEnfocado(nuevoEstado, regresarLista) {
        if (!this.alumnoEnfocado) return;

        await this.enviarActualizacionApi({
            matricula_alumno: this.alumnoEnfocado,
            estatus_alumno: nuevoEstado
        });

        await this.cargarDatos();
        if (regresarLista) {
            this.cerrarVistaEnfocada();
        }
    }

    cerrarVistaEnfocada() {
        this.alumnoEnfocado = null;
        document.getElementById('panel-alumno-enfocado').classList.add('oculto');
        document.getElementById('panel-lista-alumnos').classList.remove('oculto');
    }

    async enviarActualizacionApi(payload) {
        try {
            const resp = await fetch('api.php?accion=actualizar_gps_y_estado', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const json = await resp.json();
            if (!resp.ok || !json.exito) {
                document.getElementById('estado-gps-conductor').textContent =
                    `Error guardando en BD: ${json.mensaje || resp.status}`;
            }
        } catch (error) {
            document.getElementById('estado-gps-conductor').textContent =
                `Error de red al enviar GPS: ${error.message}`;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.controladorConductor = new ControladorConductor();
});