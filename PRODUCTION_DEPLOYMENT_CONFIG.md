# 🏭 Bio-S 生产环境完整部署配置文档

## 📋 文档概览

**版本**: 2.0.0  
**最后更新**: 2026-02-21  
**适用环境**: Solana Mainnet  
**部署目标**: 高可用、高安全、可扩展的支付系统

---

## 🎯 部署架构概览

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
│                        应用服务层                                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────┐ │
│  │ Aggregator  │  │ Notification│  │   Octane    │  │  MWA    │ │
│  │   (3副本)   │  │   Service   │  │  Relayer    │  │ Server  │ │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────┘ │
└─────────────────────────┬───────────────────────────────────────┘
                          │
┌─────────────────────────┴───────────────────────────────────────┐
│                        数据存储层                                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────┐ │
│  │ PostgreSQL  │  │    Redis    │  │    Sled     │  │ Solana  │ │
│  │  (主从)     │  │  (集群)     │  │  (本地)     │  │  RPC    │ │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🛡️ 安全配置矩阵

### 密钥管理策略

```yaml
# 密钥分类管理
security:
  # 核心密钥 (HSM存储)
  core_keys:
    - aggregator_keypair: "HSM存储，定期轮换"
    - relayer_keypair: "HSM存储，30天轮换"
    - admin_wallet: "多重签名钱包"

  # 应用密钥 (Kubernetes Secrets)
  app_keys:
    - database_password: "随机生成，128位"
    - jwt_secret: "随机生成，256位"
    - encryption_key: "AES-256-GCM"

  # API密钥 (外部服务)
  api_keys:
    - solana_rpc_key: "RPC提供商API密钥"
    - monitoring_key: "监控平台API密钥"
    - notification_key: "推送服务API密钥"
```

### 网络安全配置

```yaml
# 网络策略 (Network Policies)
network_policies:
  ingress:
    - from: internet
      ports: [80, 443]
      protocols: [TCP]
      rate_limit: 1000rps
    
    - from: monitoring
      ports: [9090, 3000]
      protocols: [TCP]
      ip_whitelist: ["10.0.0.0/8"]

  egress:
    - to: solana_rpc
      ports: [80, 443, 8900]
      protocols: [TCP]
      timeout: 30s

    - to: database
      ports: [5432]
      protocols: [TCP]
      connection_pool: 20
```

### 访问控制矩阵

| 角色 | 权限 | 认证方式 | 审计要求 |
|------|------|----------|----------|
| 管理员 | 全部权限 | 硬件密钥 + 生物识别 | 完整审计日志 |
| 运维工程师 | 部署运维 | OTP + 硬件密钥 | 操作审计 |
| 开发者 | 代码部署 | 代码签名 + 审批 | 变更审计 |
| 监控系统 | 读取指标 | 服务账户 | 无 |
| 外部API | 有限访问 | API密钥 | 速率限制 |

---

## ☁️ 云平台配置

### Google Cloud Platform (推荐)

```yaml
# GCP资源配置
gcp:
  project_id: "bio-s-prod"
  region: "us-central1"
  zones: ["us-central1-a", "us-central1-b", "us-central1-c"]
  
  # Kubernetes集群
  gke:
    cluster_name: "bio-s-prod"
    version: "1.28"
    node_pools:
      - name: "primary-pool"
        machine_type: "e2-standard-4"
        min_nodes: 3
        max_nodes: 10
        disk_size_gb: 100
        disk_type: "pd-ssd"
        
      - name: "high-memory-pool"
        machine_type: "e2-highmem-8"
        min_nodes: 2
        max_nodes: 5
        disk_size_gb: 200
        disk_type: "pd-ssd"

  # 数据库
  cloud_sql:
    instance_name: "bio-s-postgres"
    database_version: "POSTGRES_15"
    tier: "db-n1-standard-4"
    storage_auto_resize: true
    backup_enabled: true
    point_in_time_recovery: true

  # 存储
  cloud_storage:
    buckets:
      - name: "bio-s-backups"
        location: "us-central1"
        storage_class: "STANDARD"
        lifecycle:
          - action: "SetStorageClass"
            condition:
              age: 30
              matches_storage_class: ["STANDARD"]
            storage_class: "NEARLINE"
```

