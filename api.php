<?php
declare(strict_types=1);

session_start();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

require_once __DIR__ . '/ConexionBaseDatos.php';

function responderJson(bool $exito, string $mensaje, mixed $datos = null, int $codigoHttp = 200): never
{
    http_response_code($codigoHttp);
    echo json_encode([
        'exito' => $exito,
        'mensaje' => $mensaje,
        'datos' => $datos,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

function leerEntradaJson(): array
{
    $cuerpo = file_get_contents('php://input');
    if ($cuerpo === false || trim($cuerpo) === '') {
        return $_POST;
    }
    $decodificado = json_decode($cuerpo, true);
    return is_array($decodificado) ? $decodificado : [];
}

function verificarPasswordSeguro(string $passwordIngresado, string $passwordGuardado): bool
{
    if (password_verify($passwordIngresado, $passwordGuardado)) {
        return true;
    }
    return hash_equals($passwordGuardado, $passwordIngresado);
}

function verificarRenovacionMensual(PDO $pdo): void
{
    $ahora = new DateTime('now', new DateTimeZone('America/Mexico_City'));
    $meses = [
        1 => 'Enero', 2 => 'Febrero', 3 => 'Marzo', 4 => 'Abril',
        5 => 'Mayo', 6 => 'Junio', 7 => 'Julio', 8 => 'Agosto',
        9 => 'Septiembre', 10 => 'Octubre', 11 => 'Noviembre', 12 => 'Diciembre'
    ];
    $numMes = (int)$ahora->format('n');
    $anio = $ahora->format('Y');
    $periodoActual = $meses[$numMes] . ' ' . $anio;
    $prefijoFolio = 'M' . $ahora->format('ym');

    $concepto = $pdo->query(
        "SELECT clave_concepto, costo FROM conceptos_pago
         WHERE UPPER(clave_concepto) LIKE 'MENS%' OR LOWER(nombre_concepto) LIKE '%mensualidad%'
         ORDER BY clave_concepto LIMIT 1"
    )->fetch();

    if (!$concepto) {
        return;
    }

    $alumnos = $pdo->query('SELECT matricula FROM alumnos WHERE activo = TRUE')->fetchAll();
    if (empty($alumnos)) {
        return;
    }

    $stmtExiste = $pdo->prepare(
        'SELECT 1 FROM pagos WHERE matricula_alumno = :mat AND LOWER(TRIM(periodo)) = LOWER(:per) LIMIT 1'
    );
    $stmtInsert = $pdo->prepare(
        "INSERT INTO pagos (folio_pago, matricula_alumno, clave_concepto, periodo, monto_total, monto_pagado, metodo_pago, estatus, fecha_pago)
         VALUES (:folio, :mat, :clave, :per, :total, 0.00, 'EFECTIVO', 'PENDIENTE', CURRENT_DATE)
         ON CONFLICT (folio_pago) DO NOTHING"
    );

    foreach ($alumnos as $al) {
        $mat = trim((string)$al['matricula']);
        $stmtExiste->execute([':mat' => $mat, ':per' => $periodoActual]);
        if (!$stmtExiste->fetchColumn()) {
            $matLimpia = preg_replace('/[^A-Z0-9]/', '', strtoupper($mat));
            $folioAuto = $prefijoFolio . '-' . substr((string)$matLimpia, -10);
            $stmtInsert->execute([
                ':folio' => $folioAuto,
                ':mat' => $mat,
                ':clave' => $concepto['clave_concepto'],
                ':per' => $periodoActual,
                ':total' => (float)$concepto['costo'],
            ]);
        }
    }
}

try {
    $pdo = ConexionBaseDatos::obtenerConexion();
    $accion = trim((string)($_GET['accion'] ?? ''));
    $entrada = leerEntradaJson();

    switch ($accion) {
        // =========================================================
        // 1. AUTENTICACIÓN Y REGISTRO
        // =========================================================
        case 'login': {
            $correo = strtolower(trim((string)($entrada['correo'] ?? '')));
            $password = trim((string)($entrada['password'] ?? ''));

            if ($correo === '' || $password === '') {
                responderJson(false, 'Debes ingresar correo y contraseña.', null, 400);
            }

            $stmt = $pdo->prepare('SELECT id_usuario, correo, password, rol FROM usuarios WHERE LOWER(correo) = :correo LIMIT 1');
            $stmt->execute([':correo' => $correo]);
            $usuario = $stmt->fetch();

            if (!$usuario || !verificarPasswordSeguro($password, (string)$usuario['password'])) {
                responderJson(false, 'Correo o contraseña incorrectos.', null, 401);
            }

            $datosSesion = [
                'id_usuario' => (int)$usuario['id_usuario'],
                'correo' => (string)$usuario['correo'],
                'rol' => strtoupper(trim((string)$usuario['rol'])),
            ];
            $_SESSION['usuario'] = $datosSesion;

            responderJson(true, 'Inicio de sesión exitoso.', ['usuario' => $datosSesion]);
        }

        case 'logout': {
            $_SESSION = [];
            session_destroy();
            responderJson(true, 'Sesión cerrada correctamente.');
        }

        case 'registro_tutor': {
            $nombre = trim((string)($entrada['nombre'] ?? ''));
            $apPat = trim((string)($entrada['apellido_paterno'] ?? ''));
            $apMat = trim((string)($entrada['apellido_materno'] ?? ''));
            $telefono = trim((string)($entrada['telefono'] ?? ''));
            $municipio = trim((string)($entrada['municipio'] ?? 'Tecámac'));
            $direccion = trim((string)($entrada['direccion'] ?? ''));
            $correo = strtolower(trim((string)($entrada['correo'] ?? '')));
            $password = trim((string)($entrada['password'] ?? '1234'));

            if ($nombre === '' || $apPat === '' || $correo === '' || $password === '') {
                responderJson(false, 'Faltan campos obligatorios para el registro.', null, 400);
            }

            $existe = $pdo->prepare('SELECT 1 FROM usuarios WHERE LOWER(correo) = :correo');
            $existe->execute([':correo' => $correo]);
            if ($existe->fetchColumn()) {
                responderJson(false, 'Ese correo ya está registrado.', null, 409);
            }

            $pdo->beginTransaction();
            try {
                $hash = password_hash($password, PASSWORD_BCRYPT);
                $stmtU = $pdo->prepare(
                    "INSERT INTO usuarios (correo, password, rol) VALUES (:correo, :pass, 'TUTOR') RETURNING id_usuario"
                );
                $stmtU->execute([':correo' => $correo, ':pass' => $hash]);
                $idUsuario = (int)$stmtU->fetchColumn();

                $stmtT = $pdo->prepare(
                    'INSERT INTO tutores (id_usuario, nombre, apellido_paterno, apellido_materno, telefono, direccion, municipio)
                     VALUES (:id_u, :nom, :ap_p, :ap_m, :tel, :dir, :mun)'
                );
                $stmtT->execute([
                    ':id_u' => $idUsuario,
                    ':nom' => $nombre,
                    ':ap_p' => $apPat,
                    ':ap_m' => $apMat,
                    ':tel' => $telefono,
                    ':dir' => $direccion,
                    ':mun' => $municipio,
                ]);

                $pdo->commit();
                responderJson(true, 'Cuenta de tutor creada correctamente.', ['id_usuario' => $idUsuario]);
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
        }

        // =========================================================
        // 2. CONSULTA GLOBAL Y FILTRADA POR TUTOR
        // =========================================================
        case 'obtener_estado_completo': {
            verificarRenovacionMensual($pdo);

            $usuarioSesion = $_SESSION['usuario'] ?? null;
            $rolActivo = strtoupper(trim((string)($usuarioSesion['rol'] ?? ($_GET['rol'] ?? ''))));
            $idUsuarioActivo = (int)($usuarioSesion['id_usuario'] ?? ($_GET['id_usuario'] ?? 0));

            if ($rolActivo === 'TUTOR' && $idUsuarioActivo > 0) {
                $stmtTutor = $pdo->prepare('SELECT * FROM tutores WHERE id_usuario = :id_u');
                $stmtTutor->execute([':id_u' => $idUsuarioActivo]);
                $tutores = $stmtTutor->fetchAll();

                $idTutor = !empty($tutores) ? (int)$tutores[0]['id_tutor'] : 0;

                $stmtRel = $pdo->prepare('SELECT * FROM alumno_tutor WHERE id_tutor = :id_t');
                $stmtRel->execute([':id_t' => $idTutor]);
                $relaciones = $stmtRel->fetchAll();

                $stmtAlumnos = $pdo->prepare(
                    'SELECT a.* FROM alumnos a
                     INNER JOIN alumno_tutor rel ON rel.matricula_alumno = a.matricula
                     WHERE rel.id_tutor = :id_t
                     ORDER BY a.matricula'
                );
                $stmtAlumnos->execute([':id_t' => $idTutor]);
                $alumnos = $stmtAlumnos->fetchAll();

                $stmtAsig = $pdo->prepare(
                    'SELECT asig.* FROM asignaciones asig
                     INNER JOIN alumno_tutor rel ON rel.matricula_alumno = asig.matricula_alumno
                     WHERE rel.id_tutor = :id_t'
                );
                $stmtAsig->execute([':id_t' => $idTutor]);
                $asignaciones = $stmtAsig->fetchAll();

                $stmtRutas = $pdo->prepare(
                    'SELECT DISTINCT r.* FROM rutas r
                     INNER JOIN asignaciones asig ON asig.codigo_ruta = r.codigo_ruta
                     INNER JOIN alumno_tutor rel ON rel.matricula_alumno = asig.matricula_alumno
                     WHERE rel.id_tutor = :id_t'
                );
                $stmtRutas->execute([':id_t' => $idTutor]);
                $rutas = $stmtRutas->fetchAll();

                $stmtVehiculos = $pdo->prepare(
                    'SELECT DISTINCT v.* FROM vehiculos v
                     INNER JOIN rutas r ON r.placas_vehiculo = v.placas
                     INNER JOIN asignaciones asig ON asig.codigo_ruta = r.codigo_ruta
                     INNER JOIN alumno_tutor rel ON rel.matricula_alumno = asig.matricula_alumno
                     WHERE rel.id_tutor = :id_t'
                );
                $stmtVehiculos->execute([':id_t' => $idTutor]);
                $vehiculos = $stmtVehiculos->fetchAll();

                $stmtConductores = $pdo->prepare(
                    'SELECT DISTINCT c.* FROM conductores c
                     INNER JOIN rutas r ON r.licencia_conductor = c.licencia
                     INNER JOIN asignaciones asig ON asig.codigo_ruta = r.codigo_ruta
                     INNER JOIN alumno_tutor rel ON rel.matricula_alumno = asig.matricula_alumno
                     WHERE rel.id_tutor = :id_t'
                );
                $stmtConductores->execute([':id_t' => $idTutor]);
                $conductores = $stmtConductores->fetchAll();

                $stmtPagos = $pdo->prepare(
                    'SELECT p.*, GREATEST(0, p.monto_total - p.monto_pagado) AS adeudo FROM pagos p
                     INNER JOIN alumno_tutor rel ON rel.matricula_alumno = p.matricula_alumno
                     WHERE rel.id_tutor = :id_t
                     ORDER BY p.fecha_pago DESC, p.folio_pago DESC'
                );
                $stmtPagos->execute([':id_t' => $idTutor]);
                $pagos = $stmtPagos->fetchAll();

                $datos = [
                    'usuarios' => [],
                    'tutores' => $tutores,
                    'alumnos' => $alumnos,
                    'alumno_tutor' => $relaciones,
                    'vehiculos' => $vehiculos,
                    'conductores' => $conductores,
                    'rutas' => $rutas,
                    'asignaciones' => $asignaciones,
                    'conceptos_pago' => $pdo->query('SELECT * FROM conceptos_pago ORDER BY clave_concepto')->fetchAll(),
                    'pagos' => $pagos,
                ];
                responderJson(true, 'Datos filtrados para tutor.', $datos);
            }

            $datos = [
                'usuarios' => $pdo->query('SELECT id_usuario, correo, rol FROM usuarios ORDER BY id_usuario')->fetchAll(),
                'tutores' => $pdo->query('SELECT * FROM tutores ORDER BY id_tutor')->fetchAll(),
                'alumnos' => $pdo->query('SELECT * FROM alumnos ORDER BY matricula')->fetchAll(),
                'alumno_tutor' => $pdo->query('SELECT * FROM alumno_tutor')->fetchAll(),
                'vehiculos' => $pdo->query('SELECT * FROM vehiculos ORDER BY placas')->fetchAll(),
                'conductores' => $pdo->query('SELECT * FROM conductores ORDER BY licencia')->fetchAll(),
                'rutas' => $pdo->query('SELECT * FROM rutas ORDER BY codigo_ruta')->fetchAll(),
                'asignaciones' => $pdo->query('SELECT * FROM asignaciones ORDER BY matricula_alumno')->fetchAll(),
                'conceptos_pago' => $pdo->query('SELECT * FROM conceptos_pago ORDER BY clave_concepto')->fetchAll(),
                'pagos' => $pdo->query('SELECT *, GREATEST(0, monto_total - monto_pagado) AS adeudo FROM pagos ORDER BY fecha_pago DESC, folio_pago DESC')->fetchAll(),
            ];
            responderJson(true, 'Conectado correctamente a PostgreSQL.', $datos);
        }

        // =========================================================
        // 3. GPS REAL Y ESTADO DEL RECORRIDO / ALUMNO
        // =========================================================
        case 'actualizar_gps_y_estado': {
            $actualizado = false;

            if (!empty($entrada['codigo_ruta'])) {
                $campos = [];
                $params = [':codigo' => trim((string)$entrada['codigo_ruta'])];

                if (isset($entrada['estatus_recorrido'])) {
                    $campos[] = 'estatus_recorrido = :estatus';
                    $params[':estatus'] = strtoupper(trim((string)$entrada['estatus_recorrido']));
                }
                if (isset($entrada['latitud_actual']) && is_numeric($entrada['latitud_actual'])) {
                    $campos[] = 'latitud_actual = :lat';
                    $params[':lat'] = (float)$entrada['latitud_actual'];
                }
                if (isset($entrada['longitud_actual']) && is_numeric($entrada['longitud_actual'])) {
                    $campos[] = 'longitud_actual = :lng';
                    $params[':lng'] = (float)$entrada['longitud_actual'];
                }
                if (isset($entrada['es_simulacion'])) {
                    $campos[] = 'es_simulacion = :sim';
                    $params[':sim'] = filter_var($entrada['es_simulacion'], FILTER_VALIDATE_BOOLEAN) ? 'true' : 'false';
                }

                if (!empty($campos)) {
                    $sql = 'UPDATE rutas SET ' . implode(', ', $campos) . ' WHERE codigo_ruta = :codigo';
                    $stmt = $pdo->prepare($sql);
                    $stmt->execute($params);
                    $actualizado = true;

                    if (($params[':estatus'] ?? '') === 'FINALIZADO') {
                        $stmtEnt = $pdo->prepare(
                            "UPDATE asignaciones
                             SET estatus_alumno = 'ENTREGADO',
                                 fecha_hora_entrega = (NOW() AT TIME ZONE 'America/Mexico_City')
                             WHERE codigo_ruta = :codigo
                               AND estatus_alumno <> 'NO_SE_PRESENTO'"
                        );
                        $stmtEnt->execute([':codigo' => $params[':codigo']]);
                    }

                    if (($params[':estatus'] ?? '') === 'EN_RUTA' && !isset($entrada['latitud_actual'])) {
                        $stmtReset = $pdo->prepare(
                            "UPDATE asignaciones
                             SET estatus_alumno = 'EN_ESPERA',
                                 fecha_hora_entrega = NULL
                             WHERE codigo_ruta = :codigo
                               AND estatus_alumno = 'ENTREGADO'"
                        );
                        $stmtReset->execute([':codigo' => $params[':codigo']]);
                    }
                }
            }

            if (!empty($entrada['matricula_alumno']) && !empty($entrada['estatus_alumno'])) {
                $stmt = $pdo->prepare(
                    'UPDATE asignaciones SET estatus_alumno = :estatus WHERE matricula_alumno = :mat'
                );
                $stmt->execute([
                    ':estatus' => strtoupper(trim((string)$entrada['estatus_alumno'])),
                    ':mat' => trim((string)$entrada['matricula_alumno']),
                ]);
                $actualizado = true;
            }

            if (!$actualizado) {
                responderJson(false, 'No se enviaron parámetros válidos para actualizar.', null, 400);
            }

            responderJson(true, 'Estado actualizado correctamente.');
        }

        // =========================================================
        // 4. CRUD ADMINISTRADOR
        // =========================================================
        case 'guardar_tutor': {
            $idTutor = !empty($entrada['id_tutor']) ? (int)$entrada['id_tutor'] : 0;
            $nombre = trim((string)($entrada['nombre'] ?? ''));
            $apPat = trim((string)($entrada['apellido_paterno'] ?? ''));
            $apMat = trim((string)($entrada['apellido_materno'] ?? ''));
            $telefono = trim((string)($entrada['telefono'] ?? ''));
            $municipio = trim((string)($entrada['municipio'] ?? 'Tecámac'));
            $direccion = trim((string)($entrada['direccion'] ?? ''));
            $correo = strtolower(trim((string)($entrada['correo'] ?? '')));

            if ($idTutor > 0) {
                $stmt = $pdo->prepare(
                    'UPDATE tutores
                     SET nombre = :nom, apellido_paterno = :ap_p, apellido_materno = :ap_m,
                         telefono = :tel, direccion = :dir, municipio = :mun
                     WHERE id_tutor = :id_t'
                );
                $stmt->execute([
                    ':nom' => $nombre,
                    ':ap_p' => $apPat,
                    ':ap_m' => $apMat,
                    ':tel' => $telefono,
                    ':dir' => $direccion,
                    ':mun' => $municipio,
                    ':id_t' => $idTutor,
                ]);
                responderJson(true, 'Tutor actualizado correctamente.');
            }

            if ($correo === '') {
                responderJson(false, 'El correo del tutor es obligatorio.', null, 400);
            }

            $pdo->beginTransaction();
            try {
                $stmtExist = $pdo->prepare('SELECT id_usuario FROM usuarios WHERE LOWER(correo) = :correo');
                $stmtExist->execute([':correo' => $correo]);
                $idExistente = $stmtExist->fetchColumn();

                if ($idExistente) {
                    $idUsuario = (int)$idExistente;
                } else {
                    $stmtU = $pdo->prepare(
                        "INSERT INTO usuarios (correo, password, rol) VALUES (:c, :p, 'TUTOR') RETURNING id_usuario"
                    );
                    $stmtU->execute([':c' => $correo, ':p' => password_hash('1234', PASSWORD_BCRYPT)]);
                    $idUsuario = (int)$stmtU->fetchColumn();
                }

                $stmtT = $pdo->prepare(
                    'INSERT INTO tutores (id_usuario, nombre, apellido_paterno, apellido_materno, telefono, direccion, municipio)
                     VALUES (:id_u, :nom, :ap_p, :ap_m, :tel, :dir, :mun)'
                );
                $stmtT->execute([
                    ':id_u' => $idUsuario,
                    ':nom' => $nombre,
                    ':ap_p' => $apPat,
                    ':ap_m' => $apMat,
                    ':tel' => $telefono,
                    ':dir' => $direccion,
                    ':mun' => $municipio,
                ]);

                $pdo->commit();
                responderJson(true, 'Tutor registrado correctamente (contraseña inicial: 1234).');
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
        }

        case 'eliminar_tutor': {
            $idTutor = (int)($entrada['id_tutor'] ?? 0);
            $stmt = $pdo->prepare('DELETE FROM tutores WHERE id_tutor = :id_t');
            $stmt->execute([':id_t' => $idTutor]);
            responderJson(true, 'Tutor eliminado correctamente.');
        }

        case 'guardar_vehiculo': {
            $stmt = $pdo->prepare(
                'INSERT INTO vehiculos (placas, modelo, color, capacidad, poliza_seguro, estatus)
                 VALUES (:placas, :modelo, :color, :capacidad, :poliza, :estatus)
                 ON CONFLICT (placas) DO UPDATE SET
                   modelo = EXCLUDED.modelo,
                   color = EXCLUDED.color,
                   capacidad = EXCLUDED.capacidad,
                   poliza_seguro = EXCLUDED.poliza_seguro,
                   estatus = EXCLUDED.estatus'
            );
            $stmt->execute([
                ':placas' => strtoupper(trim((string)($entrada['placas'] ?? ''))),
                ':modelo' => trim((string)($entrada['modelo'] ?? '')),
                ':color' => trim((string)($entrada['color'] ?? '')),
                ':capacidad' => max(1, (int)($entrada['capacidad'] ?? 15)),
                ':poliza' => trim((string)($entrada['poliza_seguro'] ?? '')),
                ':estatus' => strtoupper(trim((string)($entrada['estatus'] ?? 'ACTIVO'))),
            ]);
            responderJson(true, 'Vehículo guardado correctamente.');
        }

        case 'eliminar_vehiculo': {
            $stmt = $pdo->prepare('DELETE FROM vehiculos WHERE placas = :placas');
            $stmt->execute([':placas' => trim((string)($entrada['placas'] ?? ''))]);
            responderJson(true, 'Vehículo eliminado.');
        }

        case 'guardar_conductor': {
            $licencia = strtoupper(trim((string)($entrada['licencia'] ?? '')));
            $correo = strtolower(trim((string)($entrada['correo'] ?? '')));
            $password = trim((string)($entrada['password'] ?? '1234'));
            $idUsuario = isset($entrada['id_usuario']) && $entrada['id_usuario'] !== '' ? (int)$entrada['id_usuario'] : null;

            $pdo->beginTransaction();
            try {
                if ($idUsuario === null) {
                    $stmtCur = $pdo->prepare('SELECT id_usuario FROM conductores WHERE licencia = :lic');
                    $stmtCur->execute([':lic' => $licencia]);
                    $idActual = $stmtCur->fetchColumn();

                    if ($idActual) {
                        $idUsuario = (int)$idActual;
                    } else {
                        $correoAuto = $correo !== '' ? $correo : strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $licencia)) . '@edutransit.mx';
                        $stmtExist = $pdo->prepare('SELECT id_usuario FROM usuarios WHERE LOWER(correo) = :correo');
                        $stmtExist->execute([':correo' => $correoAuto]);
                        $idExistente = $stmtExist->fetchColumn();

                        if ($idExistente) {
                            $idUsuario = (int)$idExistente;
                        } else {
                            $stmtU = $pdo->prepare(
                                "INSERT INTO usuarios (correo, password, rol) VALUES (:c, :p, 'CONDUCTOR') RETURNING id_usuario"
                            );
                            $stmtU->execute([':c' => $correoAuto, ':p' => password_hash($password, PASSWORD_BCRYPT)]);
                            $idUsuario = (int)$stmtU->fetchColumn();
                        }
                    }
                }

                $stmt = $pdo->prepare(
                    'INSERT INTO conductores (licencia, id_usuario, nombre, apellido_paterno, apellido_materno, telefono, estatus)
                     VALUES (:lic, :id_u, :nom, :ap_p, :ap_m, :tel, :est)
                     ON CONFLICT (licencia) DO UPDATE SET
                       id_usuario = COALESCE(EXCLUDED.id_usuario, conductores.id_usuario),
                       nombre = EXCLUDED.nombre,
                       apellido_paterno = EXCLUDED.apellido_paterno,
                       apellido_materno = EXCLUDED.apellido_materno,
                       telefono = EXCLUDED.telefono,
                       estatus = EXCLUDED.estatus'
                );
                $stmt->execute([
                    ':lic' => $licencia,
                    ':id_u' => $idUsuario,
                    ':nom' => trim((string)($entrada['nombre'] ?? '')),
                    ':ap_p' => trim((string)($entrada['apellido_paterno'] ?? '')),
                    ':ap_m' => trim((string)($entrada['apellido_materno'] ?? '')),
                    ':tel' => trim((string)($entrada['telefono'] ?? '')),
                    ':est' => strtoupper(trim((string)($entrada['estatus'] ?? 'ACTIVO'))),
                ]);

                $pdo->commit();
                responderJson(true, 'Conductor guardado correctamente.');
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
        }

        case 'eliminar_conductor': {
            $stmt =$pdo->prepare('DELETE FROM conductores WHERE licencia = :lic');
            $stmt->execute([':lic' => trim((string)($entrada['licencia'] ?? ''))]);
            responderJson(true, 'Conductor eliminado.');
        }

        case 'guardar_ruta': {
            $stmt = $pdo->prepare(
                'INSERT INTO rutas (codigo_ruta, nombre_ruta, turno, horario, placas_vehiculo, licencia_conductor, estatus_recorrido, latitud_actual, longitud_actual, es_simulacion)
                 VALUES (:cod, :nom, :turno, :hor, :placas, :lic, :est, :lat, :lng, false)
                 ON CONFLICT (codigo_ruta) DO UPDATE SET
                   nombre_ruta = EXCLUDED.nombre_ruta,
                   turno = EXCLUDED.turno,
                   horario = EXCLUDED.horario,
                   placas_vehiculo = EXCLUDED.placas_vehiculo,
                   licencia_conductor = EXCLUDED.licencia_conductor'
            );$stmt->execute([
                ':cod' => strtoupper(trim((string)($entrada['codigo_ruta'] ?? ''))),
                ':nom' => trim((string)($entrada['nombre_ruta'] ?? '')),
                ':turno' => strtoupper(trim((string)($entrada['turno'] ?? 'MATUTINO'))),
                ':hor' => trim((string)($entrada['horario'] ?? '')),
                ':placas' => trim((string)($entrada['placas_vehiculo'] ?? '')),
                ':lic' => trim((string)($entrada['licencia_conductor'] ?? '')),
                ':est' => strtoupper(trim((string)($entrada['estatus_recorrido'] ?? 'DETENIDO'))),
                ':lat' => (float)($entrada['latitud_actual'] ?? 19.7129),
                ':lng' => (float)($entrada['longitud_actual'] ?? -98.9689),
            ]);
            responderJson(true, 'Ruta guardada correctamente.');
        }

        case 'eliminar_ruta': {
            $stmt =$pdo->prepare('DELETE FROM rutas WHERE codigo_ruta = :cod');
            $stmt->execute([':cod' => trim((string)($entrada['codigo_ruta'] ?? ''))]);
            responderJson(true, 'Ruta eliminada.');
        }

        case 'guardar_alumno': {
            $matricula = strtoupper(trim((string)($entrada['matricula'] ?? '')));
            $codigoRuta = strtoupper(trim((string)($entrada['codigo_ruta'] ?? '')));
            $parada = trim((string)($entrada['parada_abordaje'] ?? ''));

            // Validar capacidad de la ruta si se envió codigo_ruta
            if ($codigoRuta !== '') {$stmtCap = $pdo->prepare(
                    'SELECT v.capacidad,
                            (SELECT COUNT(*) FROM asignaciones a
                             WHERE a.codigo_ruta = r.codigo_ruta AND a.matricula_alumno <> :mat) AS ocupados
                     FROM rutas r
                     INNER JOIN vehiculos v ON v.placas = r.placas_vehiculo
                     WHERE r.codigo_ruta = :cod'
                );$stmtCap->execute([':mat' => $matricula, ':cod' =>$codigoRuta]);
                $infoCap =$stmtCap->fetch();

                if ($infoCap && (int)$infoCap['ocupados'] >= (int)$infoCap['capacidad']) {
                    responderJson(false, 'La unidad asignada a esa ruta ya alcanzó su capacidad máxima.', null, 409);
                }
            }

            $pdo->beginTransaction();
            try {
                $stmt = $pdo->prepare(
                    'INSERT INTO alumnos (matricula, nombre, apellido_paterno, apellido_materno, nivel, grado_grupo, activo)
                     VALUES (:mat, :nom, :ap_p, :ap_m, :niv, :gg, TRUE)
                     ON CONFLICT (matricula) DO UPDATE SET
                       nombre = EXCLUDED.nombre,
                       apellido_paterno = EXCLUDED.apellido_paterno,
                       apellido_materno = EXCLUDED.apellido_materno,
                       nivel = EXCLUDED.nivel,
                       grado_grupo = EXCLUDED.grado_grupo'
                );$stmt->execute([
                    ':mat' => $matricula,
                    ':nom' => trim((string)($entrada['nombre'] ?? '')),
                    ':ap_p' => trim((string)($entrada['apellido_paterno'] ?? '')),
                    ':ap_m' => trim((string)($entrada['apellido_materno'] ?? '')),
                    ':niv' => strtoupper(trim((string)($entrada['nivel'] ?? 'PRIMARIA'))),
                    ':gg' => trim((string)($entrada['grado_grupo'] ?? '')),
                ]);

                if (!empty($entrada['id_tutor'])) {
                    $stmtDelRel =$pdo->prepare('DELETE FROM alumno_tutor WHERE matricula_alumno = :mat');
                    $stmtDelRel->execute([':mat' =>$matricula]);

                    $stmtRel = $pdo->prepare(
                        'INSERT INTO alumno_tutor (matricula_alumno, id_tutor, parentesco)
                         VALUES (:mat, :id_t, :par)'
                    );$stmtRel->execute([
                        ':mat' => $matricula,
                        ':id_t' => (int)$entrada['id_tutor'],
                        ':par' => strtoupper(trim((string)($entrada['parentesco_tutor'] ?? $entrada['parentesco'] ?? 'TUTOR'))),
                    ]);
                }

                if ($codigoRuta !== '') {
                    $stmtAsig =$pdo->prepare(
                        "INSERT INTO asignaciones (matricula_alumno, codigo_ruta, parada_abordaje, estatus_alumno)
                         VALUES (:mat, :cod, :parada, 'EN_ESPERA')
                         ON CONFLICT (matricula_alumno) DO UPDATE SET
                           codigo_ruta = EXCLUDED.codigo_ruta,
                           parada_abordaje = EXCLUDED.parada_abordaje"
                    );
                    $stmtAsig->execute([
                        ':mat' => $matricula,
                        ':cod' => $codigoRuta,
                        ':parada' => $parada,
                    ]);
                }

                $pdo->commit();
                responderJson(true, 'Alumno guardado correctamente.');
            } catch (Throwable $e) {$pdo->rollBack();
                throw $e;
            }
        }

        case 'eliminar_alumno': {
            $stmt =$pdo->prepare('DELETE FROM alumnos WHERE matricula = :mat');
            $stmt->execute([':mat' => trim((string)($entrada['matricula'] ?? ''))]);
            responderJson(true, 'Alumno eliminado.');
        }

        case 'guardar_concepto': {
            $stmt = $pdo->prepare(
                'INSERT INTO conceptos_pago (clave_concepto, nombre_concepto, costo)
                 VALUES (:clave, :nom, :costo)
                 ON CONFLICT (clave_concepto) DO UPDATE SET
                   nombre_concepto = EXCLUDED.nombre_concepto,
                   costo = EXCLUDED.costo'
            );$stmt->execute([
                ':clave' => strtoupper(trim((string)($entrada['clave_concepto'] ?? ''))),
                ':nom' => trim((string)($entrada['nombre_concepto'] ?? '')),
                ':costo' => (float)($entrada['costo'] ?? 0),
            ]);
            responderJson(true, 'Concepto guardado correctamente.');
        }

        case 'eliminar_concepto': {
            $stmt =$pdo->prepare('DELETE FROM conceptos_pago WHERE clave_concepto = :clave');
            $stmt->execute([':clave' => trim((string)($entrada['clave_concepto'] ?? ''))]);
            responderJson(true, 'Concepto eliminado.');
        }

        case 'guardar_pago': {
            $folio = strtoupper(trim((string)($entrada['folio_pago'] ?? '')));
            $clave = strtoupper(trim((string)($entrada['clave_concepto'] ?? 'MENS-2026')));
            $total = isset($entrada['monto_total']) && is_numeric($entrada['monto_total']) ? (float)$entrada['monto_total'] : 0.0;

            if ($total <= 0) {$stmtC = $pdo->prepare('SELECT costo FROM conceptos_pago WHERE clave_concepto = :clave');$stmtC->execute([':clave' => $clave]);$costoConcepto = $stmtC->fetchColumn();$total = $costoConcepto !== false ? (float)$costoConcepto : 850.00;
            }

            $pagado = isset($entrada['monto_pagado']) && is_numeric($entrada['monto_pagado']) ? (float)$entrada['monto_pagado'] : 0.0;
            $estatus =$pagado >= $total ? 'PAGADO' : ($pagado > 0 ? 'PARCIAL' : 'PENDIENTE');

            $stmt = $pdo->prepare(
                'INSERT INTO pagos (folio_pago, matricula_alumno, clave_concepto, periodo, monto_total, monto_pagado, metodo_pago, estatus, fecha_pago)
                 VALUES (:folio, :mat, :clave, :per, :tot, :pag, :met, :est, CURRENT_DATE)
                 ON CONFLICT (folio_pago) DO UPDATE SET
                   matricula_alumno = EXCLUDED.matricula_alumno,
                   clave_concepto = EXCLUDED.clave_concepto,
                   periodo = EXCLUDED.periodo,
                   monto_total = EXCLUDED.monto_total,
                   fecha_pago = CURRENT_DATE'
            );$stmt->execute([
                ':folio' => $folio,
                ':mat' => strtoupper(trim((string)($entrada['matricula_alumno'] ?? ''))),
                ':clave' => $clave,
                ':per' => trim((string)($entrada['periodo'] ?? '')),
                ':tot' => $total,
                ':pag' => $pagado,
                ':met' => strtoupper(trim((string)($entrada['metodo_pago'] ?? 'EFECTIVO'))),
                ':est' => $estatus,
            ]);
            responderJson(true, 'Cargo registrado correctamente.');
        }

        case 'registrar_abono':
        case 'abonar_pago':
        case 'abonar':
        case 'actualizar_pago': {
            $folio = strtoupper(trim((string)($entrada['folio_pago'] ?? $entrada['folio'] ?? '')));$abono = (float)($entrada['abono'] ?? $entrada['monto_abono'] ?? $entrada['monto'] ?? $entrada['cantidad'] ?? 0);

            if ($folio === '' ||$abono <= 0) {
                responderJson(false, 'Folio o monto de abono inválido.', null, 400);
            }

            $stmtP =$pdo->prepare('SELECT monto_total, monto_pagado FROM pagos WHERE folio_pago = :folio');
            $stmtP->execute([':folio' =>$folio]);
            $pago =$stmtP->fetch();
            if (!$pago) {
                responderJson(false, 'Folio de pago no encontrado.', null, 404);
            }

            $nuevoPagado = min((float)$pago['monto_total'], (float)$pago['monto_pagado'] +$abono);
            $estatus =$nuevoPagado >= (float)$pago['monto_total'] ? 'PAGADO' : ($nuevoPagado > 0 ? 'PARCIAL' : 'PENDIENTE');

            $stmtUp =$pdo->prepare(
                'UPDATE pagos SET monto_pagado = :pag, estatus = :est, fecha_pago = CURRENT_DATE WHERE folio_pago = :folio'
            );
            $stmtUp->execute([':pag' =>$nuevoPagado, ':est' => $estatus, ':folio' =>$folio]);

            responderJson(true, 'Abono registrado correctamente.', [
                'folio_pago' => $folio,
                'monto_pagado' => $nuevoPagado,
                'adeudo' => max(0, (float)$pago['monto_total'] -$nuevoPagado),
                'estatus' => $estatus,
            ]);
        }

        case 'eliminar_pago': {
            $stmt =$pdo->prepare('DELETE FROM pagos WHERE folio_pago = :folio');
            $stmt->execute([':folio' => trim((string)($entrada['folio_pago'] ?? ''))]);
            responderJson(true, 'Pago eliminado.');
        }

        default:
            responderJson(false, 'Acción no reconocida por la API.', null, 400);
    }
} catch (PDOException $e) {
    responderJson(false, 'Error de base de datos: ' . $e->getMessage(), null, 500);
} catch (Throwable$e) {
    responderJson(false, 'Error interno del servidor: ' . $e->getMessage(), null, 500);
}