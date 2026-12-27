FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
RUN pnpm install --frozen-lockfile
COPY . .
ARG VITE_CARTO_API_KEY
ENV VITE_CARTO_API_KEY=$VITE_CARTO_API_KEY
# node's default heap is 2 GB on a machine with 8 GB, and the build runs out of memory
RUN NODE_OPTIONS=--max-old-space-size=4096 pnpm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY <<'EOF' /etc/nginx/conf.d/default.conf
# $request and $http_referer include the query string, and tile_key, access_token and live are secrets in one
map $request_uri $request_path {
    "~^(?<path_without_query>[^?]*)" $path_without_query;
}
log_format without_query '$remote_addr - $remote_user [$time_local] "$request_method $request_path $server_protocol" '
                         '$status $body_bytes_sent "$http_user_agent"';

server {
    listen 5174;
    root /usr/share/nginx/html;
    index index.html;
    access_log /var/log/nginx/access.log without_query;

    # upstreams resolve per request, so nginx starts where tiletopia and geolang are absent
    resolver 127.0.0.11 valid=10s ipv6=off;

    location /api/ {
        # nginx error lines include the query string, and at crit a failed proxy_pass writes none
        error_log /var/log/nginx/error.log crit;
        set $tiletopia tiletopia;
        proxy_pass http://$tiletopia:3000$request_uri;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location /tiles/ {
        error_log /var/log/nginx/error.log crit;
        set $tiletopia tiletopia;
        rewrite ^/tiles/(.*)$ /api/$1 break;
        proxy_pass http://$tiletopia:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location ~ ^/(v1/assets|v2/tokens) {
        error_log /var/log/nginx/error.log crit;
        set $tiletopia tiletopia;
        proxy_pass http://$tiletopia:3000$request_uri;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location /agent/ {
        set $geolang geolang;
        rewrite ^/agent/(.*)$ /$1 break;
        proxy_pass http://$geolang:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # vite emits module workers (pdfjs) as .mjs, which mime.types does not map,
    # and a module script served as octet-stream is refused by the browser
    location ~ \.mjs$ {
        types { text/javascript mjs; }
    }

    # proj-data grids, a 404 when the directory is not mounted or the grid is absent
    location /grids/ {
        alias /usr/share/proj/;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF
EXPOSE 5174