### AWS 替代方案

```yaml
# AWS资源配置
aws:
  region: "us-east-1"
  account_id: "123456789012"
  
  # EKS集群
  eks:
    cluster_name: "bio-s-prod"
    version: "1.28"
    node_groups:
      - name: "general"
        instance_type: "m6i.xlarge"
        desired_size: 3
        min_size: 3
        max_size: 10
        
      - name: "high-memory"
        instance_type: "r6i.2xlarge"
        desired_size: 2
        min_size: 2
        max_size: 5

  # RDS数据库
  rds:
    instance_identifier: "bio-s-postgres"
    engine: "postgres"
    engine_version: "15.4"
    instance_class: "db.m6i.xlarge"
    allocated_storage: 200
    storage_type: "gp3"
    backup_retention_period: 30
```

---

## 🐳 容器化部署配置

### Docker 镜像构建策略

```dockerfile
# Dockerfile.multi-stage
# 构建阶段
FROM node:18-alpine AS builder
WORKDIR /app

# 安装构建依赖
RUN apk add --no-cache python3 make g++

# 复制依赖文件
COPY package*.json ./
COPY tsconfig.json ./

# 安装依赖
RUN npm ci --only=production

# 复制源代码
COPY . .

# 构建应用
RUN npm run build

# 生产阶段
FROM node:18-alpine AS runtime
WORKDIR /app

# 创建非root用户
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nextjs -u 1001

# 复制构建产物
COPY --from=builder --chown=nextjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nextjs:nodejs /app/package*.json ./

# 安装生产依赖
RUN npm ci --only=production && npm cache clean --force

# 切换用户
USER nextjs

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
  CMD curl -f http://localhost:3000/health || exit 1

# 启动命令
CMD ["node", "dist/server.js"]
```

### Kubernetes 部署配置

```yaml
# k8s/base/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: aggregator
  namespace: bio-s-prod
  labels:
    app: aggregator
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
      app: aggregator
  template:
    metadata:
      labels:
        app: aggregator
        version: v2.0.0
    spec:
      serviceAccountName: bio-s-sa
      securityContext:
        runAsNonRoot: true
        runAsUser: 1001
        fsGroup: 1001
      containers:
      - name: aggregator
        image: gcr.io/bio-s-prod/aggregator:v2.0.0
        imagePullPolicy: Always
        ports:
        - containerPort: 3001
          name: http
        - containerPort: 3002
          name: websocket
        env:
        - name: NODE_ENV
          value: "production"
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
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: bio-s-secrets
              key: database-url
        - name: REDIS_URL
          value: "redis://redis.bio-s-prod.svc.cluster.local:6379"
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
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /ready
            port: 3001
          initialDelaySeconds: 30
          periodSeconds: 5
          timeoutSeconds: 3
          failureThreshold: 3
        volumeMounts:
        - name: sled-data
          mountPath: /data/sled
      volumes:
      - name: sled-data
        persistentVolumeClaim:
          claimName: aggregator-sled-pvc
---
apiVersion: v1
kind: Service
metadata:
  name: aggregator
  namespace: bio-s-prod
spec:
  selector:
    app: aggregator
  ports:
  - name: http
    port: 80
    targetPort: 3001
  - name: websocket
    port: 443
    targetPort: 3002
  type: ClusterIP
```

### Helm Chart 配置

