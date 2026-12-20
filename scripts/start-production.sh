#!/bin/bash

# Start production services
docker-compose -f docker-compose.prod.yml up -d

echo "✅ Production services started"
echo "View logs: docker-compose -f docker-compose.prod.yml logs -f"
