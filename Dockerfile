FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY src ./src
RUN mkdir data && chown node:node data
USER node
CMD ["node", "src/index.js"]
