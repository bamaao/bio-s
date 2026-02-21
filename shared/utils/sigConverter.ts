/**
 * CRITICAL UTILITY: Signature Converter
 *
 * Converts DER signatures (from Passkey/WebAuthn) to 64-byte RS format
 * required by Solana's Secp256r1 program.
 *
 * This is called on EVERY payment - errors cause total transaction failure.
 *
 * SECURITY: Comprehensive bounds checking to prevent buffer overflows
 */

// Maximum reasonable sizes for DER signature components
const MAX_DER_SIGNATURE_SIZE = 256; // Maximum DER signature size
const MAX_INTEGER_SIZE = 33; // DER integers can be 1-33 bytes (32 bytes + sign bit)
const MIN_INTEGER_SIZE = 1; // At least 1 byte

/**
 * Convert DER signature to 64-byte RS format
 *
 * DER format (ASN.1):
 * - 0x30 [total length] [type+length for R] [R bytes] [type+length for S] [S bytes]
 *
 * RS format:
 * - Concatenated R (32 bytes) + S (32 bytes) = 64 bytes
 *
 * SECURITY: Comprehensive bounds checking to prevent buffer overflows
 *
 * @param derSignature - Raw DER signature from Passkey/WebAuthn (variable length)
 * @returns Fixed 64-byte array with R and S concatenated
 * @throws Error if signature is invalid, malformed, or exceeds bounds
 */
