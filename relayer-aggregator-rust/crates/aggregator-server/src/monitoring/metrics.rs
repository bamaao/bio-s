// Prometheus metrics for aggregator-server
// TODO: Implement metrics collection

use std::sync::atomic::{AtomicU64, Ordering};

pub struct Metrics {
    pub requests_total: AtomicU64,
    pub active_channels: AtomicU64,
    pub payments_processed: AtomicU64,
}

impl Metrics {
    pub fn new() -> Self {
        Self {
            requests_total: AtomicU64::new(0),
            active_channels: AtomicU64::new(0),
            payments_processed: AtomicU64::new(0),
        }
    }

    pub fn increment_requests(&self) {
        self.requests_total.fetch_add(1, Ordering::Relaxed);
    }

    pub fn increment_payments(&self) {
        self.payments_processed.fetch_add(1, Ordering::Relaxed);
    }
}

impl Default for Metrics {
    fn default() -> Self {
        Self::new()
    }
}
