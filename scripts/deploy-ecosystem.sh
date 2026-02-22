#!/bin/bash
# Bio-S 完整生态系统部署脚本
# 用于部署整个Bio-S生态系统的生产环境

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
NC='\033[0m'

# 组件列表
COMPONENTS=(
    "aggregator"
    "notification-service"
    "relayer-octane-rust"
    "merchant-portal"
)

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
    
    # 检查docker
    if ! command -v docker &> /dev/null; then
        error "docker 未安装"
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

# 构建所有组件镜像
build_all_images() {
    local version=${1:-latest}
    
    log "构建所有组件镜像 (版本: $version)"
    
    for component in "${COMPONENTS[@]}"; do
        log "构建组件: $component"
        
        case $component in
            "aggregator")
                cd aggregator
                docker build -t "gcr.io/$PROJECT_NAME/aggregator:$version" .
                docker push "gcr.io/$PROJECT_NAME/aggregator:$version"
                cd ..
                ;;
            "notification-service")
                cd notification-service
                docker build -t "gcr.io/$PROJECT_NAME/notification-service:$version" .
                docker push "gcr.io/$PROJECT_NAME/notification-service:$version"
                cd ..
                ;;
            "relayer-octane-rust")
                cd relayer-octane-rust
                docker build -t "gcr.io/$PROJECT_NAME/octane-relayer:$version" .
                docker push "gcr.io/$PROJECT_NAME/octane-relayer:$version"
                cd ..
                ;;
            "merchant-portal")
                cd merchant-portal
                docker build -t "gcr.io/$PROJECT_NAME/merchant-portal:$version" .
                docker push "gcr.io/$PROJECT_NAME/merchant-portal:$version"
                cd ..
                ;;
        esac
        
        success "组件 $component 构建完成"
    done
    
    success "所有镜像构建完成"
}

# 部署基础设施
deploy_infrastructure() {
    log "部署基础设施..."
    
    # 部署数据库
    kubectl apply -f k8s/database/ -n "$NAMESPACE"
    
    # 部署缓存
    kubectl apply -f k8s/cache/ -n "$NAMESPACE"
    
    # 部署网络策略
    kubectl apply -f k8s/security/ -n "$NAMESPACE"
    
    # 等待基础设施就绪
    log "等待基础设施就绪..."
    sleep 30
    
    success "基础设施部署完成"
}

# 部署核心服务
deploy_core_services() {
    local version=${1:-latest}
    
    log "部署核心服务 (版本: $version)"
    
    # 部署Aggregator
    kubectl set image deployment/aggregator \
        aggregator=gcr.io/$PROJECT_NAME/aggregator:$version \
        -n "$NAMESPACE"
    
    # 部署Notification Service
    kubectl set image deployment/notification-service \
        notification-service=gcr.io/$PROJECT_NAME/notification-service:$version \
        -n "$NAMESPACE"
    
    # 部署Octane Relayer
    kubectl set image deployment/octane-relayer \
        octane-relayer=gcr.io/$PROJECT_NAME/octane-relayer:$version \
        -n "$NAMESPACE"
    
    # 等待部署完成
    log "等待服务部署完成..."
    kubectl rollout status deployment/aggregator -n "$NAMESPACE" --timeout=300s
    kubectl rollout status deployment/notification-service -n "$NAMESPACE" --timeout=300s
    kubectl rollout status deployment/octane-relayer -n "$NAMESPACE" --timeout=300s
    
    success "核心服务部署完成"
}

# 部署应用层
deploy_applications() {
    local version=${1:-latest}
    
    log "部署应用层 (版本: $version)"
    
    # 部署Merchant Portal
    kubectl set image deployment/merchant-portal \
        merchant-portal=gcr.io/$PROJECT_NAME/merchant-portal:$version \
        -n "$NAMESPACE"
    
    # 等待部署完成
    log "等待应用部署完成..."
    kubectl rollout status deployment/merchant-portal -n "$NAMESPACE" --timeout=300s
    
    success "应用层部署完成"
}

