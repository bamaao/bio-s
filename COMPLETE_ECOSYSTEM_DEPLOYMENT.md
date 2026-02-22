# 🌐 Bio-S 全生态系统生产环境部署配置

## 📋 系统架构概览

Bio-S 生态系统包含以下核心组件：

```
┌─────────────────────────────────────────────────────────────────┐
│                        外部访问层                                │
│                   Load Balancer (Cloudflare)                    │
└─────────────────────────┬───────────────────────────────────────┘
                          │
┌─────────────────────────┴───────────────────────────────────────┐
│                        API 网关层                                │
│                   Nginx Ingress Controller                      │
└─────────────────────────┬───────────────────────────────────────┘
                          │
┌─────────────────────────┴───────────────────────────────────────┐
│                    核心服务层 (Core Services)                    │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────┐ │
│  │ Aggregator  │  │ Notification│  │   Octane    │  │  MWA    │ │
│  │   服务      │  │   服务      │  │  代付服务   │  │ 服务    │ │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────┘ │
└─────────────────────────┬───────────────────────────────────────┘
                          │
┌─────────────────────────┴───────────────────────────────────────┐
│                    智能合约层 (Smart Contracts)                  │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐              │
│  │ State       │  │ Biometric   │  │ Payment     │              │
│  │ Channels    │  │ Pay         │  │ Validator   │              │
│  └─────────────┘  └─────────────┘  └─────────────┘              │
└─────────────────────────┬───────────────────────────────────────┘
                          │
┌─────────────────────────┴───────────────────────────────────────┐
│                    应用层 (Applications)                         │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐              │
│  │ Mobile App  │  │ Merchant    │  │ Admin       │              │
│  │ (React      │  │ Portal      │  │ Portal      │              │
│  │ Native)     │  │ (Next.js)   │  │ (Next.js)   │              │
│  └─────────────┘  └─────────────┘  └─────────────┘              │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🏗️ 各组件部署配置

### 1. Aggregator 服务部署

#### Docker 配置
```dockerfile
# aggregator/Dockerfile
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build

FROM node:18-alpine AS runtime
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001
WORKDIR /app
COPY --from=builder --chown=nextjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nextjs:nodejs /app/package*.json ./
RUN npm ci --only=production && npm cache clean --force
USER nextjs
HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
  CMD curl -f http://localhost:3001/health || exit 1
EXPOSE 3001 3002
CMD ["node", "dist/server.js"]
```

#### Kubernetes 配置
```yaml
# k8s/aggregator/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: aggregator
  namespace: bio-s-prod
spec:
  replicas: 3
  selector:
    matchLabels:
      app: aggregator
  template:
    metadata:
      labels:
        app: aggregator
    spec:
      containers:
      - name: aggregator
        image: gcr.io/bio-s-prod/aggregator:v2.0.0
        ports:
        - containerPort: 3001
          name: http
        - containerPort: 3002
          name: websocket
        env:
        - name: SOLANA_RPC_URL
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: solana-rpc-url
        - name: AGGREGATOR_KEYPAIR
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: aggregator-keypair
        resources:
          requests:
            memory: "2Gi"
            cpu: "1000m"
          limits:
            memory: "4Gi"
            cpu: "2000m"
        livenessProbe:
          httpGet:
            path: /health
            port: 3001
          initialDelaySeconds: 60
          periodSeconds: 10
```

### 2. Notification 服务部署

#### Docker 配置
```dockerfile
# notification-service/Dockerfile
FROM rust:1.75-alpine AS builder
WORKDIR /app
COPY . .
RUN cargo build --release

FROM alpine:latest
RUN apk --no-cache add ca-certificates
WORKDIR /root/
COPY --from=builder /app/target/release/notification-service .
EXPOSE 3003
CMD ["./notification-service"]
```

#### Kubernetes 配置
```yaml
# k8s/notification/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: notification-service
  namespace: bio-s-prod
spec:
  replicas: 2
  selector:
    matchLabels:
      app: notification-service
  template:
    metadata:
      labels:
        app: notification-service
    spec:
      containers:
      - name: notification-service
        image: gcr.io/bio-s-prod/notification-service:v2.0.0
        ports:
        - containerPort: 3003
        env:
        - name: AGGREGATOR_WS_URL
          value: "ws://aggregator:3002"
        - name: SOLANA_RPC_URL
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: solana-rpc-url
        resources:
          requests:
            memory: "512Mi"
            cpu: "250m"
          limits:
            memory: "1Gi"
            cpu: "500m"
