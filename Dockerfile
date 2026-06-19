# Use standard lightweight Node.js alpine image
FROM node:20-alpine

# Install build dependencies for native modules (sqlite3 rebuild if needed)
RUN apk add --no-cache python3 make g++

# Set workspace directory
WORKDIR /app

# Copy dependency configs
COPY package*.json ./

# Install project dependencies (including production native builds)
RUN npm ci --only=production

# Copy server scripts and assets
COPY database.js server.js ./
COPY controllers/ ./controllers/
COPY routes/ ./routes/
COPY services/ ./services/
COPY public/ ./public/

# Create a default folder for SQLite persistent storage inside the container
# Operators should mount Render Persistent Disk to /data and set DB_PATH=/data/gcm_petrol.db
RUN mkdir -p /data && chown -node:node /data

# Run as non-root user for security
USER node

# Expose server port (Render defaults to 10000 or reads PORT env)
EXPOSE 3000

# Set default production env values
ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/data/gcm_petrol.db

# Launch application
CMD ["node", "server.js"]
