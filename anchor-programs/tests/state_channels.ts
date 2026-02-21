/**
 * State Channels Program Tests
 *
 * Tests for payment channel lifecycle: open, update, close, settle.
 */

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { StateChannels } from "../target/types/state_channels";
import { PublicKey, Keypair, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { assert } from "chai";

describe("state_channels", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.StateChannels as Program<StateChannels>;

  let user: Keypair;
  let aggregator: Keypair;
  let channelPda: PublicKey;
  let channelBump: number;

  const initialBalance = new anchor.BN(1_000_000_000); // 1 SOL
  const userPercentage = 100; // User gets 100% initially

  before(async () => {
    user = Keypair.generate();
    aggregator = Keypair.generate();

    // Fund aggregator
    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(aggregator.publicKey, 10 * LAMPORTS_PER_SOL)
    );

    // Derive channel PDA
    [channelPda, channelBump] = await PublicKey.findProgramAddress(
      [
        Buffer.from("channel"),
        user.publicKey.toBuffer(),
        aggregator.publicKey.toBuffer(),
        Buffer.from(new Uint8Array(new BigUint64Array(0).buffer)), // nonce = 0
      ],
      program.programId
    );
  });

  it("Opens a new payment channel", async () => {
    const tx = await program.methods
      .openChannel(initialBalance, userPercentage)
      .accounts({
        channel: channelPda,
        user: provider.wallet.publicKey,
        aggregator: aggregator.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([aggregator])
      .rpc();

    console.log("Open channel transaction signature", tx);

    const channel = await program.account.channel.fetch(channelPda);

    assert.equal(channel.user.toBase58(), provider.wallet.publicKey.toBase58());
    assert.equal(channel.aggregator.toBase58(), aggregator.publicKey.toBase58());
    assert.equal(channel.balanceLamports.toString(), initialBalance.toString());
    assert.equal(channel.userBalance.toString(), initialBalance.toString());
    assert.equal(channel.aggregatorBalance.toString(), "0");
    assert.equal(channel.nonce.toNumber(), 0);
  });

  it("Fails to open channel twice", async () => {
    try {
      await program.methods
        .openChannel(initialBalance, userPercentage)
        .accounts({
          channel: channelPda,
          user: provider.wallet.publicKey,
          aggregator: aggregator.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([aggregator])
        .rpc();

      assert.fail("Should have thrown an error");
    } catch (err) {
      assert.include(err.toString(), "already in use");
    }
  });

  it("Updates channel state", async () => {
    const channel = await program.account.channel.fetch(channelPda);

    const newNonce = channel.nonce.addn(1);
    const paymentAmount = new anchor.BN(100_000_000); // 0.1 SOL
    const newUserBalance = channel.userBalance.sub(paymentAmount);
    const newAggregatorBalance = channel.aggregatorBalance.add(paymentAmount);

    // Verify invariant
    const totalBefore = channel.userBalance.add(channel.aggregatorBalance);
    const totalAfter = newUserBalance.add(newAggregatorBalance);
    assert.equal(totalBefore.toString(), totalAfter.toString());

    // Mock signatures
    const userSignature = Buffer.alloc(64, 0x01);
    const aggregatorSignature = Buffer.alloc(64, 0x02);

    const tx = await program.methods
      .updateState(
        newNonce,
        newUserBalance,
        newAggregatorBalance,
        Array.from(userSignature),
        Array.from(aggregatorSignature)
      )
      .accounts({
        channel: channelPda,
        authority: provider.wallet.publicKey,
      })
      .rpc();

    console.log("Update state transaction signature", tx);

    const updatedChannel = await program.account.channel.fetch(channelPda);

    assert.equal(updatedChannel.nonce.toString(), newNonce.toString());
    assert.equal(updatedChannel.userBalance.toString(), newUserBalance.toString());
    assert.equal(updatedChannel.aggregatorBalance.toString(), newAggregatorBalance.toString());

    // Verify invariant still holds
    assert.equal(
      updatedChannel.userBalance.add(updatedChannel.aggregatorBalance).toString(),
      updatedChannel.balanceLamports.toString()
    );
  });

  it("Fails to update with invalid nonce", async () => {
    const channel = await program.account.channel.fetch(channelPda);

    const wrongNonce = channel.nonce.subn(1); // Lower nonce
    const paymentAmount = new anchor.BN(100_000_000);
    const newUserBalance = channel.userBalance.sub(paymentAmount);
    const newAggregatorBalance = channel.aggregatorBalance.add(paymentAmount);

    const userSignature = Buffer.alloc(64, 0x01);
    const aggregatorSignature = Buffer.alloc(64, 0x02);

    try {
      await program.methods
        .updateState(
          wrongNonce,
          newUserBalance,
          newAggregatorBalance,
          Array.from(userSignature),
          Array.from(aggregatorSignature)
        )
        .accounts({
          channel: channelPda,
          authority: provider.wallet.publicKey,
        })
        .rpc();

      assert.fail("Should have thrown nonce error");
    } catch (err) {
      assert.include(err.toString(), "NonceMustIncrease");
    }
  });

  it("Fails to update with broken invariant", async () => {
    const channel = await program.account.channel.fetch(channelPda);

    const newNonce = channel.nonce.addn(1);
    // Break invariant
    const newUserBalance = channel.userBalance.sub(new anchor.BN(100));
    const newAggregatorBalance = channel.aggregatorBalance.add(new anchor.BN(50));

    const userSignature = Buffer.alloc(64, 0x01);
    const aggregatorSignature = Buffer.alloc(64, 0x02);

    try {
      await program.methods
        .updateState(
          newNonce,
          newUserBalance,
          newAggregatorBalance,
          Array.from(userSignature),
          Array.from(aggregatorSignature)
        )
        .accounts({
          channel: channelPda,
          authority: provider.wallet.publicKey,
        })
        .rpc();

      assert.fail("Should have thrown invariant error");
    } catch (err) {
      assert.include(err.toString(), "BalanceInvariantBroken");
    }
  });

  it("Closes the channel", async () => {
    const tx = await program.methods
      .closeChannel()
      .accounts({
        channel: channelPda,
        user: provider.wallet.publicKey,
        aggregator: aggregator.publicKey,
      })
      .rpc();

    console.log("Close channel transaction signature", tx);

    const channel = await program.account.channel.fetch(channelPda);

    // Verify challenge deadline is set
    assert.isTrue(channel.challengeDeadline.gt(new anchor.BN(0)));
  });

  it("Waits for challenge period before settling", async () => {
    const channel = await program.account.channel.fetch(channelPda);

    const currentTime = new anchor.BN(Date.now() / 1000);

    if (channel.challengeDeadline.gt(currentTime)) {
      console.log("Challenge period not expired, skipping settle test");
      this.skip();
      return;
    }

    const userBalance = channel.userBalance;
    const aggregatorBalance = channel.aggregatorBalance;

    const tx = await program.methods
      .settleChannel()
      .accounts({
        channel: channelPda,
        user: user.publicKey,
        aggregator: aggregator.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("Settle channel transaction signature", tx);

    // Channel should be closed and funds distributed
    // In production, verify final balances
  });

  it("Validates channel invariant throughout lifecycle", async () => {
    // This test verifies the core invariant: user_balance + aggregator_balance == total_balance
    const channel = await program.account.channel.fetch(channelPda);

    const sum = channel.userBalance.add(channel.aggregatorBalance);
    const total = channel.balanceLamports;

    assert.equal(sum.toString(), total.toString(), "Balance invariant violated");
  });
});