```

### 3. Octane 代付服务部署

#### Docker 配置
```dockerfile
# relayer-octane-rust/Dockerfile
FROM rust:1.75-alpine AS builder
WORKDIR /app
COPY . .
RUN cargo build --release

FROM alpine:latest
RUN apk --no-cache add ca-certificates
WORKDIR /root/
COPY --from=builder /app/target/release/octane-relayer .
EXPOSE 3000
CMD ["./octane-relayer"]
```

#### Kubernetes 配置
```yaml
# k8s/octane/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: octane-relayer
  namespace: bio-s-prod
spec:
  replicas: 2
  selector:
    matchLabels:
      app: octane-relayer
  template:
    metadata:
      labels:
        app: octane-relayer
    spec:
      containers:
      - name: octane-relayer
        image: gcr.io/bio-s-prod/octane-relayer:v2.0.0
        ports:
        - containerPort: 3000
        env:
        - name: RELAYER_PRIVATE_KEY
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: relayer-keypair
        - name: SOLANA_RPC_URL
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: solana-rpc-url
        resources:
          requests:
            memory: "1Gi"
            cpu: "500m"
          limits:
            memory: "2Gi"
            cpu: "1000m"
```

### 4. MWA 服务部署

#### Docker 配置
```dockerfile
# mobile-app/mwa-server/Dockerfile
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build

FROM node:18-alpine AS runtime
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001
WORKDIR /app
COPY --from=builder --chown=nextjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nextjs:nodejs /app/package*.json ./
RUN npm ci --only=production && npm cache clean --force
USER nextjs
EXPOSE 3004
CMD ["node", "dist/mwa-server.js"]
```

#### Kubernetes 配置
```yaml
# k8s/mwa/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: mwa-server
  namespace: bio-s-prod
spec:
  replicas: 2
  selector:
    matchLabels:
      app: mwa-server
  template:
    metadata:
      labels:
        app: mwa-server
    spec:
      containers:
      - name: mwa-server
        image: gcr.io/bio-s-prod/mwa-server:v2.0.0
        ports:
        - containerPort: 3004
        env:
        - name: SOLANA_RPC_URL
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: solana-rpc-url
        resources:
          requests:
            memory: "512Mi"
            cpu: "250m"
          limits:
            memory: "1Gi"
            cpu: "500m"
```

### 5. Merchant Portal 部署

#### Docker 配置
```dockerfile
# merchant-portal/Dockerfile
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:18-alpine AS runtime
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001
WORKDIR /app
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/package*.json ./
RUN npm ci --only=production && npm cache clean --force
USER nextjs
EXPOSE 3000
CMD ["npm", "start"]
```

#### Kubernetes 配置
```yaml
# k8s/merchant-portal/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: merchant-portal
  namespace: bio-s-prod
spec:
  replicas: 3
  selector:
    matchLabels:
      app: merchant-portal
  template:
    metadata:
      labels:
        app: merchant-portal
    spec:
      containers:
      - name: merchant-portal
        image: gcr.io/bio-s-prod/merchant-portal:v2.0.0
        ports:
        - containerPort: 3000
        env:
        - name: NEXT_PUBLIC_AGGREGATOR_ENDPOINT
          value: "wss://api.bio-s.io/ws"
        - name: NEXT_PUBLIC_SOLANA_RPC_URL
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: solana-rpc-url
        resources:
          requests:
            memory: "1Gi"
            cpu: "500m"
          limits:
            memory: "2Gi"
            cpu: "1000m"
```

### 6. Mobile App 构建配置

#### Android 构建脚本
```bash
#!/bin/bash
# mobile-app/build-android.sh

cd mobile-app

# 清理构建缓存
rm -rf android/app/build

# 安装依赖
npm ci

# 构建Release版本
cd android
./gradlew bundleRelease

# 签名APK
jarsigner -verbose -sigalg SHA1withRSA -digestalg SHA1 \
  -keystore ../bio-s-release-key.keystore \
  app/build/outputs/apk/release/app-release-unsigned.apk \
  bio-s-key

