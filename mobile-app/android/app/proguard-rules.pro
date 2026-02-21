# React Native

-keep,allowobfuscation,allowshrinking class com.facebook.hermes.**.** { *; }
-keep,allowobfuscation,allowshrinking class com.facebook.jni.** { *; }
-keep,allowobfuscation,allowshrinking class com.facebook.react.** { *; }

# Utils

-keepclassmembers class com.facebook.react.turbomodule.** {
  public native void **(..);
}

# Fast Refresh

-keepclassmembers,allowobfuscation class com.facebook.react.bridge.CatalystInstanceImpl {
  public void loadFromLegacy();
}

# Solana Mobile Wallet Adapter

-keep class com.solana.mobilewalletadapter.** { *; }
-dontwarn com.solana.mobilewalletadapter.**
