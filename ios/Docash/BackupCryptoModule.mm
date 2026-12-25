#import "BackupCryptoModule.h"

#import <CommonCrypto/CommonKeyDerivation.h>
#import <limits.h>

@implementation BackupCryptoModule

RCT_EXPORT_MODULE(BackupCrypto)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_METHOD(deriveKey:(NSString *)passphrase
                  saltBase64:(NSString *)saltBase64
                  iterations:(NSInteger)iterations
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSData *salt = [[NSData alloc] initWithBase64EncodedString:saltBase64 options:0];
  NSData *password = [passphrase dataUsingEncoding:NSUTF8StringEncoding];
  if (salt.length != 16 || password.length == 0 || iterations <= 0 || iterations > UINT_MAX) {
    reject(@"invalid_input", @"Invalid PBKDF2 parameters", nil);
    return;
  }

  NSMutableData *key = [NSMutableData dataWithLength:32];
  const CCCryptorStatus status = CCKeyDerivationPBKDF(
      kCCPBKDF2,
      password.bytes,
      password.length,
      salt.bytes,
      salt.length,
      kCCPRFHmacAlgSHA256,
      (uint)iterations,
      key.mutableBytes,
      key.length);
  if (status != kCCSuccess) {
    reject(@"derive_key_failed", @"PBKDF2 key derivation failed", nil);
    return;
  }
  resolve([key base64EncodedStringWithOptions:0]);
}

@end
