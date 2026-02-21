use aggregator_core::channel::{Channel, ChannelManager};
use aggregator_core::crypto::{Secp256r1Signer, Secp256r1Verifier};
use aggregator_core::storage::MemoryStorage;
use aggregator_core::api::StateUpdateRequest;
use criterion::{black_box, criterion_group, criterion_main, Criterion, BenchmarkId};
use solana_sdk::pubkey::Pubkey;
use std::sync::Arc;

fn bench_channel_creation(c: &mut Criterion) {
    c.bench_function("channel_creation", |b| {
        b.iter(|| {
            let user = Pubkey::new_unique();
            let aggregator = Pubkey::new_unique();
            Channel::new(black_box(user), black_box(aggregator), 1_000_000, 86400)
        })
    });
}

fn bench_channel_state_update(c: &mut Criterion) {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let mut channel = Channel::new(user, aggregator, 1_000_000, 86400);

    c.bench_function("channel_state_update", |b| {
        b.iter(|| {
            let _ = channel.apply_update(
                black_box(900_000),
                black_box(100_000),
                black_box(None),
                black_box(channel.nonce + 1),
                black_box(chrono::Utc::now().timestamp()),
            );
        })
    });
}

fn bench_signature_verification(c: &mut Criterion) {
    let signer = Secp256r1Signer::new();
    let pubkey = signer.pubkey();
    let message = b"test message for benchmarking";
    let signature = signer.sign(message).unwrap();

    c.bench_function("secp256r1_verify", |b| {
        b.iter(|| {
            Secp256r1Verifier::verify(
                black_box(&pubkey),
                black_box(message),
                black_box(&signature),
            )
        })
    });
}

fn bench_signature_signing(c: &mut Criterion) {
    let signer = Secp256r1Signer::new();
    let message = b"test message for benchmarking";

    c.bench_function("secp256r1_sign", |b| {
        b.iter(|| signer.sign(black_box(message)))
    });
}

fn bench_der_to_rs_conversion(c: &mut Criterion) {
    // Sample DER signature
    let der_b64 = "MEQCIECZ7FxCZwPgL1vQqUGsVKqCjYL2h3M7GpzHKLTYXMGLAiAUjK1OFJXKWjMZnFFpC4k0QKnLHzVdN5YG1ZKhGwBg==";

    c.bench_function("der_to_rs_conversion", |b| {
        b.iter(|| convert_base64_der_to_rs(black_box(der_b64)))
    });
}

fn bench_channel_throughput(c: &mut Criterion) {
    let mut group = c.benchmark_group("throughput");

    for size in [100, 1000, 10000].iter() {
        group.bench_with_input(BenchmarkId::from_parameter(size), size, |b, &size| {
            let user = Pubkey::new_unique();
            let aggregator = Pubkey::new_unique();
            let mut channel = Channel::new(user, aggregator, 1_000_000 * size as u64, 86400);

            b.iter(|| {
                for _ in 0..size {
                    let _ = channel.apply_update(
                        channel.user_balance - 1000,
                        channel.aggregator_balance + 1000,
                        None,
                        channel.nonce + 1,
                        chrono::Utc::now().timestamp(),
                    );
                }
            })
        });
    }

    group.finish();
}

fn bench_balance_invariant_check(c: &mut Criterion) {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let channel = Channel::new(user, aggregator, 1_000_000, 86400);

    c.bench_function("verify_invariant", |b| {
        b.iter(|| black_box(channel).verify_invariant())
    });
}

criterion_group!(
    benches,
    bench_channel_creation,
    bench_channel_state_update,
    bench_signature_verification,
    bench_signature_signing,
    bench_der_to_rs_conversion,
    bench_channel_throughput,
    bench_balance_invariant_check
);

criterion_main!(benches);

use aggregator_core::crypto::sig_converter::convert_base64_der_to_rs;
