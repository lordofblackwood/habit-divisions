FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.js recurrence.js ./
ENV DATA_DIR=/data
CMD ["node", "server.js"]