# 优化APK
zipalign -v 4 app/build/outputs/apk/release/app-release-unsigned.apk \
  app/build/outputs/apk/release/app-release.apk

echo "✅ Android APK构建完成"
```

#### iOS 构建脚本
```bash
#!/bin/bash
# mobile-app/build-ios.sh

cd mobile-app

# 安装依赖
npm ci

# 构建
cd ios
xcodebuild -workspace BioS.xcworkspace \
  -scheme BioS \
  -configuration Release \
  -archivePath build/BioS.xcarchive \
  archive

# 导出IPA
xcodebuild -exportArchive \
  -archivePath build/BioS.xcarchive \
  -exportPath build \
  -exportOptionsPlist ExportOptions.plist

echo "✅ iOS IPA构建完成"
```

---

## 🌐 智能合约部署

### Anchor 程序部署脚本

```bash
#!/bin/bash
# anchor-programs/deploy.sh

set -e

echo "🚀 部署 Anchor 程序到主网"

# 构建程序
anchor build --verifiable

# 部署 State Channels 程序
echo "部署 State Channels 程序..."
STATE_CHANNEL_PROGRAM_ID=$(anchor deploy state_channels --provider.cluster mainnet | grep "Program Id" | awk '{print $3}')

# 部署 Biometric Pay 程序
echo "部署 Biometric Pay 程序..."
BIOMETRIC_PAY_PROGRAM_ID=$(anchor deploy biometric_pay --provider.cluster mainnet | grep "Program Id" | awk '{print $3}')

# 保存程序ID
echo "STATE_CHANNEL_PROGRAM_ID=$STATE_CHANNEL_PROGRAM_ID" > program-ids.env
echo "BIOMETRIC_PAY_PROGRAM_ID=$BIOMETRIC_PAY_PROGRAM_ID" >> program-ids.env

echo "✅ 程序部署完成"
echo "State Channels: $STATE_CHANNEL_PROGRAM_ID"
echo "Biometric Pay: $BIOMETRIC_PAY_PROGRAM_ID"
```

### 程序升级脚本

```bash
#!/bin/bash
# anchor-programs/upgrade.sh

PROGRAM_ID=$1
PROGRAM_NAME=$2

if [ -z "$PROGRAM_ID" ] || [ -z "$PROGRAM_NAME" ]; then
  echo "用法: $0 <program_id> <program_name>"
  exit 1
fi

echo "🔄 升级程序: $PROGRAM_NAME ($PROGRAM_ID)"

# 构建新版本
anchor build --verifiable

# 升级程序
anchor upgrade $PROGRAM_ID --program-name $PROGRAM_NAME

echo "✅ 程序升级完成"
```

---

## 🛠️ 基础设施配置

### 数据库部署 (PostgreSQL)

```yaml
# k8s/database/postgres.yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: bio-s-prod
spec:
  serviceName: postgres
  replicas: 1
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      containers:
      - name: postgres
        image: postgres:15-alpine
        env:
        - name: POSTGRES_DB
          value: "bio-s-prod"
        - name: POSTGRES_USER
          valueFrom:
            secretKeyRef:
              name: postgres-secrets
              key: username
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secrets
              key: password
        ports:
        - containerPort: 5432
        volumeMounts:
        - name: postgres-data
          mountPath: /var/lib/postgresql/data
        resources:
          requests:
            memory: "2Gi"
            cpu: "1000m"
          limits:
            memory: "4Gi"
            cpu: "2000m"
  volumeClaimTemplates:
  - metadata:
      name: postgres-data
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 100Gi
```

### 缓存部署 (Redis)

```yaml
# k8s/cache/redis.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: redis
  namespace: bio-s-prod
spec:
  replicas: 1
  selector:
    matchLabels:
      app: redis
  template:
    metadata:
      labels:
        app: redis
    spec:
      containers:
      - name: redis
        image: redis:7-alpine
        command:
        - redis-server
        - "--appendonly"
        - "yes"
        - "--maxmemory"
        - "2gb"
        - "--maxmemory-policy"
        - "allkeys-lru"
        ports:
        - containerPort: 6379
        volumeMounts:
        - name: redis-data
          mountPath: /data
        resources:
          requests:
            memory: "1Gi"
            cpu: "500m"
          limits:
            memory: "2Gi"
            cpu: "1000m"
      volumes:
      - name: redis-data
        persistentVolumeClaim:
          claimName: redis-pvc