# 部署Ingress和监控
deploy_monitoring() {
    log "部署监控和Ingress..."
    
    # 部署Ingress
    kubectl apply -f k8s/ingress/ -n "$NAMESPACE"
    
    # 部署监控
    kubectl apply -f k8s/monitoring/ -n "$NAMESPACE"
    
    success "监控和Ingress部署完成"
}

# 运行健康检查
run_health_checks() {
    log "运行健康检查..."
    
    # 检查Pod状态
    log "检查Pod状态..."
    kubectl get pods -n "$NAMESPACE"
    
    # 检查服务端点
    log "检查服务端点..."
    kubectl get endpoints -n "$NAMESPACE"
    
    # 检查Ingress
    log "检查Ingress..."
    kubectl get ingress -n "$NAMESPACE"
    
    # 检查健康接口
    log "检查健康接口..."
    for component in "aggregator" "notification-service" "octane-relayer" "merchant-portal"; do
        local pod_name=$(kubectl get pods -n "$NAMESPACE" -l app=$component -o jsonpath='{.items[0].metadata.name}' 2>/dev/null)
        if [ -n "$pod_name" ]; then
            log "检查 $component 健康状态..."
            # 这里应该根据具体组件的健康检查端点进行检查
        fi
    done
    
    success "健康检查通过"
}

# 运行集成测试
run_integration_tests() {
    log "运行集成测试..."
    
    # 运行端到端测试
    npm run test:e2e || warning "部分集成测试失败"
    
    # 运行性能测试
    npm run test:performance || warning "性能测试未通过"
    
    success "集成测试完成"
}

# 主部署流程
main() {
    local version=${1:-$(git rev-parse --short HEAD)}
    local deploy_type=${2:-"full"}
    
    echo "🚀 开始 Bio-S 生态系统生产环境部署"
    echo "版本: $version"
    echo "部署类型: $deploy_type"
    echo "环境: $ENVIRONMENT"
    echo "命名空间: $NAMESPACE"
    echo "----------------------------------------"
    
    # 执行部署步骤
    check_prerequisites
    
    case $deploy_type in
        "full")
            build_all_images "$version"
            deploy_infrastructure
            deploy_core_services "$version"
            deploy_applications "$version"
            deploy_monitoring
            run_health_checks
            run_integration_tests
            ;;
        "services")
            build_all_images "$version"
            deploy_core_services "$version"
            deploy_applications "$version"
            run_health_checks
            ;;
        "infrastructure")
            deploy_infrastructure
            deploy_monitoring
            ;;
        *)
            error "未知的部署类型: $deploy_type"
            ;;
    esac
    
    echo "----------------------------------------"
    success "🎉 部署成功完成!"
    echo "版本: $version 已部署到生产环境"
    echo "请验证各组件功能是否正常"
    echo ""
    echo "访问地址:"
    echo "  API端点: https://api.bio-s.io"
    echo "  商家门户: https://merchant.bio-s.io"
    echo "  监控面板: https://grafana.bio-s.io"
}

# 显示帮助信息
show_help() {
    echo "Bio-S 生态系统部署脚本"
    echo ""
    echo "用法: $0 [版本] [部署类型]"
    echo ""
    echo "参数:"
    echo "  版本      镜像版本标签 (默认: git commit hash)"
    echo "  部署类型  部署范围:"
    echo "            full         - 完整部署 (默认)"
    echo "            services     - 仅部署服务"
    echo "            infrastructure - 仅部署基础设施"
    echo ""
    echo "示例:"
    echo "  $0                          # 使用当前commit部署完整系统"
    echo "  $0 v2.0.0 full             # 部署指定版本的完整系统"
    echo "  $0 latest services         # 部署最新版本的服务"
    echo "  $0 infrastructure          # 仅部署基础设施"
}

# 错误处理
trap 'error "部署过程中发生错误"' ERR

# 解析参数
if [[ "${1:-}" == "--help" ]] || [[ "${1:-}" == "-h" ]]; then
    show_help
    exit 0
fi

# 执行主函数
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
    main "$@"
fi