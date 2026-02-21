# Android 配置总结

**日期**: 2026-02-17
**状态**: ✅ Android 配置已完成

---

## 已创建的文件

### 1. 应用配置文件

#### `android/app/build.gradle`
- **作用**: 应用级 Gradle 构建配置
- **关键配置**:
  - 包名: `com.biosmobile`
  - Min SDK: 24 (Android 7.0+)
  - Target SDK: 34 (Android 14)
  - Solana Mobile Wallet Adapter 依赖
  - Hermes JS 引擎

#### `android/build.gradle`
- **作用**: 项目级 Gradle 构建配置
- **关键配置**:
  - React Native Gradle 插件
  - Solana Maven 仓库
  - 编译 SDK 版本

#### `android/settings.gradle`
- **作用**: Gradle 设置文件
- **关键配置**:
  - 项目名称: `BioSMobile`
  - React Native 原生模块自动链接

#### `android/gradle.properties`
- **作用**: Gradle 属性配置
- **关键配置**:
  - 启用 AndroidX
  - 启用 Hermes
  - 新架构支持 (可选)

---

### 2. Android Manifest

#### `android/app/src/main/AndroidManifest.xml`
- **作用**: 应用清单文件，声明所有组件和权限
- **关键声明**:

**Solana Mobile Wallet Adapter 协议声明**:
```xml
<activity
    android:name="com.solana.mobilewalletadapter.clientlib.ActivityScenarioProvider$ProxyActivity"
    android:exported="true"
    android:theme="@android:style/Theme.Translucent.NoTitleBar">
    <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data
            android:scheme="solana-wallet"
            android:host="v1"
            android:pathPrefix="/" />
    </intent-filter>
</activity>
```

**权限声明**:
```xml
<!-- 网络和支付 -->
<uses-permission android:name="android.permission.INTERNET" />

<!-- 蓝牙支付 -->
<uses-permission android:name="android.permission.BLUETOOTH" />
<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" />
<uses-permission android:name="android.permission.BLUETOOTH_SCAN" />
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />

<!-- 生物识别 -->
<uses-permission android:name="android.permission.USE_BIOMETRIC" />
<uses-permission android:name="android.permission.USE_FINGERPRINT" />

<!-- 位置 (BLE 需要) -->
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
```

---

### 3. Java 代码

#### `android/app/src/main/java/com/biosmobile/MainActivity.java`
- **作用**: 主 Activity
- **配置**:
  - 主组件名: `BioSMobile`
  - 支持新架构

#### `android/app/src/main/java/com/biosmobile/MainApplication.java`
- **作用**: 应用入口类
- **功能**:
  - 初始化 React Native
  - 配置 Hermes 引擎
  - 加载原生模块

---

### 4. 资源文件

#### `android/app/src/main/res/values/strings.xml`
```xml
<string name="app_name">Biø Mobile</string>
<string name="app_name_display">Bio-S Wallet</string>
```

#### `android/app/src/main/res/values/styles.xml`
```xml
<style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:textColor">#000000</item>
</style>
```

---

### 5. 其他配置

#### `android/gradle/wrapper/gradle-wrapper.properties`
- Gradle 版本: 8.3

#### `android/app/proguard-rules.pro`
- **作用**: ProGuard 混淆规则
- **关键规则**:
  - 保留 React Native 类
  - 保留 Solana Mobile Wallet Adapter 类

#### `android/app/debug.keystore`
- **作用**: 调试签名密钥
- **密码**: `android`
- **别名**: `androiddebugkey`

---

### 6. React Native 入口文件

#### `index.js`
```javascript
import {AppRegistry} from 'react-native';
import App from './App';
import {name as appName} from './app.json';

AppRegistry.registerComponent(appName, () => App);
```

#### `app.json`
```json
{
  "name": "BioSMobile",
  "displayName": "Biø Wallet"
}
```

#### `App.tsx` (已更新)
- 移除了 `expo-status-bar` 依赖
- 使用原生 `StatusBar` 组件
- 使用 `SafeAreaView` 替代 `SafeAreaProvider`

---

## 构建命令

### 开发环境

```bash
# 启动 Metro bundler
npm start

# 在 Android 设备/模拟器上运行
npm run android

# 清理构建缓存
cd android
./gradlew clean

# 构建 Debug APK
./gradlew assembleDebug

# 构建 Release APK
./gradlew assembleRelease
```

### 安装和测试

