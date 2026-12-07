FROM php:8.5-apache

# Instalar librerías de PostgreSQL y habilitar pdo_pgsql y pgsql
RUN apt-get update && apt-get install -y libpq-dev \
    && docker-php-ext-install pdo pdo_pgsql pgsql \
    && rm -rf /var/lib/apt/lists/*

# Copiar los archivos del proyecto al servidor web
COPY . /var/www/html/

# Dar permisos de lectura a Apache
RUN chown -R www-data:www-data /var/www/html

EXPOSE 80