# Notification Service Production Dockerfile
FROM rust:1.75-alpine AS builder

WORKDIR /app

# 安装构建依赖
RUN apk add --no-cache musl-dev

# 复制源代码
COPY . .

# 构建release版本
RUN cargo build --release --bin notification-service

# 生产阶段
FROM alpine:latest

# 安装运行时依赖
RUN apk --no-cache add ca-certificates

WORKDIR /root/

# 复制二进制文件
COPY --from=builder /app/target/release/notification-service .

# 创建非root用户
RUN addgroup -g 1001 -S app && \
    adduser -S app -u 1001 -G app

# 切换用户
USER app

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
  CMD ./notification-service --health-check || exit 1

# 暴露端口
EXPOSE 3003

# 启动命令
CMD ["./notification-service"]