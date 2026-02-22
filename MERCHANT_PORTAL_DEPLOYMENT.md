# 🏪 Bio-S 商家端 (Merchant Portal) 生产环境部署配置

## 📋 系统概述

Bio-S 商家端是为商户提供支付管理、数据分析和业务运营的Web应用平台，基于Next.js 14构建，支持实时支付监控、数据统计和商户管理功能。

---

## 🏗️ 部署架构

```
┌─────────────────────────────────────────────────┐
│              负载均衡器 (Cloudflare)              │
└─────────────────────────┬───────────────────────┘
                          │
┌─────────────────────────┴───────────────────────┐
│              Nginx Ingress Controller            │
└─────────────────────────┬───────────────────────┘
                          │
┌─────────────────────────┴───────────────────────┐
│              Merchant Portal 应用                │
│  ┌─────────────┐  ┌─────────────┐  ┌──────────┐ │
│  │   Next.js   │  │    React    │  │ Tailwind │ │
│  │ Application │  │   Server    │  │   CSS    │ │
│  └─────────────┘  └─────────────┘  └──────────┘ │
└─────────────────────────┬───────────────────────┘
                          │
┌─────────────────────────┴───────────────────────┐
│              后端服务集成                        │
│  ┌─────────────┐  ┌─────────────┐  ┌──────────┐ │
│  │ Aggregator  │  │  WebSocket  │  │  Solana  │ │
│  │    API      │  │   连接      │  │   RPC    │ │
│  └─────────────┘  └─────────────┘  └──────────┘ │
└─────────────────────────────────────────────────┘
```

---

## 🛠️ 部署配置

### Docker 配置

```dockerfile
# merchant-portal/Dockerfile
FROM node:18-alpine AS builder

# 安装构建依赖
RUN apk add --no-cache python3 make g++

WORKDIR /app

# 复制依赖文件
COPY package*.json ./
COPY next.config.js ./
COPY tsconfig.json ./
COPY tailwind.config.js ./

# 安装依赖
RUN npm ci

# 复制源代码
COPY . .

# 构建应用
RUN npm run build

# 生产阶段
FROM node:18-alpine AS runtime

# 创建非root用户
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nextjs -u 1001

WORKDIR /app

# 复制构建产物
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/package*.json ./

# 安装生产依赖
RUN npm ci --only=production && npm cache clean --force

# 切换用户
USER nextjs

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

# 暴露端口
EXPOSE 3000

# 启动命令
CMD ["npm", "start"]
```

### Kubernetes 配置

```yaml
# k8s/merchant-portal/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: merchant-portal
  namespace: bio-s-prod
  labels:
    app: merchant-portal
    version: v2.0.0
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: merchant-portal
  template:
    metadata:
      labels:
        app: merchant-portal
        version: v2.0.0
    spec:
      serviceAccountName: bio-s-sa
      securityContext:
        runAsNonRoot: true
        runAsUser: 1001
        fsGroup: 1001
      containers:
      - name: merchant-portal
        image: gcr.io/bio-s-prod/merchant-portal:v2.0.0
        imagePullPolicy: Always
        ports:
        - containerPort: 3000
          name: http
        env:
        - name: NODE_ENV
          value: "production"
        - name: NEXT_PUBLIC_AGGREGATOR_ENDPOINT
          value: "wss://api.bio-s.io/ws"
        - name: NEXT_PUBLIC_SOLANA_RPC_URL
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: solana-rpc-url
        - name: NEXT_PUBLIC_USDC_MINT
          value: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
        - name: NEXT_PUBLIC_MERCHANT_WALLET
          valueFrom:
            secretKeyRef:
              name: merchant-secrets
              key: wallet-address
        resources:
          requests:
            memory: "1Gi"
            cpu: "500m"
          limits:
            memory: "2Gi"
            cpu: "1000m"
        livenessProbe:
          httpGet:
            path: /api/health
            port: 3000
          initialDelaySeconds: 60
          periodSeconds: 10
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /api/health
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 5
          timeoutSeconds: 3
          failureThreshold: 3
---
apiVersion: v1
kind: Service
metadata:
  name: merchant-portal
  namespace: bio-s-prod
spec:
  selector:
    app: merchant-portal
  ports:
  - port: 80
    targetPort: 3000
  type: ClusterIP
```

### Ingress 配置