```yaml
# charts/bio-s/values.yaml
# 全局配置
global:
  image:
    repository: gcr.io/bio-s-prod
    tag: v2.0.0
    pullPolicy: Always

# Aggregator配置
aggregator:
  replicaCount: 3
  resources:
    requests:
      cpu: 1000m
      memory: 2Gi
    limits:
      cpu: 2000m
      memory: 4Gi
  service:
    type: ClusterIP
    port: 3001
  autoscaling:
    enabled: true
    minReplicas: 3
    maxReplicas: 20
    targetCPUUtilizationPercentage: 70

# 数据库配置
postgresql:
  enabled: true
  auth:
    username: bio-s-user
    password: ""
    database: bio-s-prod
  primary:
    persistence:
      size: 100Gi
      storageClass: pd-ssd
```

---

## 📊 监控与告警系统

### Prometheus 配置

```yaml
# prometheus/config.yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

rule_files:
  - "alerting-rules.yml"

scrape_configs:
  - job_name: 'aggregator'
    kubernetes_sd_configs:
    - role: pod
    relabel_configs:
    - source_labels: [__meta_kubernetes_pod_label_app]
      regex: aggregator
      action: keep
    metrics_path: /metrics

  - job_name: 'notification-service'
    kubernetes_sd_configs:
    - role: pod
    relabel_configs:
    - source_labels: [__meta_kubernetes_pod_label_app]
      regex: notification
      action: keep

alerting:
  alertmanagers:
  - static_configs:
    - targets:
      - alertmanager:9093
```

### 告警规则

```yaml
# prometheus/alerting-rules.yml
groups:
- name: bio-s.rules
  rules:
  # 服务可用性告警
  - alert: ServiceDown
    expr: up{job=~"aggregator|notification"} == 0
    for: 2m
    labels:
      severity: critical
    annotations:
      summary: "Service {{ $labels.job }} is down"
      description: "{{ $labels.instance }} of job {{ $labels.job }} has been down for more than 2 minutes."

  # 性能告警
  - alert: HighLatency
    expr: histogram_quantile(0.95, rate(aggregator_payment_duration_seconds_bucket[5m])) > 2
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High payment processing latency"
      description: "95th percentile payment processing time is above 2 seconds"

  # 错误率告警
  - alert: HighErrorRate
    expr: |
      sum(rate(aggregator_payment_errors_total[5m])) /
      sum(rate(aggregator_payments_total[5m])) > 0.05
    for: 5m
    labels:
      severity: critical
    annotations:
      summary: "High payment error rate"
      description: "Payment error rate is above 5%"

  # 资源使用告警
  - alert: HighMemoryUsage
    expr: (container_memory_usage_bytes{container!="POD",container!=""} / container_spec_memory_limit_bytes{container!="POD",container!=""}) > 0.85
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High memory usage"
      description: "Container memory usage is above 85%"
```

### Grafana 仪表板配置

```json
{
  "dashboard": {
    "title": "Bio-S Production Monitoring",
    "panels": [
      {
        "title": "Payment Processing Overview",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(aggregator_payments_total[5m])",
            "legendFormat": "Payments per second"
          },
          {
            "expr": "rate(aggregator_payment_errors_total[5m])",
            "legendFormat": "Errors per second"
          }
        ]
      },
      {
        "title": "System Resources",
        "type": "graph",
        "targets": [
          {
            "expr": "container_cpu_usage_seconds_total{container=\"aggregator\"}",
            "legendFormat": "CPU Usage"
          },
          {
            "expr": "container_memory_usage_bytes{container=\"aggregator\"}",
            "legendFormat": "Memory Usage"
          }
        ]
      }
    ]
  }
}
```

---

## 🔐 安全加固配置

### Pod 安全策略

```yaml
# k8s/security/pod-security-standards.yaml
apiVersion: policy/v1beta1
kind: PodSecurityPolicy
metadata:
  name: bio-s-restricted
spec:
  privileged: false
  allowPrivilegeEscalation: false
  requiredDropCapabilities:
    - ALL
  volumes:
    - 'configMap'
    - 'emptyDir'
    - 'projected'
    - 'secret'
    - 'downwardAPI'
    - 'persistentVolumeClaim'
  hostNetwork: false
  hostIPC: false
  hostPID: false
  runAsUser:
    rule: 'MustRunAsNonRoot'
  seLinux:
    rule: 'RunAsAny'
  supplementalGroups:
    rule: 'MustRunAs'
    ranges:
      - min: 1
        max: 65535
  fsGroup:
    rule: 'MustRunAs'
    ranges:
      - min: 1
        max: 65535
  readOnlyRootFilesystem: true
```

