FROM node:24-bookworm-slim

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=5173
ENV DATA_DIR=/data
EXPOSE 5173
VOLUME ["/data"]

CMD ["npm", "start"]
