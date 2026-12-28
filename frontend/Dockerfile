FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --workspace frontend

COPY shared ./shared
COPY frontend ./frontend
RUN npm run build --workspace frontend
RUN chown -R node:node /app

# The unprivileged nginx image runs as a non-root user, so the port must be
# above 1024. The entrypoint fills MEMONEST_PORT into the config template.
FROM nginxinc/nginx-unprivileged:1.27-alpine
ENV MEMONEST_PORT=8080
COPY --from=build /app/frontend/dist /usr/share/nginx/html
# SPA fallback so reset-email links like /#/reset-password?token=… reach the app.
COPY frontend/nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE ${MEMONEST_PORT}