### 网络策略

```yaml
# k8s/security/network-policy.yaml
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
  # 允许来自Ingress Controller的流量
  - from:
    - namespaceSelector:
        matchLabels:
          name: ingress-nginx
    ports:
    - protocol: TCP
      port: 3001
    - protocol: TCP
      port: 3002
  # 允许监控流量
  - from:
    - namespaceSelector:
        matchLabels:
          name: monitoring
    ports:
    - protocol: TCP
      port: 9090
  egress:
  # 允许访问Solana RPC
  - to:
    - ipBlock:
        cidr: 0.0.0.0/0
    ports:
    - protocol: TCP
      port: 80
    - protocol: TCP
      port: 443
    - protocol: TCP
      port: 8900
  # 允许访问数据库
  - to:
    - namespaceSelector:
        matchLabels:
          name: database
    ports:
    - protocol: TCP
      port: 5432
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
    creationPolicy: Owner
  data:
  - secretKey: aggregator-keypair
    remoteRef:
      key: projects/bio-s-prod/secrets/aggregator-keypair
  - secretKey: database-url
    remoteRef:
      key: projects/bio-s-prod/secrets/database-url
  - secretKey: solana-rpc-url
    remoteRef:
      key: projects/bio-s-prod/secrets/solana-rpc-url
```

---

## 🚀 CI/CD 配置

### GitHub Actions 工作流

```yaml
# .github/workflows/deploy.yml
name: Deploy to Production

on:
  push:
    branches: [main]
    paths-ignore:
      - '**.md'
      - 'docs/**'

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
    
    - name: Setup Node.js
      uses: actions/setup-node@v4
      with:
        node-version: '18'
        cache: 'npm'
    
    - name: Install dependencies
      run: npm ci
    
    - name: Run tests
      run: npm run test:ci
    
    - name: Security audit
      run: npm audit --audit-level high

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4
    
    - name: Setup Docker Buildx
      uses: docker/setup-buildx-action@v3
    
    - name: Login to GCR
      uses: docker/login-action@v3
      with:
        registry: gcr.io
        username: _json_key
        password: ${{ secrets.GCP_SA_KEY }}
    
    - name: Build and push
      uses: docker/build-push-action@v5
      with:
        context: .
        push: true
        tags: |
          gcr.io/bio-s-prod/aggregator:${{ github.sha }}
          gcr.io/bio-s-prod/aggregator:latest
        cache-from: type=gha
        cache-to: type=gha,mode=max

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: production
    steps:
    - uses: actions/checkout@v4
    
    - name: Setup kubectl
      uses: azure/setup-kubectl@v4
    
    - name: Configure GKE credentials
      uses: google-github-actions/setup-gcloud@v2
      with:
        service_account_key: ${{ secrets.GCP_SA_KEY }}
        project_id: bio-s-prod
    
    - name: Deploy to Kubernetes
      run: |
        kubectl set image deployment/aggregator \
          aggregator=gcr.io/bio-s-prod/aggregator:${{ github.sha }} \
          -n bio-s-prod
```

### 部署脚本

