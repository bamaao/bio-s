# Android 快速设置指南

## 前置要求

### 必需软件

1. **JDK 11+**
   - 下载: https://adoptium.net/
   - 安装后设置环境变量 `JAVA_HOME`

2. **Android Studio**
   - 下载: https://developer.android.com/studio
   - 安装时选择 "Standard" 安装类型

3. **Android SDK**
   - 通过 Android Studio 安装
   - 需要的 SDK 版本: API 34 (Android 14)
   - 需要的 SDK 工具:
     - Android SDK Build-Tools
     - Android SDK Platform-Tools
     - Android Emulator

### 环境变量

设置以下环境变量：

**Windows**:
```cmd
setx JAVA_HOME "C:\Program Files\Eclipse Adoptium\jdk-11.0.xx-hotspot"
setx ANDROID_HOME "%LOCALAPPDATA%\Android\Sdk"
```

**macOS/Linux**:
```bash
export JAVA_HOME=/path/to/jdk
export ANDROID_HOME=$HOME/Library/Android/sdk  # macOS
export ANDROID_HOME=$HOME/Android/Sdk          # Linux
```

---

## 快速设置

### 1. 配置 local.properties

创建 `android/local.properties` 文件并设置 SDK 路径：

**Windows**:
```properties
sdk.dir=C\\:\\Users\\YourUsername\\AppData\\Local\\Android\\Sdk
```

**macOS**:
```properties
sdk.dir=/Users/YourUsername/Library/Android/sdk
```

**Linux**:
```properties
sdk.dir=/home/YourUsername/Android/Sdk
```

### 2. 验证配置

运行验证脚本：

**Windows**:
```cmd
verify-android.bat
```

**macOS/Linux**:
```bash
bash verify-android.sh
```

### 3. 构建应用

**选项 A: 使用命令行**
```bash
npm run android
```

**选项 B: 使用 Android Studio**
1. 打开 Android Studio
2. 选择 "Open an Existing Project"
3. 选择 `mobile-app/android` 目录
4. 等待 Gradle 同步完成
5. 点击 "Run" 按钮 (绿色三角形)

---

## 设备设置

### 物理设备

1. **启用开发者选项**
   - 进入 设置 > 关于手机
   - 连续点击 "版本号" 7 次

2. **允许 USB 调试**
   - 进入 设置 > 开发者选项
   - 启用 "USB 调试"

3. **连接设备**
   ```bash
   # 检查设备连接
   adb devices

   # 如果未授权，在设备上确认调试授权
   ```

### 模拟器

**通过 Android Studio**:
1. 打开 Android Studio
2. Tools > AVD Manager
3. "Create Virtual Device"
4. 选择设备 (推荐: Pixel 6)
5. 选择系统镜像 (API 34)
6. 完成创建

**通过命令行**:
```bash
# 列出可用模拟器
emulator -list-avds

# 启动模拟器
emulator -avd <avd_name>
```

---

## 常见问题

### 1. Gradle 同步失败

**问题**: `Could not resolve com.facebook.react:react-android`

**解决方案**:
```bash
cd android
./gradlew clean
cd ..
npm install
```

### 2. SDK 路径错误

**问题**: `SDK location not found`

**解决方案**:
检查 `android/local.properties` 中的路径是否正确

### 3. 设备未授权

**问题**: `adb devices` 显示 "unauthorized"

**解决方案**:
1. 断开 USB 连接
2. 在设备上撤销 USB 调试授权
3. 重新连接并授权

### 4. 构建失败 - Out of Memory

**问题**: `java.lang.OutOfMemoryError`

**解决方案**:
在 `android/gradle.properties` 中添加:
```properties
org.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=512m
```

### 5. MWA 协议不工作

**问题**: Deep Link 不响应

**解决方案**:
1. 检查 `AndroidManifest.xml` 中的 intent-filter
2. 确认 Activity 的 `android:exported="true"`
3. 测试 Deep Link:
   ```bash
   adb shell am start -a android.intent.action.VIEW \
     -d "solana-wallet://v1/authorize?test=true" \
     com.biosmobile
   ```

