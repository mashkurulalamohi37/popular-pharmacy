#!/bin/bash

# Restart production services
docker-compose -f docker-compose.prod.yml restart

echo "✅ Production services restarted"
