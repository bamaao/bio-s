# 📱 Bio-S 移动端应用配置及使用手册

## 📋 应用概述

Bio-S 移动端是基于React Native构建的数字钱包应用，支持Solana区块链的生物识别支付、状态通道管理和MWA(Mobile Wallet Adapter)功能。

---

## 🛠️ 开发环境配置

### 系统要求

```
操作系统: macOS 12+ / Windows 10+ / Linux (Ubuntu 20.04+)
Node.js: 18.x LTS
npm: 8.x+
React Native CLI: 12.x+
Android Studio: 2022.1+ (Android开发)
Xcode: 14.x+ (iOS开发)
```

### 环境变量配置

```env
# .env
# 网络配置
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_CLUSTER=mainnet

# 程序ID配置
STATE_CHANNEL_PROGRAM_ID=STATE_CH1nProgram111111111111111111111111111
BIOMETRIC_PAY_PROGRAM_ID=BIO_METRIC111111111111111111111111111

# 代币配置
USDC_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v

# 服务端点
AGGREGATOR_ENDPOINT=wss://api.bio-s.io/ws
NOTIFICATION_ENDPOINT=https://api.bio-s.io/notifications

# 功能开关
ENABLE_BIOMETRIC_AUTH=true
ENABLE_OFFLINE_MODE=true
ENABLE_MWA=true
ENABLE_VOICE_FEEDBACK=true
ENABLE_HAPTIC_FEEDBACK=true

# 开发配置
DEBUG_LOGGING=true
MOCK_DATA=false
```

### Android 开发配置

#### 1. Android Studio 设置

```bash
# 安装Android SDK
sdkmanager "platform-tools" "platforms;android-33" "build-tools;33.0.0"

# 配置环境变量
export ANDROID_HOME=$HOME/Android/Sdk
export PATH=$PATH:$ANDROID_HOME/emulator
export PATH=$PATH:$ANDROID_HOME/tools
export PATH=$PATH:$ANDROID_HOME/tools/bin
export PATH=$PATH:$ANDROID_HOME/platform-tools
```

#### 2. 项目配置文件

```gradle
// android/app/build.gradle
android {
    compileSdkVersion 33
    namespace "com.bio_s.mobile"
    
    defaultConfig {
        applicationId "com.bio_s.mobile"
        minSdkVersion 24
        targetSdkVersion 33
        versionCode 1
        versionName "1.0.0"
        
        // 支持多ABI
        ndk {
            abiFilters "armeabi-v7a", "x86", "x86_64", "arm64-v8a"
        }
    }
    
    signingConfigs {
        release {
            if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {
                storeFile file(MYAPP_UPLOAD_STORE_FILE)
                storePassword MYAPP_UPLOAD_STORE_PASSWORD
                keyAlias MYAPP_UPLOAD_KEY_ALIAS
                keyPassword MYAPP_UPLOAD_KEY_PASSWORD
            }
        }
    }
    
    buildTypes {
        release {
            minifyEnabled true
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
            signingConfig signingConfigs.release
        }
    }
}

dependencies {
    implementation 'com.facebook.react:react-native:+'
    implementation 'androidx.biometric:biometric:1.1.0'
    implementation 'com.google.mlkit:barcode-scanning:17.2.0'
}
```

#### 3. 权限配置

```xml
<!-- android/app/src/main/AndroidManifest.xml -->
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.VIBRATE" />
<uses-permission android:name="android.permission.USE_BIOMETRIC" />
<uses-permission android:name="android.permission.USE_FINGERPRINT" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.WAKE_LOCK" />

<application
    android:name=".MainApplication"
    android:label="@string/app_name"
    android:icon="@mipmap/ic_launcher"
    android:roundIcon="@mipmap/ic_launcher_round"
    android:allowBackup="false"
    android:theme="@style/AppTheme">
    
    <activity
        android:name=".MainActivity"
        android:label="@string/app_name"
        android:configChanges="keyboard|keyboardHidden|orientation|screenLayout|screenSize|smallestScreenSize|uiMode"
        android:launchMode="singleTask"
        android:windowSoftInputMode="adjustResize"
        android:exported="true">
        <intent-filter>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent-filter>
    </activity>
</application>
```

