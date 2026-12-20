FROM node:20-alpine AS builder

WORKDIR /app

# Copy root and common files if needed
COPY package.json ./
RUN npm install

COPY . .

EXPOSE 3002

CMD ["npm", "run", "dev"]