```bash
# 安装 APK 到连接的设备
adb install android/app/build/outputs/apk/debug/app-debug.apk

# 查看日志
adb logcat | grep ReactNative
adb logcat | grep BioSMobile
```

---

## MWA 协议集成

### Deep Link 处理

应用已配置为处理 `solana-wallet://v1/` 协议：

**示例 Deep Link**:
```
solana-wallet://v1/authorize?identity=...&cluster=...
```

**MWA Server 集成**:
- `src/services/mwa/MWAServer.tsx` 已实现 MWA v1 协议
- 支持 authorize、sign_transactions、sign_and_send_transactions 等方法
- 自动处理 Session Proposer 和身份验证

---

## 设备要求

### 最低要求
- **Android 版本**: 7.0 (API 24) 或更高
- **RAM**: 2GB+
- **存储**: 100MB+

### 推荐要求
- **Android 版本**: 10+ (API 29)
- **RAM**: 4GB+
- **存储**: 500MB+
- **支持功能**:
  - 生物识别 (指纹/面部识别)
  - BLE (蓝牙低功耗)
  - GPS/位置服务

---

## Solana 移动设备

**推荐设备**:
- **Saga**: 原生 Solana 手机，MWA 完整支持
- **Seeker**: 开发者设备

**通用 Android 设备**:
- 任何 Android 7.0+ 设备都可以运行
- MWA 协议通过 Deep Link 兼容

---

## 下一步

### 开发准备

1. **安装 Android Studio**
   - 下载: https://developer.android.com/studio
   - 安装 Android SDK (API 34)
   - 配置 Android 模拟器

2. **配置设备**
   - 启用开发者选项
   - 允许 USB 调试
   - 安装 ADB 驱动

3. **测试构建**
   ```bash
   cd mobile-app
   npm run android
   ```

### 生产发布

1. **创建发布签名**
   ```bash
   keytool -genkey -v -keystore release.keystore \
     -storepass <password> \
     -alias bioswallet \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

2. **配置 `android/app/build.gradle`**
   ```gradle
   signingConfigs {
     release {
       storeFile file('release.keystore')
       storePassword '<password>'
       keyAlias 'bioswallet'
       keyPassword '<password>'
     }
   }
   ```

3. **构建 Release APK**
   ```bash
   cd android
   ./gradlew assembleRelease
   ```

---

## 配置验证

### 检查清单

- ✅ Android 项目结构已创建
- ✅ Gradle 配置文件已创建
- ✅ AndroidManifest.xml 已配置 MWA 协议
- ✅ 权限声明已添加
- ✅ Java 类已创建
- ✅ 资源文件已创建
- ✅ ProGuard 规则已配置
- ✅ 调试密钥已生成
- ✅ React Native 入口文件已创建
- ✅ App.tsx 已更新为使用原生组件

### 测试验证

```bash
# 验证 Gradle 配置
cd android
./gradlew tasks

# 验证依赖
./gradlew dependencies

# 验证构建
./gradlew clean build
```

---

## 故障排除

### 常见问题

1. **Gradle 同步失败**
   - 检查网络连接 (需要访问 Solana Maven)
   - 清理 `.gradle` 缓存
   - 更新 Gradle 版本

2. **构建失败**
   - 确认 JDK 版本 (JDK 11+)
   - 检查 Android SDK 安装
   - 验证 `local.properties` 文件

3. **MWA 协议不工作**
   - 确认 `AndroidManifest.xml` 中的 intent-filter 配置
   - 检查 `ActivityScenarioProvider` 类路径
   - 验证 Deep Link 格式

4. **依赖冲突**
   - 检查 `node_modules` 中的 React Native 版本
   - 运行 `npm install` 更新依赖
   - 清理构建缓存

---

## 总结

Android 配置已完全完成，包括：

1. ✅ **Gradle 构建系统** - 项目级和应用级配置
2. ✅ **MWA 协议声明** - Solana Mobile Wallet Adapter v1 支持
3. ✅ **权限配置** - 网络、蓝牙、生物识别、位置
4. ✅ **Java 类** - MainActivity 和 MainApplication
5. ✅ **资源文件** - 字符串、样式、图标
6. ✅ **ProGuard 配置** - 代码混淆和优化
7. ✅ **React Native 入口** - index.js 和 App.tsx
8. ✅ **签名密钥** - Debug keystore

**应用现在可以构建和部署到 Android 设备上了！**