### iOS 开发配置

#### 1. Xcode 设置

```ruby
# ios/Podfile
platform :ios, '14.0'

target 'BioS' do
  config = use_native_modules!
  
  use_react_native!(
    :path => config[:reactNativePath],
    :hermes_enabled => true
  )
  
  # 生物识别权限
  permissions_path = '../node_modules/react-native-permissions/ios'
  pod 'Permission-Camera', :path => "#{permissions_path}/Camera"
  pod 'Permission-FaceID', :path => "#{permissions_path}/FaceID"
  pod 'Permission-Bluetooth', :path => "#{permissions_path}/Bluetooth"
  
  # 条码扫描
  pod 'MTBBarcodeScanner'
  
  # 触觉反馈
  pod 'React-RCTVibration', :path => '../node_modules/react-native/Libraries/Vibration'
  
  post_install do |installer|
    react_native_post_install(installer)
    
    # 修复构建设置
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '14.0'
        config.build_settings['EXCLUDED_ARCHS[sdk=iphonesimulator*]'] = 'arm64'
      end
    end
  end
end
```

#### 2. Info.plist 配置

```xml
<!-- ios/BioS/Info.plist -->
<key>NSCameraUsageDescription</key>
<string>需要相机权限来扫描支付二维码</string>

<key>NSFaceIDUsageDescription</key>
<string>需要Face ID权限来进行生物识别认证</string>

<key>NSBluetoothAlwaysUsageDescription</key>
<string>需要蓝牙权限来连接硬件钱包</string>

<key>UIBackgroundModes</key>
<array>
    <string>remote-notification</string>
    <string>bluetooth-central</string>
</array>

<key>ITSAppUsesNonExemptEncryption</key>
<false/>
```

---

## 📱 应用架构配置

### 项目结构

```
mobile-app/
├── src/
│   ├── components/          # 可复用组件
│   │   ├── ActionButtons.tsx
│   │   ├── BalanceCard.tsx
│   │   ├── BiometricPrompt.tsx
│   │   ├── ChannelCard.tsx
│   │   ├── ChannelStatusBanner.tsx
│   │   └── TransactionList.tsx
│   ├── navigation/          # 导航配置
│   │   └── AppNavigator.tsx
│   ├── screens/             # 页面组件
│   │   ├── HomeScreen.tsx
│   │   ├── ScanScreen.tsx
│   │   ├── ChannelsScreen.tsx
│   │   ├── SettingsScreen.tsx
│   │   ├── MWAAuthorizationScreen.tsx
│   │   └── MWASigningScreen.tsx
│   ├── services/            # 业务服务
│   │   ├── aggregator/      # 聚合器服务
│   │   ├── channels/        # 状态通道服务
│   │   ├── mwa/            # MWA服务
│   │   ├── payments/        # 支付服务
│   │   └── wallet/          # 钱包服务
│   ├── store/               # 状态管理
│   │   └── useStore.ts
│   └── utils/               # 工具函数
│       └── helpers.ts
├── android/                 # Android原生代码
├── ios/                     # iOS原生代码
├── App.tsx                  # 应用入口
└── package.json
```

### 核心服务配置

#### 1. 钱包服务