export function convertDERtoRS(derSignature: Uint8Array): Uint8Array {
  // SECURITY: Validate input signature size
  if (!derSignature || derSignature.length === 0) {
    throw new Error('Invalid signature: empty input');
  }

  if (derSignature.length > MAX_DER_SIGNATURE_SIZE) {
    throw new Error(
      `Invalid signature: size ${derSignature.length} exceeds maximum ${MAX_DER_SIGNATURE_SIZE}`
    );
  }

  // DER signature must start with 0x30 (ASN.1 SEQUENCE tag)
  if (derSignature[0] !== 0x30) {
    throw new Error(`Invalid DER signature: expected 0x30 prefix, got 0x${derSignature[0].toString(16)}`);
  }

  // Minimum DER signature size: 0x30 + 1 byte length + at least R and S integers
  if (derSignature.length < 8) {
    throw new Error(`Invalid signature: size ${derSignature.length} too small (minimum 8 bytes)`);
  }

  try {
    let offset = 1; // Skip 0x30

    // SECURITY: Validate we have at least one more byte for length
    if (offset >= derSignature.length) {
      throw new Error('Invalid DER signature: unexpected end of signature at length byte');
    }

    // Get total sequence length
    const totalLength = derSignature[offset];
    offset += 1;

    // SECURITY: Validate total length matches actual buffer size
    // DER encoding can have variable-length length encoding, but for single-byte length:
    if (offset + totalLength > derSignature.length) {
      throw new Error(
        `Invalid DER signature: length field ${totalLength} exceeds buffer size ${derSignature.length - offset}`
      );
    }

    // Parse R value
    // SECURITY: Validate we have at least one byte for R tag
    if (offset >= derSignature.length) {
      throw new Error('Invalid DER signature: unexpected end before R INTEGER tag');
    }

    // Skip 0x02 (INTEGER tag)
    if (derSignature[offset] !== 0x02) {
      throw new Error(`Invalid DER: expected R INTEGER tag 0x02, got 0x${derSignature[offset].toString(16)}`);
    }
    offset += 1;

    // SECURITY: Validate we have at least one byte for R length
    if (offset >= derSignature.length) {
      throw new Error('Invalid DER signature: unexpected end before R length byte');
    }

    // Get R length
    const rLength = derSignature[offset];
    offset += 1;

    // SECURITY: Validate R length is within reasonable bounds
    if (rLength < MIN_INTEGER_SIZE || rLength > MAX_INTEGER_SIZE) {
      throw new Error(
        `Invalid DER: R length ${rLength} outside valid range [${MIN_INTEGER_SIZE}, ${MAX_INTEGER_SIZE}]`
      );
    }

    // SECURITY: Validate R value doesn't exceed buffer
    if (offset + rLength > derSignature.length) {
      throw new Error(
        `Invalid DER signature: R value extends beyond buffer (offset=${offset}, length=${rLength}, buffer=${derSignature.length})`
      );
    }

    // Extract R value (handle leading zero if present)
    let rStart = offset;
    let rEnd = offset + rLength;

    // If first byte is 0x00 and R is supposed to be positive, skip it (sign bit)
    if (derSignature[rStart] === 0x00 && rLength > 32) {
      rStart += 1;
    }

    const rValue = derSignature.slice(rStart, rEnd);

    // Pad or truncate R to 32 bytes
    const rPadded = new Uint8Array(32);
    if (rValue.length > 32) {
      // Truncate (take last 32 bytes)
      rPadded.set(rValue.slice(rValue.length - 32));
    } else {
      // Pad with zeros at the beginning
      const padOffset = 32 - rValue.length;
      rPadded.set(rValue, padOffset);
    }

    offset = rEnd;

    // Parse S value
    // SECURITY: Validate we have at least one byte for S tag
    if (offset >= derSignature.length) {
      throw new Error('Invalid DER signature: unexpected end before S INTEGER tag');
    }

    // Skip 0x02 (INTEGER tag)
    if (derSignature[offset] !== 0x02) {
      throw new Error(`Invalid DER: expected S INTEGER tag 0x02, got 0x${derSignature[offset].toString(16)}`);
    }
    offset += 1;

    // SECURITY: Validate we have at least one byte for S length
    if (offset >= derSignature.length) {
      throw new Error('Invalid DER signature: unexpected end before S length byte');
    }

    // Get S length
    const sLength = derSignature[offset];
    offset += 1;

    // SECURITY: Validate S length is within reasonable bounds
    if (sLength < MIN_INTEGER_SIZE || sLength > MAX_INTEGER_SIZE) {
      throw new Error(
        `Invalid DER: S length ${sLength} outside valid range [${MIN_INTEGER_SIZE}, ${MAX_INTEGER_SIZE}]`
      );
    }

    // SECURITY: Validate S value doesn't exceed buffer
    if (offset + sLength > derSignature.length) {
      throw new Error(
        `Invalid DER signature: S value extends beyond buffer (offset=${offset}, length=${sLength}, buffer=${derSignature.length})`
      );
    }

    // Extract S value (handle leading zero if present)
    let sStart = offset;
    let sEnd = offset + sLength;

    // If first byte is 0x00 and S is supposed to be positive, skip it (sign bit)
    if (derSignature[sStart] === 0x00 && sLength > 32) {
      sStart += 1;
    }

    const sValue = derSignature.slice(sStart, sEnd);

    // Pad or truncate S to 32 bytes
    const sPadded = new Uint8Array(32);
    if (sValue.length > 32) {
      // Truncate (take last 32 bytes)
      sPadded.set(sValue.slice(sValue.length - 32));
    } else {
      // Pad with zeros at the beginning
      const padOffset = 32 - sValue.length;
      sPadded.set(sValue, padOffset);
    }

    // SECURITY: Final validation - ensure we've consumed the entire expected buffer
    const finalOffset = sEnd;
    if (finalOffset < derSignature.length) {
      throw new Error(
        `Invalid DER signature: trailing bytes after S value (${derSignature.length - finalOffset} bytes remaining)`
      );
    }

    // Concatenate R and S to get 64-byte signature
    const rsSignature = new Uint8Array(64);
    rsSignature.set(rPadded, 0);      // R at bytes 0-31
    rsSignature.set(sPadded, 32);    // S at bytes 32-63

    return rsSignature;
  } catch (error) {
    // Log error for debugging while preserving security
    console.error('[sigConverter] Conversion failed:', {
      error: error instanceof Error ? error.message : String(error),
      signatureLength: derSignature?.length,
      signaturePrefix: derSignature?.[0]?.toString(16),
      stack: error instanceof Error ? error.stack : undefined,
    });

    throw new Error(
      `Failed to convert DER to RS: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Convert 64-byte RS signature back to DER format
 * Useful for testing and verification
 *
 * @param rsSignature - 64-byte RS signature
 * @returns DER-encoded signature
 */
export function convertRStoDER(rsSignature: Uint8Array): Uint8Array {
  if (rsSignature.length !== 64) {
    throw new Error(`Invalid RS signature: expected 64 bytes, got ${rsSignature.length}`);
  }

  const rValue = rsSignature.slice(0, 32);
  const sValue = rsSignature.slice(32, 64);

  // Remove leading zeros from R
  let rTrimmed = rValue;
  while (rTrimmed.length > 0 && rTrimmed[0] === 0) {
    rTrimmed = rTrimmed.slice(1);
  }

  // Add sign bit if high bit is set
  if (rTrimmed.length > 0 && rTrimmed[0] & 0x80) {
    const temp = new Uint8Array(rTrimmed.length + 1);
    temp.set(rTrimmed, 1);
    rTrimmed = temp;
  }

  // Remove leading zeros from S
  let sTrimmed = sValue;
  while (sTrimmed.length > 0 && sTrimmed[0] === 0) {
    sTrimmed = sTrimmed.slice(1);
  }

  // Add sign bit if high bit is set
  if (sTrimmed.length > 0 && sTrimmed[0] & 0x80) {
    const temp = new Uint8Array(sTrimmed.length + 1);
    temp.set(sTrimmed, 1);
    sTrimmed = temp;
  }

  // Build DER structure
  // Format: 0x30 [total] 0x02 [R_len] [R] 0x02 [S_len] [S]
  const derLength = 2 + rTrimmed.length + 2 + sTrimmed.length;
  const derSignature = new Uint8Array(2 + derLength);

  let offset = 0;
  derSignature[offset++] = 0x30; // SEQUENCE tag
  derSignature[offset++] = derLength; // Total length

  // R value
  derSignature[offset++] = 0x02; // INTEGER tag
  derSignature[offset++] = rTrimmed.length; // R length
  derSignature.set(rTrimmed, offset);
  offset += rTrimmed.length;

  // S value
  derSignature[offset++] = 0x02; // INTEGER tag
  derSignature[offset++] = sTrimmed.length; // S length
  derSignature.set(sTrimmed, offset);

  return derSignature;
}

/**
 * Validate that a signature is in proper 64-byte RS format
 *
 * @param rsSignature - Signature to validate
 * @returns true if valid, false otherwise
 */
export function validateRSSignature(rsSignature: Uint8Array): boolean {
  return rsSignature.length === 64;
}

/**
 * Extract R and S values from RS signature for debugging
 *
 * @param rsSignature - 64-byte RS signature
 * @returns Object with hex-encoded R and S values
 */
export function extractRSComponents(rsSignature: Uint8Array): { r: string; s: string } {
  if (rsSignature.length !== 64) {
    throw new Error('Invalid RS signature length');
  }

  return {
    r: bufferToHex(rsSignature.slice(0, 32)),
    s: bufferToHex(rsSignature.slice(32, 64)),
  };
}

/**
 * Convert buffer to hex string for debugging
 */
function bufferToHex(buffer: Uint8Array): string {
  return Array.from(buffer)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}
