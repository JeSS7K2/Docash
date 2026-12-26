#import "ReportExportModule.h"

#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>

/**
 * Exportación offline (P8-02): CSV UTF-8 y archivos binarios (PDF, Excel)
 * en un directorio privado temporal, compartidos con UIActivityViewController.
 * Sin permisos amplios ni red. Limpia la carpeta antes de cada exportación
 * y en cleanup().
 */
static NSString * const kExportDirName = @"docash-exports";

@implementation ReportExportModule

RCT_EXPORT_MODULE(ReportExport)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (NSString *)exportDir
{
  NSString *dir = [NSTemporaryDirectory() stringByAppendingPathComponent:kExportDirName];
  [[NSFileManager defaultManager] createDirectoryAtPath:dir
                            withIntermediateDirectories:YES
                                             attributes:nil
                                                  error:nil];
  return dir;
}

- (void)clearExports
{
  NSFileManager *fm = [NSFileManager defaultManager];
  NSString *dir = self.exportDir;
  for (NSString *name in [fm contentsOfDirectoryAtPath:dir error:nil]) {
    [fm removeItemAtPath:[dir stringByAppendingPathComponent:name] error:nil];
  }
}

- (NSString *)sanitize:(NSString *)name
{
  NSMutableCharacterSet *allowed = [NSMutableCharacterSet alphanumericCharacterSet];
  [allowed addCharactersInString:@"._-"];
  NSMutableString *out = [NSMutableString string];
  for (NSUInteger i = 0; i < name.length && out.length < 80; i++) {
    [out appendFormat:@"%C",
        [allowed characterIsMember:[name characterAtIndex:i]]
            ? [name characterAtIndex:i]
            : (unichar)'_'];
  }
  return out;
}

- (void)shareFile:(NSString *)path
         mimeType:(NSString *)mime
          resolver:(RCTPromiseResolveBlock)resolve
           rejecter:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIViewController *root = nil;
    for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
      if ([scene isKindOfClass:[UIWindowScene class]]) {
        UIWindow *window = ((UIWindowScene *)scene).keyWindow;
        if (window.rootViewController != nil) {
          root = window.rootViewController;
          if (scene.activationState == UISceneActivationStateForegroundActive) {
            break;
          }
        }
      }
    }
    if (root == nil) {
      reject(@"share_unavailable", @"No window to present the share sheet", nil);
      return;
    }
    UIActivityViewController *vc =
        [[UIActivityViewController alloc] initWithActivityItems:@[ [NSURL fileURLWithPath:path] ]
                                              applicationActivities:nil];
    __block BOOL settled = NO;
    vc.completionWithItemsHandler =
        ^(NSString *activityType, BOOL completed, NSArray *items, NSError *error) {
          if (!settled) {
            settled = YES;
            resolve(path);
          }
        };
    [root presentViewController:vc animated:YES completion:nil];
  });
}

RCT_EXPORT_METHOD(cleanup:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    [self clearExports];
    resolve(nil);
  } @catch (NSException *exception) {
    reject(@"cleanup", exception.reason ?: @"cleanup failed", nil);
  }
}

RCT_EXPORT_METHOD(exportCsv:(NSString *)csv
                  filename:(NSString *)filename
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    [self clearExports];
    NSString *path = [[self exportDir] stringByAppendingPathComponent:[self sanitize:filename]];
    NSData *data = [csv dataUsingEncoding:NSUTF8StringEncoding];
    if (data == nil ||
        ![data writeToFile:path options:NSDataWritingAtomic error:nil]) {
      reject(@"export_csv", @"Could not write the CSV file", nil);
      return;
    }
    [self shareFile:path mimeType:@"text/csv" resolver:resolve rejecter:reject];
  } @catch (NSException *exception) {
    reject(@"export_csv", exception.reason ?: @"export failed", nil);
  }
}

RCT_EXPORT_METHOD(exportFile:(NSString *)base64
                  filename:(NSString *)filename
                  mime:(NSString *)mime
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    [self clearExports];
    NSString *path = [[self exportDir] stringByAppendingPathComponent:[self sanitize:filename]];
    NSData *data = [[NSData alloc] initWithBase64EncodedString:base64 options:0];
    if (data.length == 0 ||
        ![data writeToFile:path options:NSDataWritingAtomic error:nil]) {
      reject(@"export_file", @"Could not write the file", nil);
      return;
    }
    [self shareFile:path mimeType:mime resolver:resolve rejecter:reject];
  } @catch (NSException *exception) {
    reject(@"export_file", exception.reason ?: @"export failed", nil);
  }
}

@end
