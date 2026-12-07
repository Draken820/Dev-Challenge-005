<?php
declare(strict_types=1);

final class ConexionBaseDatos
{
    private static ?PDO $instanciaPdo = null;

    // Respaldo para desarrollo local
    private const HOST_LOCAL = 'localhost';
    private const PUERTO_LOCAL = '5432';
    private const NOMBRE_BD_LOCAL = 'dev_challenge';
    private const USUARIO_LOCAL = 'postgres';
    private const PASSWORD_LOCAL = 'volvo';

    private function __construct() {}

    public static function obtenerConexion(): PDO
    {
        if (self::$instanciaPdo === null) {
            $urlNube = getenv('DATABASE_URL');

            if ($urlNube !== false && trim($urlNube) !== '') {
                $partes = parse_url($urlNube);
                $host = $partes['host'] ?? '';
                $puerto = $partes['port'] ?? 5432;
                $nombreBd = ltrim($partes['path'] ?? '', '/');
                $usuario = $partes['user'] ?? '';
                $password = $partes['pass'] ?? '';

                $dsn = sprintf(
                    'pgsql:host=%s;port=%s;dbname=%s;sslmode=require',
                    $host,
                    $puerto,
                    $nombreBd
                );
            } else {
                $dsn = sprintf(
                    'pgsql:host=%s;port=%s;dbname=%s',
                    self::HOST_LOCAL,
                    self::PUERTO_LOCAL,
                    self::NOMBRE_BD_LOCAL
                );
                $usuario = self::USUARIO_LOCAL;
                $password = self::PASSWORD_LOCAL;
            }

            $opcionesSeguridad = [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ];

            self::$instanciaPdo = new PDO($dsn, $usuario, $password, $opcionesSeguridad);
        }

        return self::$instanciaPdo;
    }
}