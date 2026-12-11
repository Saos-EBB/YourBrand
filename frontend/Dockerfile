# 1. Basis-Image: Node.js 22 (Alpine = schlanke Linux-Version)
FROM node:22.24.0-alpine3.24

WORKDIR /app

# 2. Zuerst nur package.json kopieren, damit npm install gecached wird
COPY package*.json ./
RUN npm install

# 3. Restlichen Code kopieren
COPY . .

# 4. Next.js Dev-Server läuft auf 3001
EXPOSE 3001

# 5. Dev-Server mit Hot-Reload starten
CMD ["npm", "run", "dev"]