```

### Ingress 配置

```yaml
# k8s/ingress/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: bio-s-ingress
  namespace: bio-s-prod
  annotations:
    cert-manager.io/cluster-issuer: "letsencrypt-prod"
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "10m"
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - api.bio-s.io
    - merchant.bio-s.io
    - admin.bio-s.io
    secretName: bio-s-tls
  rules:
  - host: api.bio-s.io
    http:
      paths:
      - path: /v1
        pathType: Prefix
        backend:
          service:
            name: aggregator
            port:
              number: 3001
      - path: /ws
        pathType: Prefix
        backend:
          service:
            name: aggregator
            port:
              number: 3002
  - host: merchant.bio-s.io
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: merchant-portal
            port:
              number: 3000
```

---

## 📊 监控和日志

### Prometheus 配置

```yaml
# prometheus/config.yaml
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: 'aggregator'
    kubernetes_sd_configs:
    - role: pod
    relabel_configs:
    - source_labels: [__meta_kubernetes_pod_label_app]
      regex: aggregator
      action: keep

  - job_name: 'notification-service'
    kubernetes_sd_configs:
    - role: pod
    relabel_configs:
    - source_labels: [__meta_kubernetes_pod_label_app]
      regex: notification-service
      action: keep

  - job_name: 'octane-relayer'
    kubernetes_sd_configs:
    - role: pod
    relabel_configs:
    - source_labels: [__meta_kubernetes_pod_label_app]
      regex: octane-relayer
      action: keep
```

### Grafana 仪表板配置

```json
{
  "dashboard": {
    "title": "Bio-S 生产环境监控",
    "panels": [
      {
        "title": "服务健康状态",
        "type": "stat",
        "targets": [
          {
            "expr": "up{job=~\"aggregator|notification-service|octane-relayer\"}",
            "legendFormat": "{{job}}"
          }
        ]
      },
      {
        "title": "支付处理量",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(aggregator_payments_total[5m])",
            "legendFormat": "支付请求率"
          },
          {
            "expr": "rate(aggregator_payment_errors_total[5m])",
            "legendFormat": "错误率"
          }
        ]
      },
      {
        "title": "系统资源使用",
        "type": "graph",
        "targets": [
          {
            "expr": "container_memory_usage_bytes{namespace=\"bio-s-prod\"}",
            "legendFormat": "{{pod}} 内存使用"
          },
          {
            "expr": "container_cpu_usage_seconds_total{namespace=\"bio-s-prod\"}",
            "legendFormat": "{{pod}} CPU使用"
          }
        ]
      }
    ]
  }
}
```

---

## 🔐 安全配置

### 网络策略

```yaml
# k8s/security/network-policies.yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: bio-s-network-policy
  namespace: bio-s-prod
spec:
  podSelector: {}
  policyTypes:
  - Ingress
  - Egress
  ingress:
  # 只允许来自Ingress Controller的流量
  - from:
    - namespaceSelector:
        matchLabels:
          name: ingress-nginx
    ports:
    - protocol: TCP
      port: 3000
    - protocol: TCP
      port: 3001
    - protocol: TCP
      port: 3002
  egress:
  # 允许访问外部服务
  - to:
    - ipBlock:
        cidr: 0.0.0.0/0
    ports:
    - protocol: TCP
      port: 80
    - protocol: TCP
      port: 443
    - protocol: TCP
      port: 8900  # Solana RPC
```

### 密钥管理

```yaml
# k8s/secrets/external-secrets.yaml
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: bio-s-secrets
  namespace: bio-s-prod
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: gcp-secret-manager
    kind: ClusterSecretStore
  target:
    name: bio-s-secrets
  data:
  - secretKey: aggregator-keypair
    remoteRef:
      key: projects/bio-s-prod/secrets/aggregator-keypair
  - secretKey: relayer-keypair
    remoteRef:
      key: projects/bio-s-prod/secrets/relayer-keypair
  - secretKey: solana-rpc-url
    remoteRef:
      key: projects/bio-s-prod/secrets/solana-rpc-url
  - secretKey: database-url
    remoteRef:
      key: projects/bio-s-prod/secrets/database-url
