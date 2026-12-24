FROM node:20-alpine AS builder

WORKDIR /app

# Build argument for API URL
# Host port 13001 matches docker-compose backend mapping (3001 is blocked on many Windows installs).
ARG VITE_API_URL=http://localhost:13001/api

# Copy package files
COPY package*.json ./

# Install dependencies
# Using npm install to handle lock file sync issues
RUN npm install

# Copy application code
COPY . .

# Set environment variable for build
ENV VITE_API_URL=$VITE_API_URL

# Build the application
RUN npm run build

# Production stage
FROM nginx:alpine

# Copy built assets from builder
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx configuration for SPA
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80 443

CMD ["nginx", "-g", "daemon off;"]
