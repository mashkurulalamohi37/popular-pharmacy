#!/bin/bash

# Stop production services
docker-compose -f docker-compose.prod.yml down

echo "✅ Production services stopped"