```typescript
// src/services/wallet/WalletService.ts
import { Keypair, PublicKey } from '@solana/web3.js'
import { WalletStore } from '@/store/useStore'

export class WalletService {
  private static instance: WalletService
  private walletStore: WalletStore

  private constructor() {
    this.walletStore = useStore.getState().wallet
  }

  static getInstance(): WalletService {
    if (!WalletService.instance) {
      WalletService.instance = new WalletService()
    }
    return WalletService.instance
  }

  async initializeWallet(mnemonic?: string): Promise<Keypair> {
    let keypair: Keypair
    
    if (mnemonic) {
      // 从助记词恢复
      keypair = Keypair.fromSeed(this.mnemonicToSeed(mnemonic))
    } else {
      // 生成新钱包
      keypair = Keypair.generate()
    }

    // 保存到本地存储
    await this.saveWallet(keypair)
    
    // 更新状态
    this.walletStore.setWallet({
      publicKey: keypair.publicKey.toString(),
      secretKey: Array.from(keypair.secretKey)
    })

    return keypair
  }

  async enableBiometricAuth(): Promise<boolean> {
    try {
      const biometryType = await BiometricSensor.isSensorAvailable()
      
      if (biometryType === BiometryType.Biometrics) {
        await BiometricSensor.simplePrompt({
          promptMessage: '验证身份以访问钱包'
        })
        return true
      }
      return false
    } catch (error) {
      console.error('生物识别认证失败:', error)
      return false
    }
  }
}
```

#### 2. 支付服务

```typescript
// src/services/payments/PaymentService.ts
import { PublicKey, Transaction } from '@solana/web3.js'
import { BigNumber } from 'bignumber.js'

export class PaymentService {
  async createPaymentRequest(
    merchantAddress: string,
    amount: BigNumber,
    currency: string = 'USDC'
  ): Promise<PaymentRequest> {
    const paymentId = this.generatePaymentId()
    
    return {
      id: paymentId,
      merchant: merchantAddress,
      amount: amount.toString(),
      currency,
      timestamp: Date.now(),
      status: 'pending'
    }
  }

  async processPayment(paymentRequest: PaymentRequest): Promise<PaymentResult> {
    try {
      // 验证余额
      const hasSufficientBalance = await this.checkBalance(paymentRequest.amount)
      if (!hasSufficientBalance) {
        throw new Error('余额不足')
      }

      // 构建交易
      const transaction = await this.buildPaymentTransaction(paymentRequest)
      
      // 签名交易
      const signedTransaction = await this.signTransaction(transaction)
      
      // 广播交易
      const signature = await this.broadcastTransaction(signedTransaction)
      
      return {
        success: true,
        signature,
        paymentId: paymentRequest.id
      }
    } catch (error) {
      return {
        success: false,
        error: error.message,
        paymentId: paymentRequest.id
      }
    }
  }
}
```

#### 3. MWA服务

```typescript
// src/services/mwa/MWAServer.tsx
import { SolanaMobileWalletAdapter } from '@solana-mobile/mobile-wallet-adapter-protocol'

export class MWAServer {
  private adapter: SolanaMobileWalletAdapter
  private authorizationRequests: Map<string, AuthorizationRequest>
  private signingRequests: Map<string, SigningRequest>

  constructor(config: MWAConfig) {
    this.adapter = new SolanaMobileWalletAdapter(config)
    this.authorizationRequests = new Map()
    this.signingRequests = new Map()
  }

  async handleAuthorizationRequest(
    request: AuthorizationRequest
  ): Promise<AuthorizationResponse> {
    // 存储请求
    this.authorizationRequests.set(request.id, request)
    
    // 触发UI事件
    this.emit('authorization_request', request)
    
    // 等待用户响应
    const response = await this.waitForAuthorizationResponse(request.id)
    
    return response
  }

  async handleSignTransactions(
    transactions: Transaction[],
    request: SigningRequest
  ): Promise<Signatures> {
    // 验证交易
    await this.validateTransactions(transactions)
    
    // 触发UI事件
    this.emit('signing_request', { transactions, request })
    
    // 等待用户签名
    const signatures = await this.waitForSignatures(request.id)
    
    return signatures
  }
}
```

---

## 🎨 UI组件配置

### 主题配置

