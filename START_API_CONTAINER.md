# Start API Container

## Quick Fix

The `mediflow-api` container is stopped. Start it with:

```bash
docker start mediflow-api
```

Or if using docker-compose (check if service name is `backend`):

```bash
docker-compose up -d backend
```

## Check Status

```bash
docker ps -a | findstr mediflow-api
```

## View Logs (if it fails to start)

```bash
docker logs mediflow-api
```

## If Container Doesn't Exist

You might need to use the React/Express server instead (not Docker):

```bash
cd server
npm run dev
```

This runs the server directly on port 3001 without Docker.

