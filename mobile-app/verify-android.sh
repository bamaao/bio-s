#!/bin/bash

# Android Configuration Verification Script
# This script verifies that all required Android configuration files exist

echo "======================================"
echo "Android Configuration Verification"
echo "======================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Counters
total=0
passed=0
failed=0

# Function to check file
check_file() {
    total=$((total + 1))
    if [ -f "$1" ]; then
        echo -e "${GREEN}✓${NC} $1"
        passed=$((passed + 1))
        return 0
    else
        echo -e "${RED}✗${NC} $1"
        failed=$((failed + 1))
        return 1
    fi
}

# Function to check directory
check_dir() {
    total=$((total + 1))
    if [ -d "$1" ]; then
        echo -e "${GREEN}✓${NC} $1"
        passed=$((passed + 1))
        return 0
    else
        echo -e "${RED}✗${NC} $1"
        failed=$((failed + 1))
        return 1
    fi
}

echo "Checking Android project structure..."
echo ""

# Gradle files
echo "Gradle Configuration:"
check_file "android/build.gradle"
check_file "android/settings.gradle"
check_file "android/gradle.properties"
check_file "android/app/build.gradle"
echo ""

# Android Manifest
echo "Android Manifest:"
check_file "android/app/src/main/AndroidManifest.xml"
echo ""

# Java source files
echo "Java Source Files:"
check_file "android/app/src/main/java/com/biosmobile/MainActivity.java"
check_file "android/app/src/main/java/com/biosmobile/MainApplication.java"
echo ""

# Resource files
echo "Resource Files:"
check_file "android/app/src/main/res/values/strings.xml"
check_file "android/app/src/main/res/values/styles.xml"
echo ""

# Gradle wrapper
echo "Gradle Wrapper:"
check_file "android/gradle/wrapper/gradle-wrapper.properties"
echo ""

# ProGuard rules
echo "ProGuard Rules:"
check_file "android/app/proguard-rules.pro"
echo ""

# Keystore
echo "Signing Keys:"
check_file "android/app/debug.keystore"
echo ""

# React Native entry
echo "React Native Entry:"
check_file "index.js"
check_file "app.json"
check_file "App.tsx"
echo ""

# Check for local.properties (optional)
echo "Optional Configuration:"
if [ -f "android/local.properties" ]; then
    echo -e "${GREEN}✓${NC} android/local.properties (configured)"
elif [ -f "android/local.properties.template" ]; then
    echo -e "${YELLOW}⚠${NC} android/local.properties.template (needs setup)"
else
    echo -e "${YELLOW}⚠${NC} android/local.properties (not created)"
fi
echo ""

# Summary
echo "======================================"
echo "Summary:"
echo "  Total: $total"
echo -e "  ${GREEN}Passed: $passed${NC}"
if [ $failed -gt 0 ]; then
    echo -e "  ${RED}Failed: $failed${NC}"
fi
echo "======================================"
echo ""

# Next steps
if [ $failed -eq 0 ]; then
    echo -e "${GREEN}All required files are present!${NC}"
    echo ""
    echo "Next steps:"
    echo "1. Configure android/local.properties with your SDK path"
    echo "2. Run: npm run android"
    echo "   or"
    echo "3. Open android/ in Android Studio"
else
    echo -e "${YELLOW}Some files are missing. Please review the failed items above.${NC}"
    exit 1
fi
