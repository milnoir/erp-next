# Static image: nginx serving only the files the application needs.
# Build from the repository root: docker build -f deploy/Dockerfile -t my-erp .
FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html app.config.js /usr/share/nginx/html/
COPY src /usr/share/nginx/html/src
COPY modules /usr/share/nginx/html/modules
COPY assets /usr/share/nginx/html/assets
EXPOSE 80
HEALTHCHECK CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
