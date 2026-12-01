FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install

COPY . .

# Prisma 7 valida DATABASE_URL al cargar prisma.config.ts, incluso para generate.
# Usamos una URL ficticia solo durante el build. La real se inyecta en runtime
# mediante .env.docker (Docker) o las variables del dashboard (Render).
# No usamos el .env real para no hornear credenciales en la imagen.
RUN export DATABASE_URL="postgresql://build:build@localhost:5432/build" && npm run build

EXPOSE 3000

CMD ["node", "dist/server.js"]
