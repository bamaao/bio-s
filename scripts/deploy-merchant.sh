#!/bin/bash
# Bio-S 商家端部署脚本

set -euo pipefail

COMPONENT="merchant-portal"
VERSION=${1:-$(git rev-parse --short HEAD)}
PROJECT_NAME="bio-s"
NAMESPACE="bio-s-prod"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1"
}

# 检查环境
check_environment() {
    log "检查部署环境..."
    
    if ! command -v kubectl &> /dev/null; then
        echo "❌ kubectl 未安装"
        exit 1
    fi
    
    if ! command -v docker &> /dev/null; then
        echo "❌ docker 未安装"
        exit 1
    fi
    
    # 检查Kubernetes上下文
    current_context=$(kubectl config current-context)
    if [[ "$current_context" != *"prod"* ]]; then
        echo "⚠️  当前不是生产环境上下文: $current_context"
        read -p "确认继续部署? (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            exit 1
        fi
    fi
}

# 构建镜像
build_image() {
    log "构建 $COMPONENT 镜像 (版本: $VERSION)"
    
    cd $COMPONENT
    
    # 构建Docker镜像
    docker build -t "gcr.io/$PROJECT_NAME/$COMPONENT:$VERSION" .
    
    # 推送镜像
    docker push "gcr.io/$PROJECT_NAME/$COMPONENT:$VERSION"
    
    cd ..
    log "✅ 镜像构建完成"
}

# 部署应用
deploy_application() {
    log "部署 $COMPONENT 应用"
    
    # 更新部署
    kubectl set image deployment/$COMPONENT \
        $COMPONENT=gcr.io/$PROJECT_NAME/$COMPONENT:$VERSION \
        -n $NAMESPACE
    
    # 等待部署完成
    log "等待部署完成..."
    kubectl rollout status deployment/$COMPONENT -n $NAMESPACE --timeout=300s
    
    log "✅ 应用部署完成"
}

# 运行健康检查
health_check() {
    log "运行健康检查..."
    
    # 检查Pod状态
    kubectl get pods -n $NAMESPACE -l app=$COMPONENT
    
    # 检查服务端点
    if ! kubectl get endpoints $COMPONENT -n $NAMESPACE &> /dev/null; then
        echo "❌ 服务端点不可用"
        exit 1
    fi
    
    # 检查健康接口 (如果存在)
    local pod_name=$(kubectl get pods -n $NAMESPACE -l app=$COMPONENT -o jsonpath='{.items[0].metadata.name}' 2>/dev/null)
    if [ -n "$pod_name" ]; then
        if kubectl exec -it "$pod_name" -n $NAMESPACE -- curl -f http://localhost:3000/api/health &> /dev/null; then
            log "✅ 健康检查通过"
        else
            echo "⚠️  健康检查失败，但Pod正在运行"
        fi
    fi
}

# 主函数
main() {
    echo "🚀 开始部署 Bio-S 商家端"
    echo "版本: $VERSION"
    echo "组件: $COMPONENT"
    echo "命名空间: $NAMESPACE"
    echo "----------------------------------------"
    
    check_environment
    build_image
    deploy_application
    health_check
    
    echo "----------------------------------------"
    echo "✅ 部署成功完成!"
    echo "商家端已部署到生产环境"
    echo "访问地址: https://merchant.bio-s.io"
}

# 执行
main "$@"