```

---

## 🚀 CI/CD 流水线

### GitHub Actions 配置

```yaml
# .github/workflows/ci-cd.yml
name: Bio-S CI/CD Pipeline

on:
  push:
    branches: [main, develop]
    paths-ignore:
      - '**.md'
      - 'docs/**'

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        component: [aggregator, notification-service, merchant-portal]
    steps:
    - uses: actions/checkout@v4
    - name: Setup Node.js
      uses: actions/setup-node@v4
      with:
        node-version: '18'
    - name: Install dependencies
      run: cd ${{ matrix.component }} && npm ci
    - name: Run tests
      run: cd ${{ matrix.component }} && npm test

  build:
    needs: test
    runs-on: ubuntu-latest
    strategy:
      matrix:
        component: [aggregator, notification-service, merchant-portal, octane-relayer]
    steps:
    - uses: actions/checkout@v4
    - name: Build Docker image
      run: |
        cd ${{ matrix.component }}
        docker build -t gcr.io/bio-s-prod/${{ matrix.component }}:${{ github.sha }} .
    - name: Push to registry
      run: |
        docker push gcr.io/bio-s-prod/${{ matrix.component }}:${{ github.sha }}

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: production
    steps:
    - uses: actions/checkout@v4
    - name: Deploy to Kubernetes
      run: |
        kubectl set image deployment/aggregator \
          aggregator=gcr.io/bio-s-prod/aggregator:${{ github.sha }} -n bio-s-prod
        kubectl set image deployment/notification-service \
          notification-service=gcr.io/bio-s-prod/notification-service:${{ github.sha }} -n bio-s-prod
        # ... 其他服务部署
```

---

## 📋 部署检查清单

### 预部署检查

```markdown
## 🔍 预部署检查清单

### 基础设施
- [ ] Kubernetes集群状态正常
- [ ] 网络策略配置完成
- [ ] 存储类配置正确
- [ ] DNS解析正常

### 安全配置
- [ ] 密钥管理配置完成
- [ ] 网络隔离策略生效
- [ ] 访问控制配置正确
- [ ] 安全扫描通过

### 监控告警
- [ ] Prometheus配置完成
- [ ] Grafana仪表板可用
- [ ] 告警规则配置
- [ ] 通知渠道测试通过

### 应用服务
- [ ] Aggregator服务配置正确
- [ ] Notification服务配置正确
- [ ] Octane代付服务配置正确
- [ ] MWA服务配置正确
- [ ] Merchant Portal配置正确
```

### 部署后验证

```markdown
## ✅ 部署后验证清单

### 服务状态
- [ ] 所有Pod运行正常
- [ ] 服务端点可访问
- [ ] 健康检查通过
- [ ] 负载均衡配置正确

### 功能验证
- [ ] 支付流程测试通过
- [ ] 状态通道功能正常
- [ ] 通知服务工作正常
- [ ] MWA集成测试通过
- [ ] 商家端功能正常

### 性能指标
- [ ] 响应时间符合要求
- [ ] 错误率在可接受范围
- [ ] 资源使用率合理
- [ ] 自动扩缩容功能正常
```

---

## 🆘 应急响应

### 服务恢复流程

```bash
#!/bin/bash
# scripts/emergency-recovery.sh

echo "🚨 启动紧急恢复流程"

# 1. 评估影响范围
echo "🔍 评估服务状态..."
kubectl get pods -n bio-s-prod
kubectl get services -n bio-s-prod

# 2. 恢复关键服务
echo "🔄 恢复Aggregator服务..."
kubectl rollout restart deployment/aggregator -n bio-s-prod

# 3. 验证恢复
echo "🔍 验证服务恢复..."
./scripts/health-check.sh

echo "✅ 紧急恢复完成"
```

### 联系人信息

```yaml
# 应急联系人
contacts:
  primary_oncall:
    name: "主值班工程师"
    phone: "+1-XXX-XXX-XXXX"
    email: "oncall@bio-s.io"
    
  security_team:
    name: "安全团队"
    email: "security@bio-s.io"
    
  infrastructure:
    name: "基础设施团队"
    email: "infra@bio-s.io"
```

---

**文档版本**: 1.0.0  
**最后更新**: 2026-02-21  
**适用环境**: Production Mainnet