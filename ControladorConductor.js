class ControladorConductor {
    constructor(repositorio, autenticacion) {
        this.repositorio = repositorio;
        this.autenticacion = autenticacion;
        this.servicioMapa = new ServicioMapaGps('contenedor-mapa');
        this.codigoRutaActiva = null;
        this.matriculaAlumnoEnfocado = null;
    }

    inicializar() {
        this.autenticacion.verificarAccesoPorRol('CONDUCTOR');
        this.cargarSelectorDeRutas();
        this.configurarEventos();
        this.renderizarVistaCompleta();

        // Si el conductor hace clic en cualquier calle del mapa, mueve la unidad a ese punto exacto y lo guarda en PostgreSQL
        this.servicioMapa.habilitarSeleccionManualEnMapa((lat, lng) => {
            document.getElementById('indicador-modo-gps').textContent = `Ubicación fijada (${lat}, ${lng})`;
            this.guardarCoordenadaRuta(lat, lng, false);
        });
    }

    cargarSelectorDeRutas() {
        const selector = document.getElementById('selector-ruta-conductor');
        const rutas = this.repositorio.datos.rutas || [];
        selector.innerHTML = rutas.map(r =>
            `<option value="${r.codigo_ruta}">${r.codigo_ruta} - ${r.nombre_ruta}</option>`
        ).join('');
        if (!this.codigoRutaActiva && rutas.length > 0) {
            this.codigoRutaActiva = rutas[0].codigo_ruta;
        }
    }

    obtenerRutaActual() {
        return (this.repositorio.datos.rutas || []).find(r => r.codigo_ruta === this.codigoRutaActiva);
    }

    // Comprueba si la hora actual del sistema está dentro del horario establecido en la ruta
    evaluarHorarioEstablecido(horarioTexto) {
        const ahora = new Date();
        const minutosActuales = ahora.getHours() * 60 + ahora.getMinutes();
        const horaActualFormateada = ahora.toTimeString().slice(0, 5);

        const coincidencia = String(horarioTexto || '').match(/(\d{1,2}):(\d{2})\s*a\s*(\d{1,2}):(\d{2})/i);
        if (!coincidencia) {
            return {
                enHorario: true,
                horaActual: horaActualFormateada,
                mensaje: `Horario registrado: ${horarioTexto} | Hora actual: ${horaActualFormateada}`
            };
        }

        const minInicio = Number(coincidencia[1]) * 60 + Number(coincidencia[2]);
        const minFin = Number(coincidencia[3]) * 60 + Number(coincidencia[4]);
        const dentroDeRango = minutosActuales >= minInicio && minutosActuales <= minFin;

        return {
            enHorario: dentroDeRango,
            horaActual: horaActualFormateada,
            rangoTexto: `${coincidencia[1]}:${coincidencia[2]} a ${coincidencia[3]}:${coincidencia[4]}`,
            mensaje: dentroDeRango
                ? `Dentro del horario establecido (${horarioTexto}) - Hora actual: ${horaActualFormateada}`
                : `Fuera del horario establecido (${horarioTexto}) - Hora actual: ${horaActualFormateada}`
        };
    }

    configurarEventos() {
        document.getElementById('selector-ruta-conductor').addEventListener('change', (evento) => {
            this.codigoRutaActiva = evento.target.value;
            this.matriculaAlumnoEnfocado = null;
            this.renderizarVistaCompleta();
        });

        document.getElementById('boton-iniciar-viaje').addEventListener('click', () => this.iniciarViaje());
        document.getElementById('boton-finalizar-viaje').addEventListener('click', () => this.finalizarViaje());
        document.getElementById('boton-reiniciar-viaje').addEventListener('click', () => this.reiniciarViajeDemo());
        document.getElementById('boton-actualizar-estado').addEventListener('click', () => this.actualizarEstadoAlumnoEnfocado());
        document.getElementById('boton-confirmar-recogido').addEventListener('click', () => this.confirmarRecogidoYVolverALista());
        document.getElementById('boton-marcar-ausente-rapido').addEventListener('click', () => this.marcarNoSePresentoYVolver());

        document.getElementById('boton-gps-simulacion').addEventListener('click', () => {
            document.getElementById('indicador-modo-gps').textContent = 'Simulación';
            this.servicioMapa.iniciarSimulacionRecorrido((lat, lng) => {
                this.guardarCoordenadaRuta(lat, lng, true);
            });
        });

        document.getElementById('boton-gps-celular').addEventListener('click', () => {
            document.getElementById('indicador-modo-gps').textContent = 'GPS Real';
            this.servicioMapa.iniciarGpsRealCelular(
                (lat, lng) => this.guardarCoordenadaRuta(lat, lng, false),
                (mensajeError) => alert(mensajeError)
            );
        });
    }

    guardarCoordenadaRuta(latitud, longitud, esSimulacion) {
        const ruta = this.obtenerRutaActual();
        if (!ruta) return;
        ruta.latitud_actual = latitud;
        ruta.longitud_actual = longitud;
        ruta.es_simulacion = esSimulacion;

        this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
            codigo_ruta: ruta.codigo_ruta,
            latitud_actual: latitud,
            longitud_actual: longitud,
            es_simulacion: esSimulacion
        });
    }

    iniciarViaje() {
        const ruta = this.obtenerRutaActual();
        if (!ruta) return;

        const validacion = this.evaluarHorarioEstablecido(ruta.horario);
        if (!validacion.enHorario) {
            const autorizarFueraDeHora = confirm(
                `Aviso de Horario:\nLa ruta ${ruta.codigo_ruta} tiene establecido el horario "${ruta.horario}" y la hora actual es ${validacion.horaActual}.\n\n¿Deseas iniciar el recorrido de todas formas en modo extraordinario / demostración?`
            );
            if (!autorizarFueraDeHora) {
                return;
            }
        }

        ruta.estatus_recorrido = 'EN_RUTA';
        this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
            codigo_ruta: ruta.codigo_ruta,
            estatus_recorrido: 'EN_RUTA'
        });

        this.renderizarVistaCompleta();

        // Arranca el movimiento continuo del ícono desde la posición actual
        document.getElementById('indicador-modo-gps').textContent = 'En movimiento';
        this.servicioMapa.iniciarSimulacionRecorrido((lat, lng) => {
            this.guardarCoordenadaRuta(lat, lng, true);
        });
    }

    seleccionarAlumnoParaIrPorEl(matriculaAlumno) {
        this.matriculaAlumnoEnfocado = matriculaAlumno;
        const asignacion = (this.repositorio.datos.asignaciones || []).find(
            item => item.matricula_alumno === matriculaAlumno
        );
        const ruta = this.obtenerRutaActual();

        if (asignacion && ruta) {
            asignacion.estatus_alumno = 'EN_CAMINO';
            const nuevaLat = Number((Number(ruta.latitud_actual) - 0.0015).toFixed(7));
            const nuevaLng = Number((Number(ruta.longitud_actual) + 0.0015).toFixed(7));
            ruta.latitud_actual = nuevaLat;
            ruta.longitud_actual = nuevaLng;

            this.servicioMapa.animarMarcadorHacia(nuevaLat, nuevaLng, 1400);

            this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
                codigo_ruta: ruta.codigo_ruta,
                matricula_alumno: matriculaAlumno,
                estatus_alumno: 'EN_CAMINO',
                latitud_actual: nuevaLat,
                longitud_actual: nuevaLng
            });
        }

        this.renderizarVistaCompleta();
    }

    finalizarViaje() {
        const ruta = this.obtenerRutaActual();
        if (!ruta) return;

        const asignacionesRuta = (this.repositorio.datos.asignaciones || []).filter(
            item => item.codigo_ruta === this.codigoRutaActiva
        );
        const pendientes = asignacionesRuta.filter(
            item => item.estatus_alumno === 'EN_ESPERA' || item.estatus_alumno === 'EN_CAMINO' || item.estatus_alumno === 'AFUERA'
        );

        if (pendientes.length > 0) {
            const confirmarCierre = confirm(
                `Aún hay ${pendientes.length} alumno(s) sin marcar como A_BORDO o NO_SE_PRESENTO.\n¿Deseas finalizar el recorrido de todas formas?`
            );
            if (!confirmarCierre) return;
        }

        this.servicioMapa.detenerSimulacionYGps();
        this.matriculaAlumnoEnfocado = null;
        ruta.estatus_recorrido = 'FINALIZADO';

        this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
            codigo_ruta: ruta.codigo_ruta,
            estatus_recorrido: 'FINALIZADO'
        });
        this.renderizarVistaCompleta();
    }

    async reiniciarViajeDemo() {
        this.servicioMapa.detenerSimulacionYGps();
        const ruta = this.obtenerRutaActual();
        if (!ruta) return;

        ruta.estatus_recorrido = 'DETENIDO';
        ruta.latitud_actual = 19.6850000;
        ruta.longitud_actual = -99.0120000;
        this.matriculaAlumnoEnfocado = null;

        await this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
            codigo_ruta: ruta.codigo_ruta,
            estatus_recorrido: 'DETENIDO',
            latitud_actual: 19.6850000,
            longitud_actual: -99.0120000
        });

        const asignacionesRuta = (this.repositorio.datos.asignaciones || []).filter(
            item => item.codigo_ruta === this.codigoRutaActiva
        );
        for (const asignacion of asignacionesRuta) {
            asignacion.estatus_alumno = 'EN_ESPERA';
            await this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
                codigo_ruta: ruta.codigo_ruta,
                matricula_alumno: asignacion.matricula_alumno,
                estatus_alumno: 'EN_ESPERA'
            });
        }

        this.renderizarVistaCompleta();
    }

    seleccionarAlumnoParaIrPorEl(matriculaAlumno) {
        this.matriculaAlumnoEnfocado = matriculaAlumno;
        const asignacion = (this.repositorio.datos.asignaciones || []).find(
            item => item.matricula_alumno === matriculaAlumno
        );
        const ruta = this.obtenerRutaActual();

        if (asignacion && ruta) {
            asignacion.estatus_alumno = 'EN_CAMINO';
            // Ya no modifica latitud_actual ni longitud_actual con valores falsos; conserva tu ubicación real
            this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
                codigo_ruta: ruta.codigo_ruta,
                matricula_alumno: matriculaAlumno,
                estatus_alumno: 'EN_CAMINO'
            });
        }

        this.renderizarVistaCompleta();
    }

    actualizarEstadoAlumnoEnfocado() {
        const nuevoEstado = document.getElementById('selector-estado-recoleccion').value;
        const asignacion = (this.repositorio.datos.asignaciones || []).find(
            item => item.matricula_alumno === this.matriculaAlumnoEnfocado
        );

        if (asignacion) {
            asignacion.estatus_alumno = nuevoEstado;
            this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', {
                codigo_ruta: this.codigoRutaActiva,
                matricula_alumno: this.matriculaAlumnoEnfocado,
                estatus_alumno: nuevoEstado
            });
            document.getElementById('enfoque-estado-actual').textContent = nuevoEstado;
        }
    }

    marcarNoSePresentoYVolver() {
        document.getElementById('selector-estado-recoleccion').value = 'NO_SE_PRESENTO';
        this.confirmarRecogidoYVolverALista();
    }

    confirmarRecogidoYVolverALista() {
        const estadoSeleccionado = document.getElementById('selector-estado-recoleccion').value;
        const estadosFinalesValidos = ['A_BORDO', 'NO_SE_PRESENTO', 'ENTREGADO'];

        if (!estadosFinalesValidos.includes(estadoSeleccionado)) {
            alert('Para volver a la tabla general, selecciona "A_BORDO", "NO_SE_PRESENTO" o "ENTREGADO".');
            return;
        }

        const asignacion = (this.repositorio.datos.asignaciones || []).find(
            item => item.matricula_alumno === this.matriculaAlumnoEnfocado
        );
        if (asignacion) {
            asignacion.estatus_alumno = estadoSeleccionado;
        }

        const asignacionesRuta = (this.repositorio.datos.asignaciones || []).filter(
            item => item.codigo_ruta === this.codigoRutaActiva
        );
        const todosAtendidos = asignacionesRuta.every(item =>
            estadosFinalesValidos.includes(item.estatus_alumno)
        );

        const datosActualizacion = {
            codigo_ruta: this.codigoRutaActiva,
            matricula_alumno: this.matriculaAlumnoEnfocado,
            estatus_alumno: estadoSeleccionado
        };

        if (todosAtendidos && asignacionesRuta.length > 0) {
            const ruta = this.obtenerRutaActual();
            if (ruta) ruta.estatus_recorrido = 'FINALIZADO';
            datosActualizacion.estatus_recorrido = 'FINALIZADO';
        }

        this.matriculaAlumnoEnfocado = null;
        this.repositorio.enviarPeticionPhp('actualizar_gps_y_estado', datosActualizacion);
        this.renderizarVistaCompleta();
    }

    renderizarVistaCompleta() {
        const ruta = this.obtenerRutaActual();
        if (!ruta) return;

        document.getElementById('texto-info-ruta').textContent =
            `${ruta.nombre_ruta} | Unidad: ${ruta.placas_vehiculo} (${ruta.horario})`;
        document.getElementById('etiqueta-estado-viaje').textContent = ruta.estatus_recorrido;

        const infoHorario = this.evaluarHorarioEstablecido(ruta.horario);
        const cajaHorario = document.getElementById('aviso-validacion-horario');
        cajaHorario.textContent = infoHorario.mensaje;
        cajaHorario.style.borderLeftColor = infoHorario.enHorario ? '#34d399' : '#fbbf24';

        const panelTabla = document.getElementById('panel-tabla-recoleccion');
        const panelEnfoque = document.getElementById('panel-enfoque-alumno');

        if (ruta.estatus_recorrido === 'DETENIDO') {
            panelTabla.classList.add('oculto');
            panelEnfoque.classList.add('oculto');
        } else if (this.matriculaAlumnoEnfocado !== null) {
            panelTabla.classList.add('oculto');
            panelEnfoque.classList.remove('oculto');
            this.renderizarTarjetaEnfoqueAlumno();
        } else {
            panelEnfoque.classList.add('oculto');
            panelTabla.classList.remove('oculto');
            this.renderizarListaAlumnosMovil();
        }

        this.servicioMapa.inicializarMapa(Number(ruta.latitud_actual), Number(ruta.longitud_actual));
    }

    renderizarListaAlumnosMovil() {
        const contenedor = document.getElementById('contenedor-lista-alumnos-movil');
        const asignaciones = (this.repositorio.datos.asignaciones || []).filter(
            item => item.codigo_ruta === this.codigoRutaActiva
        );

        const totalABordo = asignaciones.filter(a => a.estatus_alumno === 'A_BORDO' || a.estatus_alumno === 'ENTREGADO').length;
        const totalAusentes = asignaciones.filter(a => a.estatus_alumno === 'NO_SE_PRESENTO').length;
        document.getElementById('contador-abordaje').textContent =
            `${totalABordo} a bordo | ${totalAusentes} no se presentó | ${asignaciones.length} total`;

        contenedor.innerHTML = asignaciones.map(asignacion => {
            const alumno = (this.repositorio.datos.alumnos || []).find(
                alu => alu.matricula === asignacion.matricula_alumno
            );
            if (!alumno) return '';

            const yaAtendido = ['A_BORDO', 'NO_SE_PRESENTO', 'ENTREGADO'].includes(asignacion.estatus_alumno);

            let elementoAccion = '';
            if (asignacion.estatus_alumno === 'A_BORDO' || asignacion.estatus_alumno === 'ENTREGADO') {
                elementoAccion = `<span class="texto-pagado">Recogido (${asignacion.estatus_alumno})</span>`;
            } else if (asignacion.estatus_alumno === 'NO_SE_PRESENTO') {
                elementoAccion = `<span class="texto-deuda">No se presentó (NO_SE_PRESENTO)</span>`;
            } else {
                elementoAccion = `
          <button class="boton-azul boton-grande-movil" onclick="controladorConductor.seleccionarAlumnoParaIrPorEl('${alumno.matricula}')">
            Ir por ${alumno.nombre}
          </button>
        `;
            }

            return `
        <div class="item-alumno-movil ${yaAtendido ? 'recogido' : ''}">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <strong>${alumno.nombre} ${alumno.apellido_paterno} (${alumno.grado_grupo})</strong>
            <span class="etiqueta-estado">${asignacion.estatus_alumno}</span>
          </div>
          <div style="font-size: 13px; color: #D0BDF4;">
            Dirección: ${asignacion.parada_abordaje}
          </div>
          <div>${elementoAccion}</div>
        </div>
      `;
        }).join('');
    }

    renderizarTarjetaEnfoqueAlumno() {
        const alumno = (this.repositorio.datos.alumnos || []).find(
            alu => alu.matricula === this.matriculaAlumnoEnfocado
        );
        const asignacion = (this.repositorio.datos.asignaciones || []).find(
            item => item.matricula_alumno === this.matriculaAlumnoEnfocado
        );
        if (!alumno || !asignacion) return;

        const tutorRel = this.repositorio.obtenerRelacionTutorDeAlumno(this.matriculaAlumnoEnfocado);

        document.getElementById('enfoque-nombre-alumno').textContent =
            `${alumno.nombre} ${alumno.apellido_paterno} ${alumno.apellido_materno || ''}`;
        document.getElementById('enfoque-grado-alumno').textContent =
            `${alumno.nivel} - ${alumno.grado_grupo} (Matrícula: ${alumno.matricula})`;
        document.getElementById('enfoque-direccion-alumno').textContent = asignacion.parada_abordaje;
        document.getElementById('enfoque-datos-tutor').innerHTML = tutorRel
            ? `Contacto (${tutorRel.parentesco}): ${tutorRel.nombre} ${tutorRel.apellido_paterno} - Tel: <a href="tel:${tutorRel.telefono}" style="color:#A0D2EB;">${tutorRel.telefono}</a>`
            : '';
        document.getElementById('enfoque-estado-actual').textContent = asignacion.estatus_alumno;
        document.getElementById('selector-estado-recoleccion').value = asignacion.estatus_alumno;
    }
}

const controladorConductor = new ControladorConductor(baseDatos, servicioAutenticacion);
controladorConductor.inicializar();