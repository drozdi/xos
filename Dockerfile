FROM node:22-bookworm AS assets
WORKDIR /src/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM composer:2 AS vendor
WORKDIR /app
COPY server/composer.json server/composer.lock ./
RUN composer install --no-dev --no-scripts --prefer-dist --no-interaction

FROM php:8.4-apache
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpng-dev libjpeg-dev libwebp-dev \
    && docker-php-ext-configure gd --with-jpeg --with-webp \
    && docker-php-ext-install pdo_mysql gd \
    && a2enmod rewrite deflate headers expires \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /var/www/html
COPY server/ ./
COPY --from=vendor /app/vendor ./vendor
COPY --from=assets /src/client/dist/index.html ./public/index.html
COPY --from=assets /src/client/dist/assets ./public/assets
COPY --from=assets /src/client/dist/sw.js ./public/sw.js
COPY --from=assets /src/client/dist/registerSW.js ./public/registerSW.js
COPY --from=assets /src/client/dist/manifest.webmanifest ./public/manifest.webmanifest
COPY --from=assets /src/client/dist/app-catalog.json ./public/app-catalog.json
COPY --from=assets /src/client/dist/vite.svg ./public/vite.svg
ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
RUN sed -ri 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
    && sed -ri 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf \
    && printf '\n<Directory /var/www/html/public>\n\tAllowOverride All\n\tRequire all granted\n</Directory>\n' >> /etc/apache2/apache2.conf
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh \
    && mkdir -p var/thumbs public/uploads \
    && chown -R www-data:www-data var public/uploads
EXPOSE 80
ENTRYPOINT ["/entrypoint.sh"]
