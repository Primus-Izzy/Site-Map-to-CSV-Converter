# Production Deployment Checklist

Use this checklist to ensure a smooth and secure deployment to production.

---

## ⚠️ Pre-Deployment (CRITICAL)

### Security Requirements
- [ ] **MUST IMPLEMENT**: Rate limiting for `/api/fetch-sitemap`
  - [ ] Choose implementation method (see SECURITY.md)
  - [ ] Test rate limiting works (e.g., 10 requests/minute)
  - [ ] Verify blocked requests return 429 status

### Environment Configuration
- [ ] Set environment variables on hosting platform:
  ```env
  FETCH_TIMEOUT=30000
  NEXT_PUBLIC_MAX_FILE_SIZE=10485760
  NEXT_PUBLIC_MAX_SITEMAPS=50
  NODE_ENV=production
  ```
- [ ] Verify environment variables are loaded correctly
- [ ] Never commit `.env` files to version control

### Build & Test
- [ ] Run type checking: `npm run type-check`
- [ ] Run linting: `npm run lint`
- [ ] Build successfully: `npm run build`
- [ ] Test production build locally: `npm start`

---

## 🔒 Security Verification

### Headers & HTTPS
- [ ] HTTPS/SSL certificate configured and active
- [ ] Verify security headers at [securityheaders.com](https://securityheaders.com/)
  - [ ] Strict-Transport-Security present
  - [ ] X-Frame-Options present
  - [ ] X-Content-Type-Options present
  - [ ] X-XSS-Protection present

### API Security
- [ ] Test SSRF protection:
  ```bash
  curl -X POST https://your-domain.com/api/fetch-sitemap \
    -H "Content-Type: application/json" \
    -d '{"url":"http://localhost:3000"}'
  # Expected: 400 Bad Request - "Invalid URL format or blocked domain"
  ```
- [ ] Test file size limits (try uploading >10MB file)
- [ ] Test invalid URLs and error handling
- [ ] Verify rate limiting prevents abuse

### Monitoring Setup
- [ ] Health check endpoint accessible: `/api/health`
- [ ] Error tracking configured (Sentry recommended)
- [ ] Uptime monitoring configured (UptimeRobot, Pingdom, etc.)
- [ ] Log aggregation set up (optional but recommended)

---

## 🚀 Deployment Steps

### Platform-Specific

#### Vercel
- [ ] Push code to GitHub
- [ ] Import project to Vercel
- [ ] Configure environment variables in dashboard
- [ ] Deploy and verify deployment URL
- [ ] Configure custom domain (if applicable)

#### Netlify
- [ ] Push code to GitHub
- [ ] Connect repository in Netlify
- [ ] Set build command: `npm run build`
- [ ] Set publish directory: `.next`
- [ ] Configure environment variables
- [ ] Deploy and test

#### Custom/VPS
- [ ] Install Node.js 18+ on server
- [ ] Clone repository
- [ ] Run `npm install`
- [ ] Configure environment variables
- [ ] Run `npm run build`
- [ ] Set up PM2 or process manager
- [ ] Configure Nginx/Apache reverse proxy
- [ ] Enable HTTPS with Let's Encrypt

---

## ✅ Post-Deployment Verification

### Functionality Tests
- [ ] Homepage loads correctly
- [ ] Upload XML file works
- [ ] Fetch from URL works
- [ ] CSV export downloads correctly
- [ ] JSON export works
- [ ] Excel export works
- [ ] XML regeneration works
- [ ] Analytics dashboard displays data
- [ ] CSV to Sitemap conversion works
- [ ] Sitemap comparison works
- [ ] Sitemap merger works
- [ ] All 5 tabs functional

### Error Handling
- [ ] Upload oversized file → See toast notification
- [ ] Upload non-XML file → See error toast
- [ ] Invalid URL → See appropriate error
- [ ] Network timeout → Proper error message
- [ ] Malformed XML → Validation errors shown

### Performance
- [ ] Page load time < 3 seconds
- [ ] API response time < 5 seconds (normal sitemap)
- [ ] Large file processing completes successfully
- [ ] Mobile responsiveness verified

### Security
- [ ] Cannot access localhost via fetch endpoint
- [ ] Cannot access private IPs (10.x.x.x, 192.168.x.x)
- [ ] Cannot access AWS metadata (169.254.169.254)
- [ ] Rate limiting blocks excessive requests
- [ ] CSV with `=1+1` exports as `'=1+1` (injection prevented)

---

## 📊 Monitoring & Alerts

### Set Up Alerts
- [ ] Error rate threshold alert (e.g., >5% errors)
- [ ] Response time alert (e.g., >10 seconds)
- [ ] Uptime alert (downtime notification)
- [ ] Rate limit hit alert (potential attack)

### Monitoring Dashboards
- [ ] Application errors (Sentry dashboard)
- [ ] Performance metrics (Vercel Analytics or similar)
- [ ] Uptime status (monitoring service)
- [ ] Server resources (if self-hosted)

### Key Metrics to Track
- [ ] API response times
- [ ] Error rates per endpoint
- [ ] Rate limit hits
- [ ] User activity patterns
- [ ] File upload sizes
- [ ] Memory usage trends

---

## 🔄 Maintenance Plan

### Daily
- [ ] Check error logs for new issues
- [ ] Verify uptime monitoring status
- [ ] Review rate limiting effectiveness

### Weekly
- [ ] Review performance metrics
- [ ] Check for unusual traffic patterns
- [ ] Verify backups (if applicable)

### Monthly
- [ ] Review and update dependencies: `npm outdated`
- [ ] Check for security vulnerabilities: `npm audit`
- [ ] Review and update documentation
- [ ] Performance optimization review

### Quarterly
- [ ] Security audit
- [ ] Load testing
- [ ] Disaster recovery drill
- [ ] Review and update rate limits

---

## 🆘 Rollback Plan

### Quick Rollback (Vercel/Netlify)
1. Go to Deployments dashboard
2. Find previous working deployment
3. Click "Promote to Production" or "Publish"

### Manual Rollback (Custom Hosting)
1. Stop current application: `pm2 stop sitemap-tools`
2. Checkout previous version: `git checkout <previous-tag>`
3. Rebuild: `npm install && npm run build`
4. Restart: `pm2 restart sitemap-tools`

### Database Rollback
(Not applicable for this stateless application)

---

## 📞 Emergency Contacts

### Internal
- **Technical Lead**: [Name/Email]
- **DevOps**: [Name/Email]
- **On-Call**: [Phone/Pager]

### External
- **Hosting Provider Support**: [Link/Phone]
- **CDN Provider**: [Link/Phone]
- **Domain Registrar**: [Link]

---

## 📝 Documentation Links

- [README.md](README.md) - Project overview
- [SECURITY.md](SECURITY.md) - Security guide
- [DEPLOYMENT.md](DEPLOYMENT.md) - Detailed deployment instructions
- [PRODUCTION_READINESS_REPORT.md](PRODUCTION_READINESS_REPORT.md) - Complete assessment
- [CHANGELOG.md](CHANGELOG.md) - Version history

---

## ✨ Optional Enhancements

### Performance
- [ ] Enable CDN (Cloudflare, etc.)
- [ ] Configure cache headers optimization
- [ ] Bundle size analysis and optimization
- [ ] Implement service worker (offline support)

### Features
- [ ] Add Google Analytics or similar
- [ ] Set up A/B testing (if needed)
- [ ] Add user feedback mechanism
- [ ] Implement feature flags

### Advanced Security
- [ ] WAF (Web Application Firewall)
- [ ] DDoS protection
- [ ] API request signing
- [ ] IP whitelisting (if applicable)

---

## 🎯 Success Criteria

Deployment is considered successful when:
- ✅ All functionality tests pass
- ✅ Security headers verified
- ✅ SSRF protection tested and working
- ✅ Rate limiting implemented and tested
- ✅ HTTPS enabled with valid certificate
- ✅ Monitoring and alerts configured
- ✅ No critical errors in logs
- ✅ Performance meets requirements (<3s page load)
- ✅ Health check endpoint returns 200 OK

---

## 📅 Deployment Date

**Deployed on**: ________________
**Deployed by**: ________________
**Version**: 1.1.0
**Verified by**: ________________

---

**Notes**:
- Print this checklist and check off items as you complete them
- Keep a record of deployment dates and any issues encountered
- Update this checklist based on your specific deployment needs