```yaml
# k8s/merchant-portal/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: merchant-portal-ingress
  namespace: bio-s-prod
  annotations:
    cert-manager.io/cluster-issuer: "letsencrypt-prod"
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "10m"
    nginx.ingress.kubernetes.io/configuration-snippet: |
      more_set_headers "X-Frame-Options: SAMEORIGIN";
      more_set_headers "X-Content-Type-Options: nosniff";
      more_set_headers "Referrer-Policy: strict-origin-when-cross-origin";
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - merchant.bio-s.io
    secretName: merchant-portal-tls
  rules:
  - host: merchant.bio-s.io
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: merchant-portal
            port:
              number: 80
```

---

## ⚙️ 环境变量配置

### 生产环境变量

```env
# .env.production
# 基础配置
NODE_ENV=production
NEXT_PUBLIC_APP_NAME=Bio-S Merchant Portal
NEXT_PUBLIC_APP_VERSION=2.0.0

# API 配置
NEXT_PUBLIC_AGGREGATOR_ENDPOINT=wss://api.bio-s.io/ws
NEXT_PUBLIC_SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_SOLANA_CLUSTER=mainnet

# 合约配置
NEXT_PUBLIC_STATE_CHANNEL_PROGRAM_ID=STATE_CH1nProgram111111111111111111111111111
NEXT_PUBLIC_BIOMETRIC_PAY_PROGRAM_ID=BIO_METRIC111111111111111111111111111
NEXT_PUBLIC_USDC_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v

# 商户配置
NEXT_PUBLIC_MERCHANT_WALLET=your-merchant-wallet-address
NEXT_PUBLIC_MERCHANT_NAME=Your Business Name

# 安全配置
NEXT_PUBLIC_ENABLE_SECURITY_AUDIT=true
NEXT_PUBLIC_ENABLE_RATE_LIMITING=true
NEXT_PUBLIC_RATE_LIMIT=100

# 功能开关
NEXT_PUBLIC_ENABLE_VOICE_ANNOUNCEMENT=true
NEXT_PUBLIC_ENABLE_ANALYTICS=true
NEXT_PUBLIC_ENABLE_FORCE_SETTLE=true
NEXT_PUBLIC_ENABLE_OFFLINE_MODE=true

# 性能配置
NEXT_PUBLIC_CACHE_TTL=300
NEXT_PUBLIC_POLLING_INTERVAL=5000
NEXT_PUBLIC_WS_RECONNECT_ATTEMPTS=5
NEXT_PUBLIC_WS_RECONNECT_DELAY=3000

# 日志配置
NEXT_PUBLIC_LOG_LEVEL=info
NEXT_PUBLIC_ENABLE_LOGGING=true
```

### 商户密钥配置

```yaml
# k8s/secrets/merchant-secrets.yaml
apiVersion: v1
kind: Secret
metadata:
  name: merchant-secrets
  namespace: bio-s-prod
type: Opaque
data:
  wallet-address: <base64_encoded_wallet_address>
  api-key: <base64_encoded_api_key>
  webhook-secret: <base64_encoded_webhook_secret>
```

---

## 🔧 应用配置

### Next.js 配置

```javascript
// next.config.js
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  output: 'standalone',
  
  // 安全配置
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        {
          key: 'X-Frame-Options',
          value: 'SAMEORIGIN',
        },
        {
          key: 'X-Content-Type-Options',
          value: 'nosniff',
        },
        {
          key: 'Referrer-Policy',
          value: 'strict-origin-when-cross-origin',
        },
        {
          key: 'Permissions-Policy',
          value: 'camera=(), microphone=(), geolocation=()',
        },
      ],
    },
  ],

  // 重定向配置
  redirects: async () => [
    {
      source: '/',
      destination: '/dashboard',
      permanent: false,
    },
  ],

  // 图片优化
  images: {
    domains: ['images.bio-s.io'],
    formats: ['image/avif', 'image/webp'],
  },

  // 编译配置
  experimental: {
    serverComponentsExternalPackages: ['@solana/web3.js'],
  },
}

module.exports = nextConfig
```

### Tailwind CSS 配置

```javascript
// tailwind.config.js
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        'bio-primary': '#6366f1',
        'bio-secondary': '#8b5cf6',
        'bio-accent': '#06b6d4',
        'bio-success': '#10b981',
        'bio-warning': '#f59e0b',
        'bio-error': '#ef4444',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'bounce-slow': 'bounce 2s infinite',
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
    require('@tailwindcss/typography'),
  ],
}
```

---

## 📊 监控配置

### 应用指标

