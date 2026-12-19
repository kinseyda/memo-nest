FROM node:22-alpine AS build
WORKDIR /app

ARG VITE_BACKEND_URL=http://localhost:3000
ENV VITE_BACKEND_URL=$VITE_BACKEND_URL

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --workspace frontend

COPY shared ./shared
COPY frontend ./frontend
RUN npm run build --workspace frontend
RUN chown -R node:node /app

# The unprivileged nginx image runs as a non-root user and listens on 8080.
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY --from=build /app/frontend/dist /usr/share/nginx/html
# SPA fallback so reset-email links like /#/reset-password?token=… reach the app.
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080