```typescript
// src/theme/index.ts
export const theme = {
  colors: {
    primary: '#6366f1',
    secondary: '#8b5cf6',
    accent: '#06b6d4',
    success: '#10b981',
    warning: '#f59e0b',
    error: '#ef4444',
    background: '#0f172a',
    card: '#1e293b',
    text: '#f1f5f9',
    border: '#334155'
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32
  },
  borderRadius: {
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16
  },
  fontSize: {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
    xl: 20
  }
}
```

### 动画配置

```typescript
// src/components/BioPulse.tsx
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withRepeat, 
  withTiming 
} from 'react-native-reanimated'

export function BioPulse() {
  const scale = useSharedValue(1)
  const opacity = useSharedValue(0.5)

  useEffect(() => {
    scale.value = withRepeat(
      withTiming(1.5, { duration: 2000 }),
      -1,
      true
    )
    
    opacity.value = withRepeat(
      withTiming(0.2, { duration: 2000 }),
      -1,
      true
    )
  }, [])

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value
  }))

  return (
    <Animated.View 
      style={[styles.pulse, animatedStyle]} 
    />
  )
}
```

---

## 🔧 构建和部署

### Android 构建配置

```bash
#!/bin/bash
# build-android.sh

# 清理构建缓存
cd android
./gradlew clean

# 构建Release版本
./gradlew assembleRelease

# 签名APK
jarsigner -verbose -sigalg SHA1withRSA -digestalg SHA1 \
  -keystore ../bio-s-release-key.keystore \
  app/build/outputs/apk/release/app-release-unsigned.apk \
  bio-s-key

# 优化APK
zipalign -v 4 app/build/outputs/apk/release/app-release-unsigned.apk \
  app/build/outputs/apk/release/bio-s-mobile.apk

echo "✅ Android APK构建完成: app/build/outputs/apk/release/bio-s-mobile.apk"
```

### iOS 构建配置

```bash
#!/bin/bash
# build-ios.sh

# 安装依赖
cd ios
pod install

# 构建Archive
xcodebuild -workspace BioS.xcworkspace \
  -scheme BioS \
  -configuration Release \
  -archivePath build/BioS.xcarchive \
  archive

# 导出IPA
xcodebuild -exportArchive \
  -archivePath build/BioS.xcarchive \
  -exportPath build \
  -exportOptionsPlist ExportOptions.plist

echo "✅ iOS IPA构建完成: build/BioS.ipa"
```

### 测试配置

```javascript
// jest.config.js
module.exports = {
  preset: 'react-native',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!(@react-native|react-native|@solana-mobile)/)'
  ],
  moduleNameMapping: {
    '^@/(.*)$': '<rootDir>/src/$1'
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.test.{ts,tsx}',
    '!src/**/*.d.ts'
  ]
}
```

---

## 📱 使用手册

### 1. 钱包设置

#### 首次启动
1. 下载并安装Bio-S移动应用
2. 同意隐私政策和使用条款
3. 选择"创建新钱包"或"导入现有钱包"
4. 设置生物识别认证(PIN码/指纹/Face ID)
5. 备份助记词(重要!)

#### 钱包导入
```typescript
// 导入助记词
const mnemonic = "your twelve word mnemonic phrase here"
await walletService.initializeWallet(mnemonic)
```

### 2. 支付功能

#### 扫码支付
1. 在主页下拉显示付款码
2. 或点击"扫描"按钮
3. 对准商家QR码扫描
4. 确认支付金额和商户信息
5. 使用生物识别确认支付

#### 金额未定义支付
1. 选择"金额未定义支付"
2. 生成可充值的支付链接
3. 分享给他人进行充值
4. 实时查看余额变化

### 3. 状态通道管理

#### 查看通道状态
1. 点击底部"通道"标签
2. 查看所有活跃通道
3. 监控通道余额和状态
4. 查看交易历史记录