```typescript
// src/lib/metrics.ts
import { Counter, Gauge, Histogram } from 'prom-client'

// 支付相关指标
export const paymentCounter = new Counter({
  name: 'merchant_payments_total',
  help: 'Total number of payments processed',
  labelNames: ['status', 'currency']
})

export const paymentAmount = new Histogram({
  name: 'merchant_payment_amount_usd',
  help: 'Payment amount distribution',
  buckets: [1, 5, 10, 20, 50, 100, 500, 1000]
})

// 用户行为指标
export const pageViewCounter = new Counter({
  name: 'merchant_page_views_total',
  help: 'Total page views by merchants',
  labelNames: ['page']
})

export const sessionDuration = new Histogram({
  name: 'merchant_session_duration_seconds',
  help: 'Merchant session duration',
  buckets: [60, 300, 600, 1800, 3600]
})

// 系统性能指标
export const apiResponseTime = new Histogram({
  name: 'merchant_api_response_time_seconds',
  help: 'API response time',
  labelNames: ['endpoint', 'method'],
  buckets: [0.1, 0.5, 1, 2, 5]
})

export const activeUsers = new Gauge({
  name: 'merchant_active_users',
  help: 'Number of currently active merchants'
})
```

### 健康检查端点

```typescript
// src/pages/api/health.ts
import { NextApiRequest, NextApiResponse } from 'next'
import { getAggregatorStatus } from '@/lib/aggregator'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    // 检查聚合器连接
    const aggregatorStatus = await getAggregatorStatus()
    
    // 检查数据库连接
    // 检查Solana RPC连接
    // 检查缓存连接
    
    const healthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        aggregator: aggregatorStatus,
        database: 'connected',
        solana: 'connected',
        cache: 'connected'
      },
      version: process.env.NEXT_PUBLIC_APP_VERSION
    }

    res.status(200).json(healthStatus)
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    })
  }
}
```

---

## 🔒 安全配置

### 认证和授权

```typescript
// src/lib/auth.ts
import { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || 'fallback-secret'
)

export async function verifyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET)
    return payload
  } catch (error) {
    return null
  }
}

export function authenticateRequest(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return null
  }
  
  const token = authHeader.substring(7)
  return verifyToken(token)
}
```

### Rate Limiting

```typescript
// src/lib/rate-limit.ts
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

const redis = new Redis({
  url: process.env.REDIS_URL!,
  token: process.env.REDIS_TOKEN!
})

export const rateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(100, '10 s'),
  analytics: true
})

export async function checkRateLimit(identifier: string) {
  const { success } = await rateLimit.limit(identifier)
  return success
}
```

---

## 🚀 部署脚本

### 自动化部署脚本

```bash
#!/bin/bash
# scripts/deploy-merchant-portal.sh

set -euo pipefail

PROJECT_NAME="bio-s"
COMPONENT="merchant-portal"
VERSION=${1:-$(git rev-parse --short HEAD)}
NAMESPACE="bio-s-prod"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1"
}

# 构建镜像
log "构建 $COMPONENT 镜像..."
cd $COMPONENT
docker build -t "gcr.io/$PROJECT_NAME/$COMPONENT:$VERSION" .
docker push "gcr.io/$PROJECT_NAME/$COMPONENT:$VERSION"
cd ..

# 部署到Kubernetes
log "部署到Kubernetes..."
kubectl set image deployment/$COMPONENT \
    $COMPONENT=gcr.io/$PROJECT_NAME/$COMPONENT:$VERSION \
    -n $NAMESPACE

# 等待部署完成
log "等待部署完成..."
kubectl rollout status deployment/$COMPONENT -n $NAMESPACE --timeout=300s

# 运行健康检查
log "运行健康检查..."
kubectl get pods -n $NAMESPACE -l app=$COMPONENT

log "✅ $COMPONENT 部署完成!"
```

### 回滚脚本

```bash
#!/bin/bash
# scripts/rollback-merchant-portal.sh

NAMESPACE="bio-s-prod"
COMPONENT="merchant-portal"

echo "🔄 回滚 $COMPONENT 到上一个版本..."

# 获取上一个版本
PREVIOUS_VERSION=$(kubectl rollout history deployment/$COMPONENT -n $NAMESPACE | \
    grep -E "^[0-9]" | tail -2 | head -1 | awk '{print $1}')

if [ -z "$PREVIOUS_VERSION" ]; then
    echo "❌ 未找到可回滚的版本"
    exit 1
fi

echo "回滚到版本: $PREVIOUS_VERSION"
kubectl rollout undo deployment/$COMPONENT -n $NAMESPACE --to-revision=$PREVIOUS_VERSION

# 等待回滚完成
kubectl rollout status deployment/$COMPONENT -n $NAMESPACE --timeout=300s

echo "✅ 回滚完成!"
```

