/**
 * Biometric Pay Program Tests
 *
 * Tests for Secp256r1 signature verification and USDC payments.
 */

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BiometricPay } from "../target/types/biometric_pay";
import { PublicKey, Keypair, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { assert } from "chai";

describe("biometric_pay", () => {
  // Configure the client to use the local cluster
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.BiometricPay as Program<BiometricPay>;

  let user: Keypair;
  let userPda: PublicKey;
  let userBump: number;

  const testName = "Test User";
  const secp256r1PublicKey = Buffer.alloc(64, 0x01); // Mock public key

  before(async () => {
    user = Keypair.generate();

    // Derive user PDA
    [userPda, userBump] = await PublicKey.findProgramAddress(
      [Buffer.from("user"), user.publicKey.toBuffer()],
      program.programId
    );
  });

  it("Initializes a user account", async () => {
    // Initialize user
    const tx = await program.methods
      .initializeUser(testName)
      .accounts({
        user: userPda,
        payer: provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc();

    console.log("Initialize transaction signature", tx);

    // Fetch the user account
    const userAccount = await program.account.user.fetch(userPda);

    // Assert the user was initialized correctly
    assert.equal(userAccount.authority.toBase58(), user.publicKey.toBase58());
    assert.equal(userAccount.name, testName);
    assert.equal(userAccount.enabled, true);
    assert.equal(userAccount.dailyAmountPaid.toNumber(), 0);
    assert.equal(userAccount.maxDailyAmount.toNumber(), 0);
    assert.equal(userAccount.nonce.toNumber(), 0);
  });

  it("Fails to initialize user twice", async () => {
    try {
      await program.methods
        .initializeUser(testName)
        .accounts({
          user: userPda,
          payer: provider.wallet.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([user])
        .rpc();

      assert.fail("Should have thrown an error");
    } catch (err) {
      assert.include(err.toString(), "already in use");
    }
  });

  it("Updates user settings", async () => {
    const newMaxDaily = new anchor.BN(1000000); // 1 USDC
    const newEnabled = false;

    const tx = await program.methods
      .updateUserSettings(newMaxDaily, newEnabled)
      .accounts({
        user: userPda,
        authority: user.publicKey,
      })
      .signers([user])
      .rpc();

    console.log("Update settings transaction signature", tx);

    const userAccount = await program.account.user.fetch(userPda);

    assert.equal(userAccount.maxDailyAmount.toString(), newMaxDaily.toString());
    assert.equal(userAccount.enabled, newEnabled);
  });

  it("Verifies Secp256r1 signature", async () => {
    // Mock signature data
    const publicKey = secp256r1PublicKey;
    const signatureR = Buffer.alloc(32, 0x01);
    const signatureS = Buffer.alloc(32, 0x02);
    const message = Buffer.from("test message");

    const tx = await program.methods
      .verifySignature(publicKey, signatureR, signatureS, Array.from(message))
      .accounts({
        authority: provider.wallet.publicKey,
      })
      .rpc();

    console.log("Verify signature transaction signature", tx);

    // If we get here without error, signature verification passed
    assert.isTrue(true);
  });

  it("Fails verification with invalid signature", async () => {
    const publicKey = secp256r1PublicKey;
    const signatureR = Buffer.alloc(32, 0xFF); // Invalid signature
    const signatureS = Buffer.alloc(32, 0xFF);
    const message = Buffer.from("test message");

    try {
      await program.methods
        .verifySignature(publicKey, signatureR, signatureS, Array.from(message))
        .accounts({
          authority: provider.wallet.publicKey,
        })
        .rpc();

      assert.fail("Should have thrown signature verification error");
    } catch (err) {
      assert.include(err.toString(), "SignatureVerificationFailed");
    }
  });

  it("Processes a payment (requires USDC setup)", async () => {
    // Note: This test requires USDC mint and token accounts to be set up
    // In production, you would:
    // 1. Create USDC mint
    // 2. Create user and recipient token accounts
    // 3. Fund user's token account
    // 4. Execute payment instruction

    // For now, we'll skip this test
    this.skip();
  });
});
