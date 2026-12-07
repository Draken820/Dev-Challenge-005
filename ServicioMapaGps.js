class ServicioMapaGps {
    constructor(idContenedorMapa) {
        this.idContenedorMapa = idContenedorMapa;
        this.mapaLeaflet = null;
        this.marcadorAutobus = null;
        this.lineaRuta = null;
        this.idRastreoHardwareGps = null;
        this.temporizadorSimulador = null;
        this.idAnimacionFrame = null;
        this.movimientoActivo = false;
        this.indiceAvanceSimulacion = 0;
        this.callbackClicMapa = null;

        this.urlIconoAutobus = 'https://cdn-icons-png.flaticon.com/512/3448/3448339.png';

        // Desplazamientos relativos para simular avance continuo desde cualquier ubicación actual
        this.desplazamientosRuta = [
            [0.0000, 0.0000],
            [-0.0012, 0.0012],
            [-0.0024, 0.0025],
            [-0.0036, 0.0038],
            [-0.0048, 0.0050],
            [-0.0060, 0.0062],
            [-0.0048, 0.0050],
            [-0.0024, 0.0025]
        ];
        this.trayectoCoordenadas = [];
    }

    inicializarMapa(latitudInicial, longitudInicial) {
        const contenedor = document.getElementById(this.idContenedorMapa);
        if (!contenedor) return;

        const lat = Number(latitudInicial) || 19.6850;
        const lng = Number(longitudInicial) || -99.0120;

        if (this.mapaLeaflet) {
            // Si el camión no está en medio de una simulación local, desliza suavemente hacia la nueva coordenada
            if (!this.movimientoActivo) {
                this.animarMarcadorHacia(lat, lng, 1200);
            }
            return;
        }

        this.mapaLeaflet = L.map(this.idContenedorMapa).setView([lat, lng], 16);

        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: 'OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(this.mapaLeaflet);

        const iconoCamion = L.icon({
            iconUrl: this.urlIconoAutobus,
            iconSize: [38, 38],
            iconAnchor: [19, 19],
            popupAnchor: [0, -18]
        });

        this.marcadorAutobus = L.marker([lat, lng], {
            icon: iconoCamion,
            draggable: true
        }).addTo(this.mapaLeaflet).bindPopup('Unidad Escolar en Ruta');

        this.generarTrayectoDesdePosicion(lat, lng);

        // Al arrastrar el ícono del camión, recalcula el trayecto desde ese punto
        this.marcadorAutobus.on('dragend', (evento) => {
            const posicion = evento.target.getLatLng();
            const nuevaLat = Number(posicion.lat.toFixed(7));
            const nuevaLng = Number(posicion.lng.toFixed(7));
            this.generarTrayectoDesdePosicion(nuevaLat, nuevaLng);
            if (typeof this.callbackClicMapa === 'function') {
                this.callbackClicMapa(nuevaLat, nuevaLng);
            }
        });

        // Al hacer clic en cualquier calle del mapa, el camión se mueve suavemente hacia ese punto
        this.mapaLeaflet.on('click', (evento) => {
            const nuevaLat = Number(evento.latlng.lat.toFixed(7));
            const nuevaLng = Number(evento.latlng.lng.toFixed(7));
            this.animarMarcadorHacia(nuevaLat, nuevaLng, 1000);
            this.generarTrayectoDesdePosicion(nuevaLat, nuevaLng);
            if (typeof this.callbackClicMapa === 'function') {
                this.callbackClicMapa(nuevaLat, nuevaLng);
            }
        });
    }

    generarTrayectoDesdePosicion(latBase, lngBase) {
        this.trayectoCoordenadas = this.desplazamientosRuta.map(([dLat, dLng]) => [
            Number((latBase + dLat).toFixed(7)),
            Number((lngBase + dLng).toFixed(7))
        ]);

        if (!this.mapaLeaflet) return;

        if (this.lineaRuta) {
            this.lineaRuta.setLatLngs(this.trayectoCoordenadas);
        } else {
            this.lineaRuta = L.polyline(this.trayectoCoordenadas, {
                color: '#8458B3',
                weight: 5,
                opacity: 0.85
            }).addTo(this.mapaLeaflet);
        }
    }

    habilitarSeleccionManualEnMapa(callbackCoordenadaSeleccionada) {
        this.callbackClicMapa = callbackCoordenadaSeleccionada;
    }

    // Interpolación suave para que el ícono avance visualmente por el mapa
    animarMarcadorHacia(latDestino, lngDestino, duracionMs = 1500) {
        if (!this.marcadorAutobus || !this.mapaLeaflet) return;

        if (this.idAnimacionFrame) {
            cancelAnimationFrame(this.idAnimacionFrame);
        }

        const posicionInicial = this.marcadorAutobus.getLatLng();
        const latInicio = posicionInicial.lat;
        const lngInicio = posicionInicial.lng;
        const diferenciaLat = latDestino - latInicio;
        const diferenciaLng = lngDestino - lngInicio;

        if (Math.abs(diferenciaLat) < 0.000001 && Math.abs(diferenciaLng) < 0.000001) {
            return;
        }

        const tiempoInicio = performance.now();

        const ejecutarPaso = (tiempoActual) => {
            const transcurrido = tiempoActual - tiempoInicio;
            const progreso = Math.min(transcurrido / duracionMs, 1);

            const latActual = latInicio + diferenciaLat * progreso;
            const lngActual = lngInicio + diferenciaLng * progreso;

            this.marcadorAutobus.setLatLng([latActual, lngActual]);

            if (progreso < 1) {
                this.idAnimacionFrame = requestAnimationFrame(ejecutarPaso);
            } else {
                this.idAnimacionFrame = null;
            }
        };

        this.idAnimacionFrame = requestAnimationFrame(ejecutarPaso);
    }

    actualizarPosicionMarcador(latitud, longitud, centrarCamara = false) {
        this.animarMarcadorHacia(Number(latitud), Number(longitud), 1200);
        if (centrarCamara && this.mapaLeaflet) {
            this.mapaLeaflet.panTo([latitud, longitud]);
        }
    }

    iniciarGpsRealCelular(callbackNuevaCoordenada, callbackError) {
        if (!('geolocation' in navigator)) {
            callbackError('Tu navegador no soporta geolocalización GPS.');
            return;
        }

        this.detenerSimulacionYGps();
        this.movimientoActivo = true;

        navigator.geolocation.getCurrentPosition(
            (posicion) => {
                const lat = Number(posicion.coords.latitude.toFixed(7));
                const lng = Number(posicion.coords.longitude.toFixed(7));
                this.generarTrayectoDesdePosicion(lat, lng);
                this.animarMarcadorHacia(lat, lng, 800);
                if (this.mapaLeaflet) this.mapaLeaflet.setView([lat, lng], 17);
                callbackNuevaCoordenada(lat, lng, false);
            },
            (error) => {
                this.movimientoActivo = false;
                callbackError('No se pudo leer el GPS: ' + error.message);
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
        );

        this.idRastreoHardwareGps = navigator.geolocation.watchPosition(
            (posicion) => {
                const lat = Number(posicion.coords.latitude.toFixed(7));
                const lng = Number(posicion.coords.longitude.toFixed(7));
                this.animarMarcadorHacia(lat, lng, 1000);
                callbackNuevaCoordenada(lat, lng, false);
            },
            () => { },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
        );
    }

    iniciarSimulacionRecorrido(callbackNuevaCoordenada) {
        this.detenerSimulacionYGps();
        this.movimientoActivo = true;

        // Toma como punto de partida la posición actual donde esté colocado el camión
        if (this.marcadorAutobus) {
            const posActual = this.marcadorAutobus.getLatLng();
            this.generarTrayectoDesdePosicion(posActual.lat, posActual.lng);
        }

        this.indiceAvanceSimulacion = 0;

        this.temporizadorSimulador = setInterval(() => {
            this.indiceAvanceSimulacion = (this.indiceAvanceSimulacion + 1) % this.trayectoCoordenadas.length;
            const [lat, lng] = this.trayectoCoordenadas[this.indiceAvanceSimulacion];
            this.animarMarcadorHacia(lat, lng, 1800);
            callbackNuevaCoordenada(lat, lng, true);
        }, 2000);
    }

    detenerSimulacionYGps() {
        this.movimientoActivo = false;
        if (this.idAnimacionFrame) {
            cancelAnimationFrame(this.idAnimacionFrame);
            this.idAnimacionFrame = null;
        }
        if (this.temporizadorSimulador) {
            clearInterval(this.temporizadorSimulador);
            this.temporizadorSimulador = null;
        }
        if (this.idRastreoHardwareGps !== null && 'geolocation' in navigator) {
            navigator.geolocation.clearWatch(this.idRastreoHardwareGps);
            this.idRastreoHardwareGps = null;
        }
    }
}