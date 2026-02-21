/**
 * Jest Setup File
 *
 * Global test configuration and mocks.
 */

// Mock react-native-biometrics
jest.mock('react-native-biometrics', () => ({
  default: jest.fn(() => ({
    isSensorAvailable: jest.fn(() => Promise.resolve(true)),
    biometricKeysExist: jest.fn(() => Promise.resolve(true)),
    createSignature: jest.fn(() => Promise.resolve(true)),
    simplePrompt: jest.fn(() => Promise.resolve(true)),
    deleteBiometricKey: jest.fn(() => Promise.resolve(true)),
  })),
}));

// Mock @solana-mobile packages
jest.mock('@solana-mobile/mobile-wallet-adapter-protocol', () => ({
  MobileWalletAdapter: {},
  SessionProposer: jest.fn().mockImplementation(() => ({
    propose: jest.fn(),
  })),
}));

jest.mock('@solana-mobile/mobile-wallet-adapter-protocol-web3js', () => ({
  SolanaMobileWalletAdapterWeb3JS: {},
}));

// Mock @solana/web3.js globally to prevent ES module issues
jest.mock('@solana/web3.js', () => ({
  PublicKey: class PublicKey {
    constructor(key) {
      this._key = key;
    }
    toBase58() { return this._key; }
    toString() { return this._key; }
  },
  Connection: class Connection {},
  Keypair: {
    generate: () => ({
      publicKey: { toBase58: () => 'mock-public-key' },
      secretKey: new Uint8Array(64),
    }),
  },
  Transaction: class Transaction {
    constructor() { this.instructions = []; }
    add(instruction) { this.instructions.push(instruction); return this; }
  },
  SystemProgram: {
    transfer: jest.fn(),
  },
  LAMPORTS_PER_SOL: 1000000000,
}));

// Mock react-native-ble-plx
jest.mock('react-native-ble-plx', () => ({
  BleManager: jest.fn(),
}));

// Mock WatermelonDB
jest.mock('@nozbe/watermelondb', () => ({
  Database: jest.fn(),
  Model: jest.fn(),
  Q: jest.fn(),
}));

// Mock @react-navigation
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    reset: jest.fn(),
  }),
  useRoute: () => ({
    params: {},
  }),
}));

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: jest.fn(),
}));

// Mock @tanstack/react-query
jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
  useMutation: jest.fn(),
  useQueryClient: jest.fn(),
  QueryClient: jest.fn(),
}));

// Mock expo-crypto
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: {
    SHA256: 'SHA256',
    SHA512: 'SHA512',
  },
  CryptoFormat: {
    HEX: 'hex',
    BASE64: 'base64',
  },
  getRandomBytesAsync: jest.fn((length) => {
    return Promise.resolve(
      Array.from({ length }, () => Math.floor(Math.random() * 256))
    );
  }),
  digest: jest.fn((algorithm, data) => {
    return Promise.resolve(
      Array.from({ length: 32 }, () => Math.floor(Math.random() * 256))
    );
  }),
  encrypt: jest.fn(),
  decrypt: jest.fn(),
}));

// Global test utilities
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;

// Mock crypto for WebAuthn
global.crypto = {
  getRandomValues: jest.fn((arr) => {
    return arr.map(() => Math.floor(Math.random() * 256));
  }),
  subtle: {
    digest: jest.fn(),
  },
};

// Suppress console logs during tests
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};
