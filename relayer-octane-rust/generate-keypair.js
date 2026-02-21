const { Keypair } = require('@solana/web3.js');

const keypair = Keypair.generate();
console.log('Public Key:', keypair.publicKey.toBase58());
console.log('Secret Key (Base64):', Buffer.from(keypair.secretKey).toString('base64'));