#### 强制清算
1. 在通道详情页面
2. 点击"强制清算"按钮
3. 确认清算操作
4. 等待链上确认

### 4. MWA功能

#### 授权外部应用
1. 当外部应用请求授权时
2. 查看应用信息和请求权限
3. 选择要授权的账户
4. 使用生物识别确认授权

#### 交易签名
1. 外部应用发起交易签名请求
2. 详细查看交易内容
3. 确认交易详情无误
4. 生物识别签名确认

### 5. 设置和安全

#### 安全设置
1. 启用/禁用生物识别
2. 设置交易密码
3. 配置通知偏好
4. 管理网络连接

#### 数据备份
1. 定期备份钱包数据
2. 导出交易历史
3. 同步到云端存储
4. 恢复钱包数据

---

## 🛠️ 故障排除

### 常见问题

#### 1. 无法连接到网络
```bash
# 检查网络连接
ping api.mainnet-beta.solana.com

# 检查RPC端点配置
console.log(process.env.SOLANA_RPC_URL)
```

#### 2. 生物识别认证失败
```typescript
// 检查生物识别权限
const biometryType = await BiometricSensor.isSensorAvailable()
console.log('支持的生物识别类型:', biometryType)

// 重新注册生物识别
await BiometricSensor.enrollBiometric()
```

#### 3. 支付失败
```typescript
// 检查余额
const balance = await walletService.getBalance()
console.log('当前余额:', balance.toString())

// 检查交易状态
const txStatus = await solanaConnection.getSignatureStatus(signature)
console.log('交易状态:', txStatus)
```

### 调试工具

```typescript
// 启用调试模式
const DEBUG = process.env.DEBUG_LOGGING === 'true'

// 日志记录
export const logger = {
  info: (message: string, data?: any) => {
    if (DEBUG) console.log(`[INFO] ${message}`, data)
  },
  error: (message: string, error?: any) => {
    console.error(`[ERROR] ${message}`, error)
  },
  warn: (message: string, data?: any) => {
    if (DEBUG) console.warn(`[WARN] ${message}`, data)
  }
}
```

---

## 📊 性能优化

### 内存管理
```typescript
// 组件卸载时清理资源
useEffect(() => {
  return () => {
    // 清理订阅
    unsubscribe()
    // 清理定时器
    clearInterval(timerId)
    // 清理WebSocket连接
    wsConnection.close()
  }
}, [])
```

### 网络优化
```typescript
// 实现请求缓存
const cache = new Map<string, any>()

async function cachedRequest<T>(key: string, request: () => Promise<T>): Promise<T> {
  if (cache.has(key)) {
    return cache.get(key)
  }
  
  const result = await request()
  cache.set(key, result)
  setTimeout(() => cache.delete(key), 5 * 60 * 1000) // 5分钟过期
  
  return result
}
```

### 渲染优化
```typescript
// 使用React.memo优化组件
const OptimizedComponent = React.memo(({ data }) => {
  // 只有当data变化时才重新渲染
  return <ExpensiveComponent data={data} />
})

// 使用useCallback优化函数
const handleClick = useCallback(() => {
  // 避免每次渲染都创建新函数
  handlePayment()
}, [handlePayment])
```

---

## 📞 支持联系

### 技术支持
- **邮箱**: support@bio-s.io
- **电话**: +1-XXX-XXX-XXXX
- **在线客服**: 应用内帮助中心

### 社区支持
- **Telegram**: https://t.me/bio_s_support
- **Discord**: https://discord.gg/bio-s
- **Twitter**: @BioS_Wallet

### 文档资源
- **开发者文档**: https://docs.bio-s.io
- **API文档**: https://api.bio-s.io/docs
- **GitHub**: https://github.com/bio-s/mobile-app

---

**版本**: 1.0.0  
**最后更新**: 2026-02-21  
**兼容性**: Android 7.0+ | iOS 14.0+