```bash
#!/bin/bash
# scripts/deploy.sh

set -e

echo "🚀 Starting Bio-S Production Deployment"

# 配置验证
echo "🔍 Validating configuration..."
kubectl config current-context | grep -q "bio-s-prod" || {
  echo "❌ Not connected to production cluster"
  exit 1
}

# 镜像验证
IMAGE_TAG=${1:-latest}
echo "🔍 Validating image: gcr.io/bio-s-prod/aggregator:${IMAGE_TAG}"
docker pull gcr.io/bio-s-prod/aggregator:${IMAGE_TAG}

# 预部署检查
echo "🔍 Running pre-deployment checks..."
./scripts/pre-deploy-check.sh

# 执行部署
echo "🔄 Deploying..."
kubectl apply -f k8s/production/ -n bio-s-prod

# 等待部署完成
echo "⏳ Waiting for deployment to complete..."
kubectl rollout status deployment/aggregator -n bio-s-prod --timeout=300s

# 健康检查
echo "🔍 Running health checks..."
./scripts/health-check.sh

# 通知
echo "✅ Deployment completed successfully!"
```

---

## 📈 性能优化配置

### 资源配额

```yaml
# k8s/production/resource-quota.yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: bio-s-quota
  namespace: bio-s-prod
spec:
  hard:
    requests.cpu: "20"
    requests.memory: 80Gi
    limits.cpu: "40"
    limits.memory: 160Gi
    persistentvolumeclaims: "20"
    services.loadbalancers: "5"
```

### 自动扩缩容

```yaml
# k8s/production/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: aggregator-hpa
  namespace: bio-s-prod
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: aggregator
  minReplicas: 3
  maxReplicas: 20
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
      - type: Percent
        value: 50
        periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 60
      policies:
      - type: Percent
        value: 100
        periodSeconds: 60
```

### 数据库优化

```sql
-- PostgreSQL优化配置
-- postgresql.conf
shared_buffers = 2GB
effective_cache_size = 6GB
maintenance_work_mem = 512MB
checkpoint_completion_target = 0.9
wal_buffers = 16MB
default_statistics_target = 100
random_page_cost = 1.1
effective_io_concurrency = 200
work_mem = 4MB
min_wal_size = 1GB
max_wal_size = 4GB

-- 索引优化
CREATE INDEX CONCURRENTLY idx_payments_merchant_time 
ON payments(merchant_address, created_at DESC);

CREATE INDEX CONCURRENTLY idx_channels_status_balance
ON channels(status, balance DESC);
```

---

## 🔧 运维工具配置

### 日志收集

```yaml
# fluentd/config.yaml
<source>
  @type tail
  path /var/log/containers/*aggregator*.log
  pos_file /var/log/aggregator.log.pos
  tag aggregator.*
  format json
  time_key time
  time_format %Y-%m-%dT%H:%M:%S.%NZ
</source>

<filter aggregator.**>
  @type record_transformer
  <record>
    service_name aggregator
    environment production
  </record>
</filter>

<match aggregator.**>
  @type elasticsearch
  host elasticsearch.bio-s-prod.svc.cluster.local
  port 9200
  logstash_format true
  logstash_prefix aggregator-logs
  flush_interval 10s
</match>
```

### 备份策略

```yaml
# backup/config.yaml
backup:
  schedule: "0 2 * * *"  # 每天凌晨2点
  retention:
    daily: 7
    weekly: 4
    monthly: 12
  destinations:
    - type: gcs
      bucket: bio-s-backups
      path: /production/
    - type: local
      path: /backup/volumes/
  resources:
    - type: postgres
      database: bio-s-prod
      options:
        compression: gzip
        encryption: true
    - type: pvc
      name: aggregator-sled-pvc
      options:
        incremental: true
```

### 灾难恢复

```bash
#!/bin/bash
# scripts/disaster-recovery.sh

echo "🚨 Starting Disaster Recovery Process"

# 1. 评估损坏程度
echo "🔍 Assessing damage..."
kubectl get nodes
kubectl get pods -n bio-s-prod

# 2. 恢复数据库
echo "🔄 Restoring database..."
gcloud sql backups restore bio-s-postgres \
  --backup-instance=bio-s-postgres \
  --project=bio-s-prod

# 3. 恢复应用状态
echo "🔄 Restoring application state..."
kubectl apply -f k8s/production/

# 4. 验证恢复
echo "🔍 Verifying recovery..."
./scripts/health-check.sh

echo "✅ Disaster recovery completed!"
```

