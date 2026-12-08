class RepositorioBaseDatos {
    constructor() {
        this.URL_API = 'api.php';

        this.datos = {
            usuarios: [],
            tutores: [],
            alumnos: [],
            alumno_tutor: [],
            vehiculos: [],
            conductores: [],
            rutas: [],
            asignaciones: [],
            conceptos_pago: [],
            pagos: []
        };
        this.sincronizarDesdePostgres();
    }

    async sincronizarDesdePostgres() {
        try {
            const respuesta = await fetch(`${this.URL_API}?accion=obtener_estado_completo`);
            if (!respuesta.ok) return;

            const resultado = await respuesta.json();
            if (resultado.exito && resultado.datos) {
                this.datos = resultado.datos;
                this.actualizarVistaActiva();
            }
        } catch (error) {
            console.error('Error al consultar PostgreSQL:', error);
        }
    }

    actualizarVistaActiva() {
        if (typeof controladorAdmin !== 'undefined') {
            controladorAdmin.renderizarTodo();
        }
        if (typeof controladorConductor !== 'undefined') {
            if (!controladorConductor.codigoRutaActiva) {
                controladorConductor.cargarSelectorDeRutas();
            }
            controladorConductor.renderizarVistaCompleta();
        }
        if (typeof controladorTutor !== 'undefined') {
            if (!controladorTutor.matriculaSeleccionada) {
                controladorTutor.cargarSelectorDeHijos();
            }
            controladorTutor.renderizarDatosAlumno();
        }
    }

    async enviarPeticionPhp(accion, cargaDatos = {}) {
        try {
            const respuesta = await fetch(`${this.URL_API}?accion=${encodeURIComponent(accion)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(cargaDatos)
            });
            const resultado = await respuesta.json();
            if (!resultado.exito) {
                console.warn(`Aviso de PostgreSQL (${accion}):`, resultado.mensaje);
            }

            if (accion !== 'actualizar_gps_y_estado') {
                await this.sincronizarDesdePostgres();
            }
            return resultado;
        } catch (error) {
            console.error('Error de conexión con api.php:', error);
            return null;
        }
    }

    guardarDatos() { }
    restablecerFabrica() {
        this.sincronizarDesdePostgres();
    }
    recargarDesdeAlmacenamiento() {
        this.sincronizarDesdePostgres();
        return this.datos;
    }

    obtenerRelacionTutorDeAlumno(matriculaAlumno) {
        const relacion = this.datos.alumno_tutor.find(rel => rel.matricula_alumno === matriculaAlumno);
        if (!relacion) return null;
        const tutor = this.datos.tutores.find(t => Number(t.id_tutor) === Number(relacion.id_tutor));
        return tutor ? { ...tutor, parentesco: relacion.parentesco } : null;
    }

    obtenerConceptoPago(claveConcepto) {
        return this.datos.conceptos_pago.find(c => c.clave_concepto === claveConcepto) || null;
    }
}

const baseDatos = new RepositorioBaseDatos();
