# Production Deployment Checklist

Use this checklist before deploying to production.

## 🔐 Security Configuration

- [ ] **JWT Secret**: Changed from default to a strong random string (minimum 32 characters)
- [ ] **Database Password**: Changed from default to a strong password
- [ ] **MinIO Credentials**: Changed access key and secret key from defaults
- [ ] **Redis Password**: Set a password for Redis (if using)
- [ ] **CORS Origins**: Configured to only allow your production domain(s)
- [ ] **Environment Variables**: All sensitive values are in `.env` files (not committed to git)

## 🌐 Network & Domain Configuration

- [ ] **Domain Name**: Configured DNS records pointing to your server
- [ ] **SSL/TLS Certificate**: Obtained and configured (Let's Encrypt recommended)
- [ ] **HTTPS**: All traffic redirected from HTTP to HTTPS
- [ ] **Firewall**: Configured to only allow necessary ports (80, 443, SSH)
- [ ] **Backend API URL**: Frontend configured to use production API URL

## 🗄️ Database Configuration

- [ ] **Database Created**: PostgreSQL database `mediflow` created
- [ ] **Migrations Run**: All database migrations executed successfully
- [ ] **Admin User Created**: At least one admin user account created
- [ ] **Backup Strategy**: Automated backup system configured
- [ ] **Connection Pooling**: Database connection limits configured appropriately

## 🐳 Docker Configuration

- [ ] **Docker Installed**: Docker and Docker Compose installed on server
- [ ] **Images Built**: All Docker images built successfully
- [ ] **Containers Running**: All services (postgres, redis, minio, backend, frontend) are running
- [ ] **Health Checks**: All services passing health checks
- [ ] **Resource Limits**: Appropriate memory/CPU limits set for containers

## 📊 Monitoring & Logging

- [ ] **Logging Configured**: Application logs are being collected
- [ ] **Error Tracking**: Error tracking service configured (optional)
- [ ] **Health Endpoints**: Health check endpoints accessible
- [ ] **Monitoring**: Server monitoring set up (CPU, memory, disk)
- [ ] **Alerting**: Alerts configured for critical issues

## 🔄 Backup & Recovery

- [ ] **Database Backups**: Automated daily database backups configured
- [ ] **Backup Storage**: Backups stored in secure location (off-server)
- [ ] **Backup Testing**: Restore procedure tested successfully
- [ ] **MinIO Backups**: Object storage backups configured (if applicable)
- [ ] **Disaster Recovery Plan**: Documented recovery procedures

## ⚡ Performance Optimization

- [ ] **NODE_ENV**: Set to `production` in all environments
- [ ] **Gzip Compression**: Enabled for static assets
- [ ] **Caching**: Appropriate cache headers set
- [ ] **CDN**: Static assets served via CDN (optional but recommended)
- [ ] **Database Indexes**: Critical database indexes created

## 🧪 Testing

- [ ] **Smoke Tests**: Basic functionality tested (login, navigation)
- [ ] **API Tests**: Critical API endpoints tested
- [ ] **Load Testing**: Application tested under expected load
- [ ] **Browser Testing**: Tested in major browsers (Chrome, Firefox, Safari, Edge)
- [ ] **Mobile Testing**: Tested on mobile devices (if applicable)

## 📝 Documentation

- [ ] **Deployment Guide**: Team has access to deployment documentation
- [ ] **Runbook**: Operational runbook created for common tasks
- [ ] **Credentials**: All credentials securely stored (password manager)
- [ ] **Contact Information**: Support contacts documented

## 🚀 Pre-Launch

- [ ] **Staging Environment**: Tested in staging environment matching production
- [ ] **Rollback Plan**: Rollback procedure tested and documented
- [ ] **Maintenance Window**: Scheduled maintenance window (if needed)
- [ ] **Team Notification**: Team notified of deployment
- [ ] **Monitoring Active**: Monitoring dashboards open and watched

## ✅ Post-Deployment

- [ ] **Health Checks**: All services healthy after deployment
- [ ] **User Testing**: Key users can access and use the application
- [ ] **Performance**: Response times within acceptable limits
- [ ] **Error Monitoring**: No critical errors in logs
- [ ] **Backup Verification**: First backup after deployment verified

## 📋 Server Requirements Verification

- [ ] **RAM**: Minimum 4GB (8GB recommended) available
- [ ] **Disk Space**: At least 20GB free space
- [ ] **CPU**: Adequate CPU resources for expected load
- [ ] **Network**: Stable internet connection with sufficient bandwidth

## 🔧 Optional Enhancements

- [ ] **Rate Limiting**: Additional rate limiting configured (beyond defaults)
- [ ] **WAF**: Web Application Firewall configured (optional)
- [ ] **DDoS Protection**: DDoS protection service configured (optional)
- [ ] **Analytics**: Analytics tracking configured (optional)
- [ ] **Error Reporting**: Error reporting service integrated (Sentry, etc.)

---

**Checklist Version**: 1.0.0  
**Last Updated**: $(date)

**Note**: This checklist should be reviewed and updated for each deployment.