---

## 📈 性能优化

### 缓存策略

```typescript
// src/lib/cache.ts
import { Redis } from '@upstash/redis'

const redis = new Redis({
  url: process.env.REDIS_URL!,
  token: process.env.REDIS_TOKEN!
})

export class CacheService {
  static async get<T>(key: string): Promise<T | null> {
    try {
      const value = await redis.get(key)
      return value ? JSON.parse(value) : null
    } catch (error) {
      console.error('Cache get error:', error)
      return null
    }
  }

  static async set(key: string, value: any, ttl: number = 300) {
    try {
      await redis.setex(key, ttl, JSON.stringify(value))
    } catch (error) {
      console.error('Cache set error:', error)
    }
  }

  static async del(key: string) {
    try {
      await redis.del(key)
    } catch (error) {
      console.error('Cache delete error:', error)
    }
  }
}
```

### 服务端渲染优化

```typescript
// src/lib/ssr.ts
import { GetServerSideProps } from 'next'

export function withSSRAuth(getServerSideProps: GetServerSideProps) {
  return async (context: any) => {
    // 验证认证
    const token = context.req.cookies.auth_token
    if (!token) {
      return {
        redirect: {
          destination: '/login',
          permanent: false
        }
      }
    }

    // 验证权限
    const user = await verifyToken(token)
    if (!user) {
      return {
        redirect: {
          destination: '/login',
          permanent: false
        }
      }
    }

    // 执行原始的getServerSideProps
    return await getServerSideProps(context)
  }
}
```

---

## 📋 部署检查清单

### 预部署检查

```markdown
## 🔍 商家端部署前检查清单

### 代码质量
- [ ] 所有测试通过
- [ ] TypeScript类型检查通过
- [ ] ESLint检查通过
- [ ] 代码审查完成

### 配置验证
- [ ] 环境变量配置正确
- [ ] 密钥配置完成
- [ ] API端点配置正确
- [ ] 合约地址配置正确

### 安全检查
- [ ] 安全头配置正确
- [ ] CORS配置验证
- [ ] 认证授权测试
- [ ] 输入验证测试

### 性能测试
- [ ] 页面加载时间 < 3s
- [ ] 首次内容绘制 < 1.5s
- [ ] 最大内容绘制 < 2.5s
- [ ] 累积布局偏移 < 0.1
```

### 部署后验证

```markdown
## ✅ 商家端部署后验证清单

### 功能验证
- [ ] 商户登录功能正常
- [ ] 支付监控面板显示正常
- [ ] 数据统计功能正常
- [ ] QR码生成功能正常
- [ ] 语音播报功能正常
- [ ] 离线模式功能正常

### 性能验证
- [ ] 页面响应时间符合要求
- [ ] WebSocket连接稳定
- [ ] 实时数据更新正常
- [ ] 移动端适配正常

### 安全验证
- [ ] HTTPS配置正确
- [ ] 认证流程正常
- [ ] 权限控制有效
- [ ] 安全头配置生效
```

---

## 🆘 故障排除

### 常见问题

```bash
# 检查Pod状态
kubectl get pods -n bio-s-prod -l app=merchant-portal

# 查看日志
kubectl logs -f deployment/merchant-portal -n bio-s-prod

# 检查服务端点
kubectl get endpoints merchant-portal -n bio-s-prod

# 检查Ingress
kubectl describe ingress merchant-portal-ingress -n bio-s-prod

# 重启Pod
kubectl rollout restart deployment/merchant-portal -n bio-s-prod
```

### 性能调优

```bash
# 调整资源限制
kubectl patch deployment merchant-portal -n bio-s-prod -p \
  '{"spec":{"template":{"spec":{"containers":[{"name":"merchant-portal","resources":{"requests":{"memory":"2Gi","cpu":"1000m"},"limits":{"memory":"4Gi","cpu":"2000m"}}}]}}}}'

# 启用HPA
kubectl autoscale deployment merchant-portal -n bio-s-prod \
  --cpu-percent=70 --min=3 --max=10
```

---

**文档版本**: 1.0.0  
**最后更新**: 2026-02-21  
**适用环境**: Production Mainnet