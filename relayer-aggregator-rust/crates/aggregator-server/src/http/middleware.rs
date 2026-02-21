// HTTP middleware for aggregator-server
// TODO: Implement authentication, rate limiting, logging middleware

use axum::{
    extract::Request,
    middleware::Next,
    response::Response,
};

/// Logging middleware
pub async fn logging_middleware(
    req: Request,
    next: Next,
) -> Response {
    // TODO: Implement request logging
    next.run(req).await
}

/// Authentication middleware
pub async fn auth_middleware(
    req: Request,
    next: Next,
) -> Response {
    // TODO: Implement authentication
    next.run(req).await
}
