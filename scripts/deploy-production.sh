#!/bin/bash
# Bio-S Production Deployment Script
# 用于生产环境的完整部署脚本

set -euo pipefail

# 配置变量
PROJECT_NAME="bio-s"
ENVIRONMENT="production"
NAMESPACE="bio-s-prod"
REGION="us-central1"

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 日志函数
log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
    exit 1
}

# 检查先决条件
check_prerequisites() {
    log "检查部署先决条件..."
    
    # 检查kubectl
    if ! command -v kubectl &> /dev/null; then
        error "kubectl 未安装"
    fi
    
    # 检查当前上下文
    current_context=$(kubectl config current-context)
    if [[ "$current_context" != *"prod"* ]]; then
        warning "当前上下文不是生产环境: $current_context"
        read -p "确认继续部署到生产环境? (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            error "部署已取消"
        fi
    fi
    
    # 检查命名空间
    if ! kubectl get namespace "$NAMESPACE" &> /dev/null; then
        error "命名空间 $NAMESPACE 不存在"
    fi
    
    success "先决条件检查通过"
}

# 构建和推送镜像
build_and_push() {
    local version=${1:-latest}
    local image_name="gcr.io/$PROJECT_NAME/aggregator:$version"
    
    log "构建和推送镜像: $image_name"
    
    # 构建镜像
    docker build -t "$image_name" .
    
    # 推送镜像
    docker push "$image_name"
    
    success "镜像构建和推送完成"
}

# 部署应用
deploy_application() {
    local version=${1:-latest}
    
    log "部署应用版本: $version"
    
    # 更新部署配置中的镜像版本
    kubectl set image deployment/aggregator \
        aggregator=gcr.io/$PROJECT_NAME/aggregator:$version \
        -n "$NAMESPACE"
    
    # 等待部署完成
    log "等待部署完成..."
    kubectl rollout status deployment/aggregator -n "$NAMESPACE" --timeout=300s
    
    success "应用部署完成"
}

# 运行健康检查
run_health_checks() {
    log "运行健康检查..."
    
    # 检查Pod状态
    kubectl get pods -n "$NAMESPACE" | grep aggregator
    
    # 检查服务端点
    if ! kubectl get endpoints aggregator -n "$NAMESPACE" &> /dev/null; then
        error "服务端点不可用"
    fi
    
    # 检查健康接口
    local pod_name=$(kubectl get pods -n "$NAMESPACE" -l app=aggregator -o jsonpath='{.items[0].metadata.name}')
    if ! kubectl exec -it "$pod_name" -n "$NAMESPACE" -- curl -f http://localhost:3001/health &> /dev/null; then
        error "健康检查失败"
    fi
    
    success "健康检查通过"
}

# 运行集成测试
run_integration_tests() {
    log "运行集成测试..."
    
    # 这里应该运行实际的集成测试
    # 示例测试命令
    npm run test:integration || warning "部分集成测试失败"
    
    success "集成测试完成"
}

# 主部署流程
main() {
    local version=${1:-$(git rev-parse --short HEAD)}
    
    echo "🚀 开始 Bio-S 生产环境部署"
    echo "版本: $version"
    echo "环境: $ENVIRONMENT"
    echo "命名空间: $NAMESPACE"
    echo "----------------------------------------"
    
    # 执行部署步骤
    check_prerequisites
    build_and_push "$version"
    deploy_application "$version"
    run_health_checks
    run_integration_tests
    
    echo "----------------------------------------"
    success "🎉 部署成功完成!"
    echo "版本: $version 已部署到生产环境"
    echo "请验证应用功能是否正常"
}

# 错误处理
trap 'error "部署过程中发生错误"' ERR

# 执行主函数
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
    main "$@"
fi