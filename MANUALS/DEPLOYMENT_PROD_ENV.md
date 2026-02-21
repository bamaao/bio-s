# 🏭 生产环境部署指南
# Production Environment Deployment Guide

## 🎯 适用于：DevOps工程师、SRE

---

## 目录

1. [部署前检查](#部署前检查)
2. [智能合约部署](#智能合约部署)
3. [基础设施部署](#基础设施部署)
4. [服务部署](#服务部署)
5. [安全加固](#安全加固)
6. [监控配置](#监控配置)
7. [性能优化](#性能优化)
8. [上线检查](#上线检查)

---

## 部署前检查

### 安全审计清单

```
代码审计:
□ 第三方安全审计报告
□ 智能合约审计通过
□ 无已知高危漏洞
□ Rust 代码审计通过

配置审计:
□ 密钥管理方案确认
□ 访问控制配置完成
□ 安全策略已设置
□ 应急响应流程建立

性能测试:
□ 压力测试完成 (10,000 TPS)
□ 长时间稳定性测试 (72 小时)
□ 内存泄漏测试通过
□ 故障恢复测试通过
```

---

## 智能合约部署

### 1. 主网部署准备

```bash
# 1. 切换到主网配置
cd anchor-programs
anchor environments use mainnet

# 2. 更新 Anchor.toml
cat > Anchor.toml << EOF
[provider.cluster]
url = "https://api.mainnet-beta.solana.com"

[programs.mainnet]
state_channels = "STATE_CH1nProgram111111111111111111111111111"

[registry]
url = "https://anchor.projectserum.com"

[features]
EOF
```

---

### 2. 构建和部署

```bash
# 1. 构建 Release 版本
anchor build --verifiable

# 2. 获取主网 SOL (生产环境)
# ⚠️ 需要真实 SOL，不是测试网 SOL
solana balance

# 如果余额不足，从交易所购买或转账

# 3. 部署到主网
anchor deploy state_channels \
  --provider.cluster mainnet \
  --program-name state_channels

# 输出示例:
# Deploying cluster: https://api.mainnet-beta.solana.com
# Program Id: STATE_CH1nProgram111111111111111111111111111

# 4. 验证部署
solana program show STATE_CH1nProgram111111111111111111111111111

# 5. 保存 Program ID
echo "STATE_CHANNEL_PROGRAM_ID=STATE_CH1nProgram111111111111111111111111111" >> .env.production
```

---

### 3. 验证合约

```bash
# 1. 运行测试套件
anchor test state_channels

# 2. 验证关键功能
anchor test state_channels --test.test_open_channel
anchor test state_channels --test.test_payment_flow
anchor test state_channels --test.test_challenge_period

# 3. 检查程序大小
solana program show STATE_CH1nProgram111111111111111111111111111

# 程序大小应 < 200KB (BPF 程序限制)
```

---

## 基础设施部署

### 1. Kubernetes 集群准备

```bash
# 1. 创建 GKE 集群 (Google Cloud)
gcloud container clusters create-auto bio-pay-prod \
  --region us-central1 \
  --num-nodes 3 \
  --machine-type e2-standard-4 \
  --disk-type pd-standard-100

# 2. 获取集群凭据
gcloud container clusters get-credentials bio-pay-prod \
  --region us-central1

# 3. 验证连接
kubectl get nodes
```

---

### 2. 数据库部署

#### PostgreSQL

```yaml
# k8s/postgres-statefulset.yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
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
          value: bio_pay_prod
        - name: POSTGRES_USER
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: username
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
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
      volumes:
      - name: postgres-data
        persistentVolumeClaim:
          claimName: postgres-pvc
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: postgres-pvc
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 100Gi
  storageClassName: pd-ssd
```

```bash
# 部署
kubectl apply -f k8s/postgres-statefulset.yaml

# 创建数据库和用户
kubectl exec -it postgres-0 -- psql -U postgres
CREATE DATABASE bio_pay_prod;
CREATE USER bio_pay WITH PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE bio_pay_prod TO bio_pay;
```

---

### 3. Redis 缓存部署

```yaml
# k8s/redis-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: redis
spec:
  replicas: 1
  selector:
    matchLabels:
      app: redis
  template:
    spec:
      containers:
      - name: redis
        image: redis:7-alpine
        command:
        - redis-server
        - "/etc/redis/redis.conf"
        - "--appendonly"
        - "--maxmemory"
        - "2gb"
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
        emptyDir: {}
---
apiVersion: v1
kind: Service
metadata:
  name: redis
spec:
  selector:
    app: redis
  ports:
  - port: 6379
    targetPort: 6379
```

```bash
# 部署
kubectl apply -f k8s/redis-deployment.yaml
```

---

## 服务部署

### 1. Aggregator 部署

```yaml
# k8s/aggregator-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: aggregator
spec:
  replicas: 3  # 生产环境推荐 3 个副本
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: aggregator
      tier: backend
  template:
    metadata:
      labels:
        app: aggregator
        tier: backend
    spec:
      containers:
      - name: aggregator
        image: bio-pay/aggregator:v2.0.0
        env:
        - name: SOLANA_RPC_URL
          value: "https://api.mainnet-beta.solana.com"
        - name: STATE_CHANNEL_PROGRAM_ID
          value: "STATE_CH1nProgram111111111111111111111111111"
        - name: AGGREGATOR_KEYPAIR
          valueFrom:
            secretKeyRef:
              name: aggregator-secrets
              key: keypair
        - name: DATABASE_URL
          value: "postgresql://bio_pay:secure_password@postgres:5432/bio_pay_prod"
        - name: REDIS_URL
          value: "redis://redis:6379"
        - name: RUST_LOG
          value: "info,tokio::macros=info"
        ports:
        - containerPort: 3001
          name: http
        - containerPort: 3002
          name: websocket
        resources:
          requests:
            memory: "4Gi"
            cpu: "2000m"
          limits:
            memory: "8Gi"
            cpu: "4000m"
        livenessProbe:
          httpGet:
            path: /health
            port: 3001
          initialDelaySeconds: 30
          periodSeconds: 10
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /ready
            port: 3001
          initialDelaySeconds: 10
          periodSeconds: 5
          timeoutSeconds: 3
          failureThreshold: 3
        volumeMounts:
        - name: sled-data
          mountPath: /data/sled
      volumes:
      - name: sled-data
        persistentVolumeClaim:
          claimName: aggregator-pvc
---
apiVersion: v1
kind: Service
metadata:
  name: aggregator
spec:
  selector:
    app: aggregator
    tier: backend
  ports:
  - name: http
    port: 3001
    targetPort: 3001
  - name: websocket
    port: 3002
    targetPort: 3002
  type: LoadBalancer
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: aggregator-pvc
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 200Gi
  storageClassName: pd-ssd
```

```bash
# 创建密钥
kubectl create secret generic aggregator-secrets \
  --from-literal=keypair='$(cat aggregator-keypair-prod.json | base64)'

# 部署
kubectl apply -f k8s/aggregator-deployment.yaml

# 验证部署
kubectl get pods -l app=aggregator
kubectl logs -f deployment/aggregator
```

---

### 2. 通知服务部署

```yaml
# k8s/notification-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: notification
spec:
  replicas: 2
  selector:
    matchLabels:
      app: notification
  template:
    spec:
      containers:
      - name: notification
        image: bio-pay/notification:v2.0.0
        env:
        - name: AGGREGATOR_WS_URL
          value: "ws://aggregator:3002"
        - name: SOLANA_RPC_URL
          value: "https://api.mainnet-beta.solana.com"
        ports:
        - containerPort: 3003
        resources:
          requests:
            memory: "512Mi"
            cpu: "250m"
          limits:
            memory: "1Gi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /health
            port: 3003
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /ready
            port: 3003
          initialDelaySeconds: 10
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: notification
spec:
  selector:
    app: notification
  ports:
  - port: 3003
    targetPort: 3003
  type: ClusterIP
```

```bash
# 部署
kubectl apply -f k8s/notification-deployment.yaml
```

---

### 3. Ingress 配置

```yaml
# k8s/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: bio-pay-ingress
  annotations:
    cert-manager.io/cluster-issuer: "letsencrypt-prod"
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "10m"
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - api.bio-pay.io
    secretName: bio-pay-tls
  rules:
  - host: api.bio-pay.io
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
```

```bash
# 部署
kubectl apply -f k8s/ingress.yaml

# 验证 SSL 证书
kubectl get certificate bio-pay-tls
```

---

## 安全加固

### 1. 网络策略

```yaml
# k8s/network-policy.yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: bio-pay-network-policy
spec:
  podSelector: {}
  policyTypes:
  - Ingress
  - Egress
  ingress:
  - from:
    - namespaceSelector:
        matchLabels:
          name: ingress-nginx
    ports:
    - protocol: TCP
      port: 8080
    - protocol: TCP
      port: 443
  egress:
  - to:
    - namespaceSelector:
        matchLabels:
          name: kube-system
    ports:
    - protocol: TCP
      port: 53
  - to:
    - namespaceSelector:
        matchLabels:
          name: database
    ports:
    - protocol: TCP
      port: 5432
  - to:
    - namespaceSelector:
        matchLabels:
          name: cache
    ports:
    - protocol: TCP
      port: 6379
  - to:
    - podSelector:
        matchLabels:
          app: solana-rpc
    ports:
    - protocol: TCP
      port: 8900
```

```bash
# 应用网络策略
kubectl apply -f k8s/network-policy.yaml
```

---

### 2. Pod 安全策略

```yaml
# k8s/pod-security-policy.yaml
apiVersion: v1
kind: Pod
metadata:
  name: aggregator-secure
spec:
  containers:
  - name: aggregator
    securityContext:
      runAsNonRoot: true
      runAsUser: 1000
      fsGroup: 1000
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: false
      capabilities:
        drop:
        - ALL
        add:
        - NET_BIND_SERVICE
        - CHOWN
        - SETGID
        - SETUID
```

---

### 3. 密钥管理

```bash
# 使用 Kubernetes Secrets
kubectl create secret generic aggregator-secrets \
  --from-file=aggregator-keypair.json \
  --from-literal=database-url="postgresql://..."

# 启用 RBAC
kubectl create serviceaccount bio-pay-sa
kubectl create clusterrolebinding bio-pay-admin \
  --clusterrole=admin \
  --serviceaccount=bio-pay-sa

# 使用 External Secrets Operator
# 1. 安装 External Secrets Operator
kubectl apply -f https://github.com/external-secrets/external-secrets/

# 2. 创建 Secret Store
kubectl apply -f - <<EOF
apiVersion: external-secrets.io/v1beta1
kind: SecretStore
metadata:
  name: aws-secrets-manager
spec:
  provider:
    aws:
      service: SecretsManager
      region: us-central1
      auth:
        jwt:
          serviceAccountRef:
            name: external-secrets-sa
EOF

# 3. 创建 External Secret
kubectl apply -f - <<EOF
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: aggregator-keypair
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: aws-secrets-manager
  target:
    name: aggregator-keypair
    creationPolicy: Owner
  data:
  - secretKey: keypair.json
    remoteRef:
      key: prod/aggregator-keypair
EOF
```

---

## 监控配置

### 1. Prometheus 部署

```yaml
# k8s/prometheus-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: prometheus
spec:
  replicas: 1
  selector:
    matchLabels:
      app: prometheus
  template:
    spec:
      containers:
      - name: prometheus
        image: prom/prometheus:v2.45.0
        args:
        - '--config.file=/etc/prometheus/prometheus.yml'
        - '--storage.tsdb.path=/prometheus/'
        - '--web.console.lifespan=30d'
        - '--web.enable-lifecycle'
        ports:
        - containerPort: 9090
        volumeMounts:
        - name: config-volume
          mountPath: /etc/prometheus
        - name: storage-volume
          mountPath: /prometheus/
      volumes:
      - name: config-volume
        configMap:
          name: prometheus-config
      - name: storage-volume
        persistentVolumeClaim:
          claimName: prometheus-pvc
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: prometheus-config
data:
  prometheus.yml: |
    global:
      scrape_interval: 15s
      evaluation_interval: 15s

    scrape_configs:
    - job_name: 'aggregator'
      kubernetes_sd_configs:
      - role: pod
      relabel_configs:
      - source_labels: [__meta_kubernetes_pod_label_app]
        regex: '(.*)'
        target_label: app
        action: keep
      - source_labels: [__meta_kubernetes_pod_name]
        regex: '(.*)'
        target_label: pod
        action: replace
        replacement: '$1'
      - source_labels: [__meta_kubernetes_pod_node_name]
        regex: '(.*)'
        target_label: node
        action: replace
        replacement: '$1'
```

---

### 2. Grafana 部署

```yaml
# k8s/grafana-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: grafana
spec:
  replicas: 1
  selector:
    matchLabels:
      app: grafana
  template:
    spec:
      containers:
      - name: grafana
        image: grafana/grafana:10.0.0
        env:
        - name: GF_SECURITY_ADMIN_PASSWORD
          valueFrom:
            secretKeyRef:
              name: grafana-secrets
              key: admin-password
        ports:
        - containerPort: 3000
        volumeMounts:
        - name: grafana-storage
          mountPath: /var/lib/grafana
      volumes:
      - name: grafana-storage
        persistentVolumeClaim:
          claimName: grafana-pvc
---
apiVersion: v1
kind: Service
metadata:
  name: grafana
spec:
  selector:
    app: grafana
  ports:
  - port: 3000
    targetPort: 3000
  type: LoadBalancer
```

---

### 3. AlertManager 部署

```yaml
# k8s/alertmanager-config.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: alertmanager-config
data:
  alertmanager.yml: |
    global:
      resolve_timeout: 5m
      slack_api_url: 'https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK'

    route:
      group_by: ['alertname', 'cluster', 'service']
      group_wait: 10s
      group_interval: 10s
      repeat_interval: 12h
      receiver: 'default'
      routes:
        - match:
            severity: critical
          receiver: 'pagerduty'
        - match:
            severity: warning
          receiver: 'slack'
        - match:
            severity: info
          receiver: 'email'

    receivers:
    - name: 'pagerduty'
      pagerduty_configs:
      - service_key: 'YOUR_PAGERDUTY_KEY'

    - name: 'slack'
      slack_configs:
      - api_url: 'https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK'
      channel: '#alerts'

    - name: 'email'
      email_configs:
      - to: 'oncall@bio-pay.io'
```

---

## 性能优化

### 1. HPA (Horizontal Pod Autoscaler)

```yaml
# k8s/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: aggregator-hpa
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
```

---

### 2. VPA (Vertical Pod Autoscaler)

```yaml
# k8s/vpa.yaml
apiVersion: autoscaling.k8s.io/v1
kind: VerticalPodAutoscaler
metadata:
  name: aggregator-vpa
spec:
  targetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: aggregator
  updatePolicy:
    updateMode: "Auto"
    minReplicas: 3
  resourcePolicy:
    containerPolicies:
    - containerName: aggregator
      minAllowed:
        cpu: "1000m"
        memory: "2Gi"
      maxAllowed:
        cpu: "8000m"
        memory: "16Gi"
      controlledResources:
      - name: cpu
        controlledValues: ["1000m", "2000m", "4000m", "8000m"]
      - name: memory
        controlledValues: ["2Gi", "4Gi", "8Gi", "16Gi"]
```

---

## 上线检查

### 1. 健康检查

```bash
#!/bin/bash
# health-check.sh

echo "🔍 Performing Health Checks..."

# 1. 检查 Pod 状态
echo "Checking Pod health..."
kubectl get pods
echo ""

# 2. 检查服务端点
echo "Checking service endpoints..."
curl -f http://aggregator:3001/health || exit 1
curl -f http://notification:3003/health || exit 1
echo ""

# 3. 检查数据库连接
echo "Checking database connection..."
kubectl exec -it postgres-0 -- pg_isready -U bio_pay
echo ""

# 4. 检查密钥配置
echo "Checking secrets..."
kubectl get secrets
echo ""

# 5. 检查证书有效期
echo "Checking TLS certificates..."
kubectl get certificate bio-pay-tls -o json | \
  jq '.status.conditions[] | select(.type=="Ready") | .status'
echo ""

# 6. 运行集成测试
echo "Running integration tests..."
./run-integration-tests-prod.sh
echo ""

echo "✅ All health checks passed!"
```

---

### 2. 压力测试

```bash
# 安装 k6
brew install k6

# 创建压力测试脚本
cat > load-test.js << EOF
import http from 'k6/http';
import { check } from 'k6';

export let options = {
  vus: 1000,  # 1000 虚拟用户
  duration: '10m',
};

export default function () {
  const payload = JSON.stringify({
    merchant_address: 'test_merchant',
    amount: 5000000,
    currency: 'USDC',
    reference: 'test_ref',
    aggregator_address: 'test_agg',
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { name: 'PaymentAPI' },
  };

  const res = http.post('http://api.bio-pay.io/v1/payments', payload, params);

  check('Payment successful', (r) => r.status === 200);

  sleep(1);
}
EOF

# 运行压力测试
k6 run load-test.js --out load-test-results.html
```

---

### 3. 灰度测试

```bash
# 1. 模拟 Pod 崩溃
kubectl delete pod aggregator-xyz

# 2. 观察自动恢复
kubectl get pods -w

# 3. 验证服务不受影响
curl http://api.bio-pay.io/v1/health

# 4. 检查自动扩缩容
kubectl get hpa
```

---

### 4. 数据备份测试

```bash
# 1. 测试备份流程
kubectl exec -it aggregator-0 -- /scripts/backup.sh

# 2. 验证备份完整性
ls -lh /data/backups/

# 3. 测试恢复流程
kubectl exec -it postgres-0 -- /scripts/restore-test.sh
```

---

## 监控仪表板

### Grafana 仪表板

#### 系统概览

```bash
# 导入仪表板
kubectl port-forward svc/grafana 3000:3000

# 访问: http://localhost:3000
# 默认用户名: admin
# 默认密码: (查看 secrets)
```

**关键面板**:
- 系统概览
- 支付性能
- 错误率
- 资源使用
- 自定义业务指标

---

### 告警规则

#### P0 告警（立即响应）

```yaml
- alert: ServiceDown
  expr: up{job="aggregator"} == 0
  for: 2m
  labels:
    severity: critical
  annotations:
    summary: "Aggregator service is down"

- alert: HighErrorRate
  expr: |
    sum(rate(aggregator_payment_errors_total[5m])) /
    sum(rate(aggregator_payments_total[5m])) > 0.05
  for: 5m
  labels:
    severity: critical
  annotations:
    summary: "Error rate exceeds 5%"

- alert: DatabaseConnectionFailure
  expr: pg_up{datname="bio_pay_prod"} == 0
  for: 2m
  labels:
    severity: critical
  annotations:
    summary: "Database connection failed"
```

---

## 常见问题

### Q1: 部署后无法连接

```bash
# 检查 Service
kubectl get svc

# 检查 Ingress
kubectl get ingress

# 检查 DNS
nslookup api.bio-pay.io

# 检查防火墙
gcloud compute firewall-rules list
```

---

### Q2: 内存使用过高

```bash
# 查看内存使用
kubectl top pods

# 调整资源限制
kubectl edit deployment aggregator

# 增加内存限制
resources:
  limits:
    memory: 16Gi  # 从 8Gi 增加
```

---

### Q3: 如何回滚？

```bash
# 1. 查看部署历史
kubectl rollout history deployment/aggregator

# 2. 回滚到上一个版本
kubectl rollout undo deployment/aggregator

# 3. 查看回滚状态
kubectl rollout status deployment/aggregator
```

---

## 应急预案

### 服务中断响应流程

```
┌─────────────────────────────────────────────────┐
│  检测到服务中断                                    │
└─────────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────────┐
│  1. 确认故障范围                                  │
│     ├─ 检查监控面板                               │
│     ├─ 查看 PagerDuty 警报                        │
│     └─ 评估影响范围                                │
└─────────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────────┐
│  2. 快速响应                                      │
│     ├─ 拉起 on-call 工程师                         │
│     ├─ 发送全员通知                               │
│     └─ 创建事故工单                               │
└─────────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────────┐
│  3. 执行应急预案                                │
│     ├─ P0: 立即回滚                                  │
│     ├─ P1: 切换备用实例                              │
│     ├─ P2: 扩容容量                                  │
│     └─ P3: 降级非核心功能                            │
└─────────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────────┐
│  4. 根本原因分析                                  │
│     ├─ 收集日志和指标                               │
│     ├─ 分析堆栈跟踪                                 │
│     └─ 识别根本原因                                 │
└─────────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────────┐
│  5. 永久修复                                       │
│     ├─ 修复代码                                     │
│     ├─ 增加测试                                     │
│     ├─ Code Review                                 │
│     └─ 部署修复                                     │
└─────────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────────┐
│  6. 复盘和改进                                     │
│     ├─ 撰写事故报告                                 │
│     ├─ 更新运维流程                                 │
│     ├─ 培训团队                                     │
│     └─ 预防措施实施                                 │
└─────────────────────────────────────────────────┘
```

---

## 📋 生产检查清单

### 部署前

```
□ 安全审计完成
□ 性能测试通过
□ 备份策略配置
□ 监控告警配置
□ 应急预案准备
□ 团队培训完成
```

### 部署时

```
□ 蓝色环境配置
□ SSL 证书配置
□ DNS 配置完成
□ 负载均衡配置
□ 数据库迁移完成
□ 服务启动成功
□ 健康检查通过
```

### 部署后

```
□ 监控正常
□ 告警测试
□ 压力测试通过
□ 备份验证
□ 文档更新
□ 团队培训
□ 24小时稳定运行
```

---

**版本**: 1.0.0
**更新日期**: 2026-02-18
**适用环境**: Mainnet
