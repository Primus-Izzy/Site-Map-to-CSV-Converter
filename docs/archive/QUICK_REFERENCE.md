# Quick Reference Card

One-page reference for common tasks and commands.

---

## 🚀 Common Commands

### Development
```bash
npm run dev          # Start dev server (localhost:3000)
npm run build        # Production build
npm run start        # Start production server
npm run lint         # Run ESLint
npm run type-check   # TypeScript check
```

### Testing
```bash
bash scripts/test-rate-limit.sh              # Test rate limiting
bash scripts/health-check.sh                 # Check app health
bash scripts/deploy.sh                       # Deploy with checks
```

### Deployment
```bash
vercel --prod        # Deploy to Vercel
netlify deploy --prod # Deploy to Netlify
git push             # Trigger auto-deploy
```

---

## 🔐 Security Checklist

- [ ] Rate limiting active
- [ ] HTTPS enabled
- [ ] SSRF protection tested
- [ ] Environment variables set
- [ ] Security headers verified
- [ ] Error tracking configured

**Test SSRF Protection:**
```bash
curl -X POST https://your-domain.com/api/fetch-sitemap \
  -H "Content-Type: application/json" \
  -d '{"url":"http://localhost"}'
# Expected: 400 Bad Request
```

---

## 📊 Monitoring

### Health Check
```bash
curl https://your-domain.com/api/health
# Expected: {"status":"healthy",...}
```

### Check Rate Limits
```bash
# Run 15 requests to test rate limiting
bash scripts/test-rate-limit.sh https://your-domain.com/api/fetch-sitemap
```

### Key Metrics
- **Uptime**: > 99.9%
- **Response Time**: < 5s
- **Error Rate**: < 1%
- **Rate Limit Hits**: Monitor for attacks

---

## 🔧 Environment Variables

### Required
```env
FETCH_TIMEOUT=30000
NEXT_PUBLIC_MAX_FILE_SIZE=10485760
NEXT_PUBLIC_MAX_SITEMAPS=50
```

### For Rate Limiting (Upstash)
```env
UPSTASH_REDIS_REST_URL=https://...
UPSTASH_REDIS_REST_TOKEN=...
```

### For Error Tracking (Sentry)
```env
NEXT_PUBLIC_SENTRY_DSN=https://...
SENTRY_AUTH_TOKEN=...
```

---

## 🆘 Troubleshooting

### Build Fails
```bash
rm -rf .next node_modules package-lock.json
npm install
npm run build
```

### Rate Limiting Not Working
1. Check middleware.ts exists
2. Verify environment variables
3. Test with script: `bash scripts/test-rate-limit.sh`

### App Returns 500 Errors
1. Check logs: `vercel logs` or `pm2 logs`
2. Verify environment variables loaded
3. Check Sentry for error details

### HTTPS Not Working
1. Wait 15 min for DNS propagation
2. Verify domain points to host
3. Check SSL certificate issued

---

## 📁 Key Files

| File | Purpose |
|------|---------|
| `src/app/api/fetch-sitemap/route.ts` | Main API endpoint |
| `src/middleware.ts` | Rate limiting |
| `next.config.js` | Security headers |
| `.env.production` | Production config |
| `SECURITY.md` | Security guide |

---

## 🔗 Important URLs

### Production
- **App**: https://your-domain.com
- **Health**: https://your-domain.com/api/health
- **API**: https://your-domain.com/api/fetch-sitemap

### Monitoring
- **Uptime**: UptimeRobot dashboard
- **Errors**: Sentry dashboard
- **Analytics**: Vercel/Netlify dashboard

---

## 📞 Emergency Contacts

### Hosting Down
1. Check status page: status.vercel.com
2. Check uptime monitor alerts
3. Review recent deployments
4. Rollback if needed: Vercel → Deployments → Redeploy previous

### Under Attack (DDoS)
1. Check rate limit logs
2. Verify rate limiting active
3. Enable Cloudflare (if not already)
4. Contact hosting support

### Security Incident
1. Immediately review logs
2. Check for data breach
3. Notify affected users
4. Document incident
5. Implement fixes
6. Post-mortem review

---

## 🎯 Quick Wins

### Improve Performance
```bash
# Enable Vercel Analytics
npm install @vercel/analytics

# Add to layout.tsx
import { Analytics } from '@vercel/analytics/react';
```

### Add Error Tracking
```bash
# Install Sentry
npm install @sentry/nextjs
npx @sentry/wizard -i nextjs
```

### Add Uptime Monitoring
1. Go to uptimerobot.com
2. Add monitor for /api/health
3. Set 5-minute interval
4. Add email alerts

---

## 📊 Metrics Dashboard

### Daily Check (2 min)
- ✅ Uptime status
- ✅ Error count
- ✅ Response times
- ✅ Rate limit hits

### Weekly Review (15 min)
- Error trends
- Performance metrics
- Security logs
- User feedback

### Monthly Audit (1 hour)
- Security review
- Dependency updates
- Performance optimization
- Cost analysis

---

## 🔄 Update Workflow

### Dependencies
```bash
# Check outdated
npm outdated

# Update safely
npm update

# Check for breaking changes
npm audit

# Test after update
npm run build
```

### Security Patches
```bash
# Check vulnerabilities
npm audit

# Fix automatically
npm audit fix

# Manual review for breaking changes
npm audit fix --force  # Use with caution!
```

---

## 💾 Backup & Recovery

### Create Backup
```bash
# Export from hosting platform
vercel env pull .env.backup

# Backup database (if applicable)
# N/A - stateless application
```

### Rollback Deployment
**Vercel:**
1. Deployments → Previous deployment → Promote

**Netlify:**
1. Deploys → Previous deploy → Publish

**Self-hosted:**
```bash
pm2 stop sitemap-tools
git checkout <previous-commit>
npm install && npm run build
pm2 restart sitemap-tools
```

---

## 📚 Documentation Index

1. **GET_STARTED.md** - Start here for deployment
2. **SECURITY.md** - Security features & guide
3. **RATE_LIMITING_SETUP.md** - Rate limit implementation
4. **MONITORING_GUIDE.md** - Monitoring setup
5. **DEPLOYMENT_CHECKLIST.md** - Deploy checklist
6. **PRODUCTION_READINESS_REPORT.md** - Full assessment

---

## ✨ Pro Tips

1. **Always test locally before deploying**
   ```bash
   npm run build && npm start
   ```

2. **Use environment-specific configs**
   - `.env.local` - Local development
   - `.env.production` - Production (on hosting platform)

3. **Monitor logs actively first week**
   ```bash
   vercel logs --follow
   # or
   pm2 logs sitemap-tools
   ```

4. **Set up alerts for critical metrics**
   - App down (immediate)
   - Error rate > 5% (15 min)
   - Rate limit hits > 100/hour (5 min)

5. **Keep dependencies updated monthly**
   ```bash
   npm outdated && npm update && npm audit
   ```

---

**Print this page for quick reference during deployment!**

Save as PDF: File → Print → Save as PDF