---

## 开发工作流

### 启动开发服务器

```bash
# Terminal 1: 启动 Metro
npm start

# Terminal 2: 运行应用
npm run android
```

### 重新加载应用

- **双击 R 键**: 重新加载
- **Ctrl+M (Cmd+M)**: 打开开发者菜单
- **摇晃设备**: 打开开发者菜单

### 调试

```bash
# 查看日志
adb logcat | grep ReactNative

# 查看特定日志
adb logcat | grep BioSMobile

# 查看错误
adb logcat *:E
```

### 性能分析

```bash
# 启用性能监控
adb shell am start -n com.biosmobile/.MainActivity \
  --es "perf_logging" "true"
```

---

## 构建发布版本

### 1. 生成发布密钥

```bash
keytool -genkey -v -keystore android/app/release.keystore \
  -storepass <strong_password> \
  -alias bioswallet \
  -keyalg RSA -keysize 2048 -validity 10000
```

### 2. 配置签名

在 `android/app/build.gradle` 中:

```gradle
signingConfigs {
    release {
        storeFile file('release.keystore')
        storePassword '<strong_password>'
        keyAlias 'bioswallet'
        keyPassword '<strong_password>'
    }
}

buildTypes {
    release {
        signingConfig signingConfigs.release
        minifyEnabled enableProguardInReleaseBuilds
        proguardFiles getDefaultProguardFile("proguard-android.txt"), "proguard-rules.pro"
    }
}
```

### 3. 构建 APK

```bash
cd android
./gradlew assembleRelease
```

APK 位置: `android/app/build/outputs/apk/release/app-release.apk`

### 4. 安装和测试

```bash
# 安装到设备
adb install android/app/build/outputs/apk/release/app-release.apk

# 测试 MWA 协议
adb shell am start -a android.intent.action.VIEW \
  -d "solana-wallet://v1/authorize?identity=..." \
  com.biosmobile
```

---

## 测试 MWA 功能

### 测试授权流程

```bash
adb shell am start -a android.intent.action.VIEW \
  -d "solana-wallet://v1/authorize?identity=GHx7Y89tX2B1d3qF4c5v6w7x8y9z0A1B2C3D4E5F6G7H8&cluster=devnet" \
  com.biosmobile
```

### 测试签名请求

```bash
adb shell am start -a android.intent.action.VIEW \
  -d "solana-wallet://v1/sign_transactions?payload=..." \
  com.biosmobile
```

---

## 性能优化

### 1. 启用 Hermes

已在 `android/app/build.gradle` 中配置:
```gradle
releaseImplementation("com.facebook.react:hermes-android")
```

### 2. 启用 ProGuard

在 Release 构建中已启用:
```gradle
minifyEnabled enableProguardInReleaseBuilds
```

### 3. 优化 APK 大小

在 `android/app/build.gradle` 中:
```gradle
buildTypes {
    release {
        shrinkResources true
        minifyEnabled true
    }
}
```

---

## 验证清单

### 构建前检查

- [ ] JDK 11+ 已安装
- [ ] Android SDK 已配置
- [ ] `local.properties` 已创建
- [ ] 设备或模拟器已连接
- [ ] Metro bundler 未运行 (或使用 `-- --reset-cache`)

### 构建后检查

- [ ] 应用成功安装到设备
- [ ] 应用可以启动
- [ ] MWA Deep Link 可以触发
- [ ] 生物识别可以工作
- [ ] 日志中无错误信息

---

## 更多资源

- [React Native Android 文档](https://reactnative.dev/docs/android-setup)
- [Solana Mobile Wallet Adapter 文档](https://solana-mobile.github.io/mobile-wallet-adapter/)
- [Android 开发者文档](https://developer.android.com/docs)
- [Gradle 文档](https://docs.gradle.org/)
