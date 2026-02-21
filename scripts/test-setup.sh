#!/bin/bash

# Bio-S Test Runner
#
# Runs all tests across the project

set -e

echo "=========================================="
echo "  Bio-S Test Runner"
echo "=========================================="
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test results
TESTS_PASSED=0
TESTS_FAILED=0

# Function to run tests and track results
run_tests() {
  local name=$1
  local command=$2

  echo -e "${YELLOW}Running: ${name}${NC}"
  echo "----------------------------------------"

  if eval $command; then
    echo -e "${GREEN}✓ ${name} PASSED${NC}"
    ((TESTS_PASSED++))
  else
    echo -e "${RED}✗ ${name} FAILED${NC}"
    ((TESTS_FAILED++))
  fi
  echo ""
}

# Anchor/Smart Contract Tests
echo "1. Smart Contract Tests"
echo "====================="
run_tests "Anchor Tests (biometric_pay)" "cd anchor-programs && anchor test --skip-local-validator -s biometric_pay"
run_tests "Anchor Tests (state_channels)" "cd anchor-programs && anchor test --skip-local-validator -s state_channels"

# Shared Utilities Tests
echo "2. Shared Utilities Tests"
echo "========================="
run_tests "Signature Converter Tests" "cd shared && npm test -- sigConverter.test.ts"
run_tests "Amount Utilities Tests" "cd shared && npm test -- amount.test.ts"
run_tests "Channel Logic Tests" "cd shared && npm test -- channel-logic.test.ts"

# Mobile App Tests
echo "3. Mobile App Tests"
echo "==================="
run_tests "Channel Manager Tests" "cd mobile-app && npm test -- ChannelManager.test.ts"
run_tests "Payment Validator Tests" "cd mobile-app && npm test -- PaymentValidator.test.ts"

# E2E Tests
echo "4. End-to-End Tests"
echo "==================="
run_tests "Payment Flow Tests" "cd . && npm test -- tests/e2e/payment-flow.test.ts"

# Coverage Report
echo "=========================================="
echo "  Test Summary"
echo "=========================================="
echo -e "${GREEN}Passed: ${TESTS_PASSED}${NC}"
if [ $TESTS_FAILED -gt 0 ]; then
  echo -e "${RED}Failed: ${TESTS_FAILED}${NC}"
  exit 1
else
  echo -e "${GREEN}Failed: 0${NC}"
  echo ""
  echo -e "${GREEN}All tests passed! ✓${NC}"
fi
echo ""

# Generate coverage report if coverage enabled
if [ "$1" == "--coverage" ]; then
  echo "Generating coverage reports..."
  cd mobile-app && npm test -- --coverage
  cd ../shared && npm test -- --coverage
  echo "Coverage reports generated in coverage/ directories"
fi