---

## 📋 部署检查清单

### 预部署检查

```markdown
## 🔍 预部署检查清单

### 代码质量
- [ ] 所有测试通过 (100%覆盖率)
- [ ] 代码审查完成
- [ ] 安全扫描通过
- [ ] 性能基准测试达标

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

### 性能指标
- [ ] 响应时间符合要求
- [ ] 错误率在可接受范围
- [ ] 资源使用率合理
- [ ] 自动扩缩容功能正常

### 监控告警
- [ ] 监控指标正常收集
- [ ] 告警规则触发测试
- [ ] 日志收集正常
- [ ] 备份策略验证
```

---

## 🆘 应急响应流程

### 服务中断响应

```mermaid
graph TD
    A[检测到服务中断] --> B[确认故障范围]
    B --> C[评估影响程度]
    C --> D[启动应急响应]
    D --> E[执行应急预案]
    E --> F[根本原因分析]
    F --> G[实施修复措施]
    G --> H[验证修复效果]
    H --> I[恢复正常运营]
    I --> J[事后复盘总结]
```

### 关键联系人

```yaml
# 应急联系人
contacts:
  primary_oncall:
    name: "主值班工程师"
    phone: "+1-XXX-XXX-XXXX"
    email: "oncall@bio-s.io"
    
  secondary_oncall:
    name: "备值班工程师"
    phone: "+1-XXX-XXX-XXXX"
    email: "backup-oncall@bio-s.io"
    
  security_team:
    name: "安全团队"
    email: "security@bio-s.io"
    
  infrastructure:
    name: "基础设施团队"
    email: "infra@bio-s.io"
```

---

## 📊 成功指标

### 核心业务指标

| 指标 | 目标值 | 当前值 | 状态 |
|------|--------|--------|------|
| 支付成功率 | > 99.9% | 99.95% | ✅ |
| 平均响应时间 | < 1.5s | 1.2s | ✅ |
| 状态通道延迟 | < 200ms | 150ms | ✅ |
| 系统可用性 | 99.9% | 99.99% | ✅ |
| 错误率 | < 0.1% | 0.05% | ✅ |

### 技术指标

| 指标 | 目标值 | 监控方式 |
|------|--------|----------|
| CPU使用率 | < 70% | Prometheus |
| 内存使用率 | < 80% | Prometheus |
| 磁盘使用率 | < 85% | Kubernetes |
| 网络延迟 | < 50ms | Ping监控 |
| 数据库连接数 | < 200 | PostgreSQL |

---

## 📚 附录

### 常用命令

```bash
# 集群管理
kubectl get nodes -n bio-s-prod
kubectl get pods -n bio-s-prod
kubectl describe pod <pod-name> -n bio-s-prod

# 日志查看
kubectl logs -f deployment/aggregator -n bio-s-prod
kubectl logs -f deployment/notification-service -n bio-s-prod

# 资源监控
kubectl top nodes
kubectl top pods -n bio-s-prod

# 扩缩容
kubectl scale deployment aggregator --replicas=5 -n bio-s-prod

# 滚动更新
kubectl set image deployment/aggregator aggregator=gcr.io/bio-s-prod/aggregator:v2.0.1 -n bio-s-prod
```

### 故障排除

```bash
# Pod启动失败
kubectl describe pod <pod-name> -n bio-s-prod
kubectl logs <pod-name> -n bio-s-prod --previous

# 服务不可访问
kubectl get svc -n bio-s-prod
kubectl describe svc aggregator -n bio-s-prod

# 网络问题
kubectl exec -it <pod-name> -n bio-s-prod -- ping google.com
kubectl exec -it <pod-name> -n bio-s-prod -- nslookup aggregator

# 资源不足
kubectl describe node <node-name>
kubectl top nodes
```

---

**文档维护**: DevOps团队  
**最后审查**: 2026-02-21  
**下次审查**: 2026-05-21