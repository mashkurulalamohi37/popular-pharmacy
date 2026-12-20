# Starting the Frontend

## Quick Steps

1. **Make sure you're in the project root directory:**
   ```powershell
   cd "W:\D_folder\shamim bhai\mediflow-pro"
   ```

2. **Create/Update .env.local file:**
   ```powershell
   echo "VITE_API_URL=http://localhost:3001/api" | Out-File -FilePath .env.local -Encoding utf8
   ```
   
   Or if using Docker API via Nginx:
   ```powershell
   echo "VITE_API_URL=http://localhost/api" | Out-File -FilePath .env.local -Encoding utf8
   ```

3. **Install dependencies (if not done):**
   ```powershell
   npm install
   ```

4. **Start the frontend dev server:**
   ```powershell
   npm run dev
   ```

5. **Open in browser:**
   - http://localhost:5173

## Troubleshooting

### Port 5173 already in use:
```powershell
# Find what's using the port
netstat -ano | findstr :5173

# Kill the process (replace PID)
taskkill /PID <PID> /F

# Or use a different port
npm run dev -- --port 5174
```

### Connection Refused Error:
- Make sure `npm run dev` is running
- Check the terminal for any errors
- Make sure you're in the correct directory

