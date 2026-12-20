# Login Issue - Complete Solution Guide

## ✅ Fixed Issues

1. **Error Handling** - Fixed `signIn` and `signUp` methods to properly catch and return errors
2. **CORS Configuration** - Fixed CORS headers and preflight handling
3. **Patients Route** - Added missing `/api/patients` route registration

---

## 🔧 Quick Fix Steps

### Step 1: Ensure Backend Server is Running

```bash
cd server
npm run dev
```

**Look for:**
```
Server running on port 3001
Reminder scheduler started
```

### Step 2: Create a Test User Account

**Option A: Using Sign Up (Recommended)**
1. Go to `http://localhost:5173/auth`
2. Click **Sign Up** tab
3. Enter:
   - Email: `admin@example.com`
   - Password: `admin123` (min 6 characters)
   - Name: `Admin User`
4. Click **Sign Up**
5. You'll be automatically logged in

**Option B: Using Script**
```bash
cd server
npm run create-test-user
```

This will create:
- Email: `admin@example.com`
- Password: `admin123`
- Role: `admin`

### Step 3: Try Logging In

1. Go to `http://localhost:5173/auth`
2. Enter credentials:
   - Email: `admin@example.com`
   - Password: `admin123`
3. Click **Sign In**

---

## 🐛 Troubleshooting

### Problem: "Cannot connect to server"

**Solution:**
```bash
# Check if backend is running
curl http://localhost:3001/api/health

# If it fails, start backend:
cd server
npm run dev
```

### Problem: "Invalid credentials"

**Possible Causes:**
1. User doesn't exist → Create account with Sign Up
2. Wrong password → Use correct password
3. Email format wrong → Use valid email format

**Solution:**
- Create a new account using Sign Up
- Or check database for existing users

### Problem: "Database connection failed"

**Solution:**
1. Check PostgreSQL is running
2. Verify `server/.env` file exists:
   ```env
   DB_HOST=localhost
   DB_PORT=5432
   DB_NAME=mediflow
   DB_USER=postgres
   DB_PASSWORD=postgres
   ```
3. Test database connection:
   ```bash
   psql -h localhost -U postgres -d mediflow
   ```

### Problem: CORS Error

**Solution:**
- ✅ Already fixed
- Restart backend server
- Clear browser cache (Ctrl+Shift+R)

---

## 📋 Diagnostic Checklist

- [ ] Backend server running (`http://localhost:3001/api/health` returns OK)
- [ ] Frontend running (`http://localhost:5173`)
- [ ] Database connected (check backend logs)
- [ ] User account exists (create with Sign Up or script)
- [ ] No CORS errors in browser console
- [ ] No network errors in browser console
- [ ] Correct email format (e.g., `user@example.com`)
- [ ] Password at least 6 characters

---

## 🧪 Test Login with curl

Test the backend directly:

```bash
curl -X POST http://localhost:3001/api/auth/signin \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@example.com\",\"password\":\"admin123\"}"
```

**Expected Response:**
```json
{
  "user": { "id": "...", "email": "admin@example.com" },
  "profile": { ... },
  "role": "admin",
  "token": "jwt_token_here",
  "session": { ... }
}
```

**If you get "Invalid credentials":**
- User doesn't exist → Create account
- Wrong password → Use correct password

---

## 🎯 Most Likely Issues

1. **Backend not running** (90% of cases)
   - Fix: `cd server && npm run dev`

2. **No user account exists**
   - Fix: Create account with Sign Up

3. **Database not connected**
   - Fix: Check PostgreSQL is running and credentials are correct

4. **CORS error** (should be fixed now)
   - Fix: Restart backend server

---

## ✅ After Fixes

Once everything is working:
1. Backend server running on port 3001
2. Frontend running on port 5173
3. User account created
4. You should be able to login successfully!

---

**Need more help?** Check:
- Browser console for errors
- Backend terminal for errors
- Network tab for API responses

