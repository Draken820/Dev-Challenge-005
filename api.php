case 'obtener_estado_completo':
            $usuarioSesion = $_SESSION['usuario'] ?? null;
            $rolActivo = strtoupper((string)($usuarioSesion['rol'] ?? ($_GET['rol'] ?? '')));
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
                    'SELECT p.* FROM pagos p
                     INNER JOIN alumno_tutor rel ON rel.matricula_alumno = p.matricula_alumno
                     WHERE rel.id_tutor = :id_t
                     ORDER BY p.folio_pago DESC'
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
                'pagos' => $pdo->query('SELECT * FROM pagos ORDER BY folio_pago DESC')->fetchAll(),
            ];
            responderJson(true, 'Conectado correctamente a PostgreSQL.', $datos);