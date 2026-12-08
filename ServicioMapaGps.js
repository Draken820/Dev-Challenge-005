class ServicioMapaGps {
    constructor(idContenedor) {
        this.idContenedor = idContenedor;
        this.mapa = null;
        this.marcador = null;
        this.watchId = null;
        this.iconoBus = L.icon({
            iconUrl: 'https://cdn-icons-png.flaticon.com/512/3448/3448339.png',
            iconSize: [38, 38],
            iconAnchor: [19, 19],
            popupAnchor: [0, -18]
        });
    }

    inicializar(lat = 19.7129, lng = -98.9689, zoom = 15, mostrarIcono = true) {
        const latNum = Number(lat);
        const lngNum = Number(lng);
        const latValida = Number.isFinite(latNum) && latNum !== 0 ? latNum : 19.7129;
        const lngValida = Number.isFinite(lngNum) && lngNum !== 0 ? lngNum : -98.9689;

        if (!this.mapa) {
            this.mapa = L.map(this.idContenedor).setView([latValida, lngValida], zoom);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                attribution: '&copy; OpenStreetMap contributors'
            }).addTo(this.mapa);
        } else {
            this.mapa.invalidateSize();
        }

        if (mostrarIcono) {
            this.actualizarPosicion(latValida, lngValida, true);
        } else {
            this.ocultarMarcador();
            this.mapa.setView([latValida, lngValida], zoom);
        }
    }

    ocultarMarcador() {
        if (this.mapa && this.marcador && this.mapa.hasLayer(this.marcador)) {
            this.mapa.removeLayer(this.marcador);
        }
    }

    actualizarPosicion(lat, lng, centrar = true, textoPopup = '') {
        const latNum = Number(lat);
        const lngNum = Number(lng);
        if (!this.mapa || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
            return;
        }

        if (!this.marcador) {
            this.marcador = L.marker([latNum, lngNum], { icon: this.iconoBus }).addTo(this.mapa);
        } else {
            if (!this.mapa.hasLayer(this.marcador)) {
                this.marcador.addTo(this.mapa);
            }
            this.marcador.setLatLng([latNum, lngNum]);
        }

        if (textoPopup) {
            this.marcador.bindPopup(textoPopup);
        }
        if (centrar) {
            this.mapa.panTo([latNum, lngNum], { animate: true, duration: 0.6 });
        }
    }

    iniciarRastreoReal(alRecibirCoordenadas, alOcurrirError) {
        if (!('geolocation' in navigator)) {
            if (alOcurrirError) alOcurrirError('Este navegador no soporta geolocalización GPS.');
            return;
        }

        this.detenerRastreoReal();

        this.watchId = navigator.geolocation.watchPosition(
            (posicion) => {
                const lat = posicion.coords.latitude;
                const lng = posicion.coords.longitude;
                const precision = Math.round(posicion.coords.accuracy || 0);
                this.actualizarPosicion(lat, lng, true, `Ubicación real (±${precision}m)`);
                if (alRecibirCoordenadas) {
                    alRecibirCoordenadas(lat, lng, precision);
                }
            },
            (error) => {
                let mensaje = 'No se pudo obtener la ubicación GPS real.';
                if (error.code === error.PERMISSION_DENIED) {
                    mensaje = 'Permiso de ubicación denegado. Actívalo en el navegador.';
                } else if (error.code === error.POSITION_UNAVAILABLE) {
                    mensaje = 'Señal GPS no disponible en este momento.';
                } else if (error.code === error.TIMEOUT) {
                    mensaje = 'Tiempo de espera agotado al buscar señal GPS.';
                }
                if (alOcurrirError) alOcurrirError(mensaje);
            },
            {
                enableHighAccuracy: true,
                maximumAge: 0,
                timeout: 15000
            }
        );
    }

    detenerRastreoReal() {
        if (this.watchId !== null && 'geolocation' in navigator) {
            navigator.geolocation.clearWatch(this.watchId);
            this.watchId = null;
        }
    }
}
