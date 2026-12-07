<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');

require_once __DIR__ . '/ConexionBaseDatos.php';

session_start([
    'cookie_httponly' => true,
    'cookie_samesite' => 'Strict',
    'use_strict_mode' => true
]);

function responderJson(bool $exito, string $mensaje, array $datos = [], int $codigoHttp = 200): never
{
    http_response_code($codigoHttp);
    echo json_encode([
        'exito' => $exito,
        'mensaje' => $mensaje,
        'datos' => $datos
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

function limpiarTexto(?string $valor): string
{
    return htmlspecialchars(trim((string)$valor), ENT_QUOTES, 'UTF-8');
}

try {
    $pdo = ConexionBaseDatos::obtenerConexion();
    $accion = $_GET['accion'] ?? '';
    $cuerpoJson = json_decode(file_get_contents('php://input') ?: '{}', true) ?? [];

    switch ($accion) {
        case 'obtener_estado_completo':
            $datos = [
                'usuarios' => $pdo->query('SELECT id_usuario, correo, password, rol FROM usuarios ORDER BY id_usuario')->fetchAll(),
                'tutores' => $pdo->query('SELECT * FROM tutores ORDER BY id_tutor')->fetchAll(),
                'alumnos' => $pdo->query('SELECT * FROM alumnos ORDER BY matricula')->fetchAll(),
                'alumno_tutor' => $pdo->query('SELECT * FROM alumno_tutor')->fetchAll(),
                'vehiculos' => $pdo->query('SELECT * FROM vehiculos ORDER BY placas')->fetchAll(),
                'conductores' => $pdo->query('SELECT * FROM conductores ORDER BY licencia')->fetchAll(),
                'rutas' => $pdo->query('SELECT * FROM rutas ORDER BY codigo_ruta')->fetchAll(),
                'asignaciones' => $pdo->query('SELECT * FROM asignaciones ORDER BY matricula_alumno')->fetchAll(),
                'conceptos_pago' => $pdo->query('SELECT * FROM conceptos_pago ORDER BY clave_concepto')->fetchAll(),
                'pagos' => $pdo->query('SELECT * FROM pagos ORDER BY folio_pago DESC')->fetchAll(),
            ];
            responderJson(true, 'Conectado correctamente a PostgreSQL.', $datos);

        case 'login':
            $correo = filter_var($cuerpoJson['correo'] ?? '', FILTER_SANITIZE_EMAIL);
            $password = (string)($cuerpoJson['password'] ?? '');

            $stmt = $pdo->prepare('SELECT id_usuario, correo, password, rol FROM usuarios WHERE LOWER(correo) = LOWER(:correo) LIMIT 1');
            $stmt->execute([':correo' => $correo]);
            $usuario = $stmt->fetch();

            $passwordValido = false;
            if ($usuario) {
                $passwordValido = password_verify($password, $usuario['password']) || ($password === $usuario['password']);
            }

            if (!$usuario || !$passwordValido) {
                responderJson(false, 'Credenciales incorrectas.', [], 401);
            }

            session_regenerate_id(true);
            unset($usuario['password']);
            $_SESSION['usuario'] = $usuario;

            responderJson(true, 'Sesión iniciada.', ['usuario' => $usuario]);

        case 'registro_tutor':
            $pdo->beginTransaction();

            $correo = filter_var($cuerpoJson['correo'] ?? '', FILTER_VALIDATE_EMAIL);
            if (!$correo) {
                responderJson(false, 'Correo inválido.', [], 400);
            }

            $hashPassword = password_hash((string)($cuerpoJson['password'] ?? ''), PASSWORD_DEFAULT);

            $stmtUsuario = $pdo->prepare(
                'INSERT INTO usuarios (correo, password, rol) VALUES (:correo, :password, :rol) RETURNING id_usuario'
            );
            $stmtUsuario->execute([
                ':correo' => $correo,
                ':password' => $hashPassword,
                ':rol' => 'TUTOR'
            ]);
            $idUsuarioNuevo = (int)$stmtUsuario->fetchColumn();

            $stmtTutor = $pdo->prepare(
                'INSERT INTO tutores (id_usuario, nombre, apellido_paterno, apellido_materno, telefono, direccion, municipio)
                 VALUES (:id_usuario, :nombre, :paterno, :materno, :telefono, :direccion, :municipio)
                 RETURNING id_tutor'
            );
            $stmtTutor->execute([
                ':id_usuario' => $idUsuarioNuevo,
                ':nombre' => limpiarTexto($cuerpoJson['nombre'] ?? ''),
                ':paterno' => limpiarTexto($cuerpoJson['apellido_paterno'] ?? ''),
                ':materno' => limpiarTexto($cuerpoJson['apellido_materno'] ?? ''),
                ':telefono' => limpiarTexto($cuerpoJson['telefono'] ?? ''),
                ':direccion' => limpiarTexto($cuerpoJson['direccion'] ?? ''),
                ':municipio' => limpiarTexto($cuerpoJson['municipio'] ?? 'Tecámac')
            ]);

            $pdo->commit();
            responderJson(true, 'Tutor registrado en PostgreSQL.');

        case 'actualizar_tutor':
            $stmt = $pdo->prepare(
                'UPDATE tutores SET
                    nombre = :nombre,
                    apellido_paterno = :paterno,
                    apellido_materno = :materno,
                    telefono = :telefono,
                    direccion = :direccion,
                    municipio = :municipio
                 WHERE id_tutor = :id_tutor'
            );
            $stmt->execute([
                ':nombre' => limpiarTexto($cuerpoJson['nombre'] ?? ''),
                ':paterno' => limpiarTexto($cuerpoJson['apellido_paterno'] ?? ''),
                ':materno' => limpiarTexto($cuerpoJson['apellido_materno'] ?? ''),
                ':telefono' => limpiarTexto($cuerpoJson['telefono'] ?? ''),
                ':direccion' => limpiarTexto($cuerpoJson['direccion'] ?? ''),
                ':municipio' => limpiarTexto($cuerpoJson['municipio'] ?? 'Tecámac'),
                ':id_tutor' => (int)($cuerpoJson['id_tutor'] ?? 0)
            ]);
            responderJson(true, 'Datos del tutor actualizados en PostgreSQL.');

        case 'guardar_alumno':
            $pdo->beginTransaction();

            $stmtAlumno = $pdo->prepare(
                'INSERT INTO alumnos (matricula, nombre, apellido_paterno, apellido_materno, nivel, grado_grupo, activo)
                 VALUES (:matricula, :nombre, :paterno, :materno, :nivel, :grado, TRUE)
                 ON CONFLICT (matricula) DO UPDATE SET
                    nombre = EXCLUDED.nombre,
                    apellido_paterno = EXCLUDED.apellido_paterno,
                    apellido_materno = EXCLUDED.apellido_materno,
                    nivel = EXCLUDED.nivel,
                    grado_grupo = EXCLUDED.grado_grupo'
            );
            $stmtAlumno->execute([
                ':matricula' => limpiarTexto($cuerpoJson['matricula'] ?? ''),
                ':nombre' => limpiarTexto($cuerpoJson['nombre'] ?? ''),
                ':paterno' => limpiarTexto($cuerpoJson['apellido_paterno'] ?? ''),
                ':materno' => limpiarTexto($cuerpoJson['apellido_materno'] ?? ''),
                ':nivel' => limpiarTexto($cuerpoJson['nivel'] ?? ''),
                ':grado' => limpiarTexto($cuerpoJson['grado_grupo'] ?? ''),
            ]);

            if (!empty($cuerpoJson['id_tutor'])) {
                $stmtRel = $pdo->prepare(
                    'INSERT INTO alumno_tutor (matricula_alumno, id_tutor, parentesco)
                     VALUES (:matricula, :id_tutor, :parentesco)
                     ON CONFLICT (matricula_alumno, id_tutor) DO UPDATE SET parentesco = EXCLUDED.parentesco'
                );
                $stmtRel->execute([
                    ':matricula' => limpiarTexto($cuerpoJson['matricula'] ?? ''),
                    ':id_tutor' => (int)$cuerpoJson['id_tutor'],
                    ':parentesco' => limpiarTexto($cuerpoJson['parentesco'] ?? 'TUTOR')
                ]);
            }

            if (!empty($cuerpoJson['codigo_ruta'])) {
                $stmtAsig = $pdo->prepare(
                    'INSERT INTO asignaciones (matricula_alumno, codigo_ruta, parada_abordaje, estatus_alumno)
                     VALUES (:matricula, :ruta, :parada, :estatus)
                     ON CONFLICT (matricula_alumno) DO UPDATE SET
                        codigo_ruta = EXCLUDED.codigo_ruta,
                        parada_abordaje = EXCLUDED.parada_abordaje'
                );
                $stmtAsig->execute([
                    ':matricula' => limpiarTexto($cuerpoJson['matricula'] ?? ''),
                    ':ruta' => limpiarTexto($cuerpoJson['codigo_ruta'] ?? ''),
                    ':parada' => limpiarTexto($cuerpoJson['parada_abordaje'] ?? ''),
                    ':estatus' => 'EN_ESPERA'
                ]);
            }

            $pdo->commit();
            responderJson(true, 'Alumno, tutor y asignación guardados.');

        case 'eliminar_alumno':
            $stmt = $pdo->prepare('DELETE FROM alumnos WHERE matricula = :matricula');
            $stmt->execute([':matricula' => limpiarTexto($cuerpoJson['matricula'] ?? '')]);
            responderJson(true, 'Alumno eliminado.');

        case 'guardar_vehiculo':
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
                ':placas' => limpiarTexto($cuerpoJson['placas'] ?? ''),
                ':modelo' => limpiarTexto($cuerpoJson['modelo'] ?? ''),
                ':color' => limpiarTexto($cuerpoJson['color'] ?? ''),
                ':capacidad' => (int)($cuerpoJson['capacidad'] ?? 1),
                ':poliza' => limpiarTexto($cuerpoJson['poliza_seguro'] ?? ''),
                ':estatus' => limpiarTexto($cuerpoJson['estatus'] ?? 'ACTIVO')
            ]);
            responderJson(true, 'Vehículo guardado.');

        case 'guardar_conductor':
            $stmt = $pdo->prepare(
                'INSERT INTO conductores (licencia, nombre, apellido_paterno, apellido_materno, telefono, estatus)
                 VALUES (:licencia, :nombre, :paterno, :materno, :telefono, :estatus)
                 ON CONFLICT (licencia) DO UPDATE SET
                    nombre = EXCLUDED.nombre,
                    apellido_paterno = EXCLUDED.apellido_paterno,
                    apellido_materno = EXCLUDED.apellido_materno,
                    telefono = EXCLUDED.telefono,
                    estatus = EXCLUDED.estatus'
            );
            $stmt->execute([
                ':licencia' => limpiarTexto($cuerpoJson['licencia'] ?? ''),
                ':nombre' => limpiarTexto($cuerpoJson['nombre'] ?? ''),
                ':paterno' => limpiarTexto($cuerpoJson['apellido_paterno'] ?? ''),
                ':materno' => limpiarTexto($cuerpoJson['apellido_materno'] ?? ''),
                ':telefono' => limpiarTexto($cuerpoJson['telefono'] ?? ''),
                ':estatus' => limpiarTexto($cuerpoJson['estatus'] ?? 'ACTIVO')
            ]);
            responderJson(true, 'Conductor guardado.');

        case 'guardar_ruta':
            $stmt = $pdo->prepare(
                'INSERT INTO rutas (codigo_ruta, nombre_ruta, turno, horario, placas_vehiculo, licencia_conductor)
                 VALUES (:codigo, :nombre, :turno, :horario, :placas, :licencia)
                 ON CONFLICT (codigo_ruta) DO UPDATE SET
                    nombre_ruta = EXCLUDED.nombre_ruta,
                    turno = EXCLUDED.turno,
                    horario = EXCLUDED.horario,
                    placas_vehiculo = EXCLUDED.placas_vehiculo,
                    licencia_conductor = EXCLUDED.licencia_conductor'
            );
            $stmt->execute([
                ':codigo' => limpiarTexto($cuerpoJson['codigo_ruta'] ?? ''),
                ':nombre' => limpiarTexto($cuerpoJson['nombre_ruta'] ?? ''),
                ':turno' => limpiarTexto($cuerpoJson['turno'] ?? ''),
                ':horario' => limpiarTexto($cuerpoJson['horario'] ?? ''),
                ':placas' => limpiarTexto($cuerpoJson['placas_vehiculo'] ?? ''),
                ':licencia' => limpiarTexto($cuerpoJson['licencia_conductor'] ?? '')
            ]);
            responderJson(true, 'Ruta guardada.');

        case 'guardar_concepto':
            $stmt = $pdo->prepare(
                'INSERT INTO conceptos_pago (clave_concepto, nombre_concepto, costo)
                 VALUES (:clave, :nombre, :costo)
                 ON CONFLICT (clave_concepto) DO UPDATE SET
                    nombre_concepto = EXCLUDED.nombre_concepto,
                    costo = EXCLUDED.costo'
            );
            $stmt->execute([
                ':clave' => limpiarTexto($cuerpoJson['clave_concepto'] ?? ''),
                ':nombre' => limpiarTexto($cuerpoJson['nombre_concepto'] ?? ''),
                ':costo' => (float)($cuerpoJson['costo'] ?? 0)
            ]);
            responderJson(true, 'Concepto de pago guardado.');

        case 'generar_cargo_pago':
            $stmt = $pdo->prepare(
                'INSERT INTO pagos (folio_pago, matricula_alumno, clave_concepto, periodo, monto_total, monto_pagado, metodo_pago, estatus, fecha_pago)
                 VALUES (:folio, :matricula, :clave, :periodo, :total, 0.00, :metodo, :estatus, CURRENT_DATE)
                 ON CONFLICT (folio_pago) DO UPDATE SET
                    matricula_alumno = EXCLUDED.matricula_alumno,
                    clave_concepto = EXCLUDED.clave_concepto,
                    periodo = EXCLUDED.periodo,
                    monto_total = EXCLUDED.monto_total'
            );
            $stmt->execute([
                ':folio' => limpiarTexto($cuerpoJson['folio_pago'] ?? ''),
                ':matricula' => limpiarTexto($cuerpoJson['matricula_alumno'] ?? ''),
                ':clave' => limpiarTexto($cuerpoJson['clave_concepto'] ?? ''),
                ':periodo' => limpiarTexto($cuerpoJson['periodo'] ?? ''),
                ':total' => (float)($cuerpoJson['monto_total'] ?? 0),
                ':metodo' => 'EFECTIVO',
                ':estatus' => 'PENDIENTE'
            ]);
            responderJson(true, 'Cargo guardado o actualizado en tabla pagos.');

        case 'registrar_pago_fisico':
            $stmt = $pdo->prepare(
                'UPDATE pagos SET
                    monto_pagado = monto_pagado + :abono,
                    metodo_pago = :metodo,
                    estatus = CASE WHEN (monto_pagado + :abono) >= monto_total THEN \'PAGADO\' ELSE \'PARCIAL\' END,
                    fecha_pago = CURRENT_DATE
                 WHERE folio_pago = :folio'
            );
            $stmt->execute([
                ':abono' => (float)($cuerpoJson['monto_abono'] ?? 0),
                ':metodo' => 'EFECTIVO',
                ':folio' => limpiarTexto($cuerpoJson['folio_pago'] ?? '')
            ]);
            responderJson(true, 'Pago actualizado.');

        case 'actualizar_gps_y_estado':
            if (!empty($cuerpoJson['matricula_alumno']) && !empty($cuerpoJson['estatus_alumno'])) {
                $stmtAsig = $pdo->prepare(
                    'UPDATE asignaciones SET estatus_alumno = :estatus WHERE matricula_alumno = :matricula'
                );
                $stmtAsig->execute([
                    ':estatus' => substr(limpiarTexto($cuerpoJson['estatus_alumno']), 0, 20),
                    ':matricula' => limpiarTexto($cuerpoJson['matricula_alumno'])
                ]);
            }

            if (!empty($cuerpoJson['codigo_ruta'])) {
                $simulacionTexto = null;
                if (isset($cuerpoJson['es_simulacion'])) {
                    $simulacionTexto = $cuerpoJson['es_simulacion'] ? 'true' : 'false';
                }

                $stmtRuta = $pdo->prepare(
                    'UPDATE rutas SET
                        estatus_recorrido = COALESCE(:estatus_recorrido, estatus_recorrido),
                        latitud_actual = COALESCE(:lat, latitud_actual),
                        longitud_actual = COALESCE(:lng, longitud_actual),
                        es_simulacion = COALESCE(:sim, es_simulacion)
                     WHERE codigo_ruta = :codigo'
                );
                $stmtRuta->execute([
                    ':estatus_recorrido' => isset($cuerpoJson['estatus_recorrido']) ? substr(limpiarTexto($cuerpoJson['estatus_recorrido']), 0, 20) : null,
                    ':lat' => isset($cuerpoJson['latitud_actual']) ? (float)$cuerpoJson['latitud_actual'] : null,
                    ':lng' => isset($cuerpoJson['longitud_actual']) ? (float)$cuerpoJson['longitud_actual'] : null,
                    ':sim' => $simulacionTexto,
                    ':codigo' => limpiarTexto($cuerpoJson['codigo_ruta'])
                ]);
            }
            responderJson(true, 'Coordenadas y estado guardados en PostgreSQL.');

        case 'eliminar_registro':
            $entidad = $cuerpoJson['entidad'] ?? '';
            $id = limpiarTexto((string)($cuerpoJson['id'] ?? ''));

            $mapaTablas = [
                'alumnos' => ['tabla' => 'alumnos', 'pk' => 'matricula'],
                'tutores' => ['tabla' => 'tutores', 'pk' => 'id_tutor'],
                'vehiculos' => ['tabla' => 'vehiculos', 'pk' => 'placas'],
                'conductores' => ['tabla' => 'conductores', 'pk' => 'licencia'],
                'rutas' => ['tabla' => 'rutas', 'pk' => 'codigo_ruta'],
                'pagos' => ['tabla' => 'pagos', 'pk' => 'folio_pago'],
                'conceptos_pago' => ['tabla' => 'conceptos_pago', 'pk' => 'clave_concepto']
            ];

            if (!isset($mapaTablas[$entidad])) {
                responderJson(false, 'Entidad no válida para eliminar.', [], 400);
            }

            $pdo->beginTransaction();

            if ($entidad === 'rutas') {
                $stmtLiberar = $pdo->prepare('DELETE FROM asignaciones WHERE codigo_ruta = :id');
                $stmtLiberar->execute([':id' => $id]);
            }

            $tabla = $mapaTablas[$entidad]['tabla'];
            $columnaPk = $mapaTablas[$entidad]['pk'];

            $stmtDelete = $pdo->prepare("DELETE FROM {$tabla} WHERE {$columnaPk} = :id");
            $stmtDelete->execute([':id' => $entidad === 'tutores' ? (int)$id : $id]);

            $pdo->commit();
            responderJson(true, 'Registro eliminado correctamente de PostgreSQL.');

        default:
            responderJson(false, 'Acción no reconocida.', [], 400);
    }
} catch (Throwable $excepcion) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    responderJson(false, 'Error en BD: ' . $excepcion->getMessage(), [], 500);
}