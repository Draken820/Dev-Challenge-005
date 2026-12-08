class ServicioAutenticacion {
    constructor(repositorio) {
        this.repositorio = repositorio;
        this.CLAVE_SESION = 'edutransit_sesion_activa';
    }

    async iniciarSesion(correoIngresado, passwordIngresado) {
        const correoLimpio = String(correoIngresado || '').trim().toLowerCase();
        const passwordLimpio = String(passwordIngresado || '').trim();

        try {
            const respuesta = await fetch(`${this.repositorio.URL_API}?accion=login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    correo: correoLimpio,
                    password: passwordLimpio
                })
            });

            const resultado = await respuesta.json();
            if (!respuesta.ok || !resultado.exito || !resultado.datos?.usuario) {
                return null;
            }

            const usuario = resultado.datos.usuario;
            const sesionActiva = {
                id_usuario: usuario.id_usuario,
                correo: usuario.correo,
                rol: String(usuario.rol || '').trim().toUpperCase()
            };

            localStorage.setItem(this.CLAVE_SESION, JSON.stringify(sesionActiva));
            return sesionActiva;
        } catch (error) {
            console.error('Error al iniciar sesión:', error);
            return null;
        }
    }

    async registrarNuevoTutor(datosRegistro) {
        const respuesta = await fetch(`${this.repositorio.URL_API}?accion=registro_tutor`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datosRegistro)
        });

        const resultado = await respuesta.json();
        if (!respuesta.ok || !resultado.exito) {
            throw new Error(resultado.mensaje || 'Error al registrar el tutor.');
        }

        const sesion = await this.iniciarSesion(datosRegistro.correo, datosRegistro.password);
        if (!sesion) {
            throw new Error('Cuenta creada, pero no se pudo iniciar sesión automáticamente.');
        }
        return sesion;
    }

    obtenerUsuarioActivo() {
        try {
            const texto = localStorage.getItem(this.CLAVE_SESION);
            return texto ? JSON.parse(texto) : null;
        } catch (_) {
            return null;
        }
    }

    verificarAccesoPorRol(rolRequerido) {
        const usuarioActivo = this.obtenerUsuarioActivo();
        if (!usuarioActivo) {
            window.location.href = 'index.html';
            return null;
        }

        const rolUsuario = String(usuarioActivo.rol || '').trim().toUpperCase();
        const rolEsperado = String(rolRequerido || '').trim().toUpperCase();

        if (rolUsuario !== rolEsperado) {
            window.location.href = 'index.html';
            return null;
        }

        return usuarioActivo;
    }

    cerrarSesion() {
        localStorage.removeItem(this.CLAVE_SESION);
        window.location.href = 'index.html';
    }
}

const servicioAutenticacion = new ServicioAutenticacion(baseDatos);
