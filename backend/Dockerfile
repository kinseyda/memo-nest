FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --workspace backend

COPY backend/tsconfig.json backend/tsconfig.build.json ./backend/
COPY shared ./shared
COPY backend/src ./backend/src
RUN npm run build --workspace backend

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --workspace backend --omit=dev

COPY --from=build /app/backend/dist ./dist

EXPOSE 3000
CMD ["node", "dist/backend/src/index.js"]
