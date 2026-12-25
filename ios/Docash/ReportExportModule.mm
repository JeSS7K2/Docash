#import "ReportExportModule.h"

#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>

/**
 * Exportación offline (P8-02): CSV UTF-8 y PDF paginado (UIGraphicsPDFRenderer)
 * en un directorio privado temporal, compartidos con UIActivityViewController.
 * Sin permisos amplios ni red. Limpia la carpeta antes de cada exportación
 * y en cleanup().
 */
static NSString * const kExportDirName = @"docash-exports";
static const CGSize kPageSize = {595.0, 842.0};
static const CGFloat kMargin = 40.0;
static const CGFloat kLineHeight = 16.0;
static const NSInteger kMaxLineChars = 92;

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

RCT_EXPORT_METHOD(exportPdf:(NSArray<NSString *> *)lines
                  filename:(NSString *)filename
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    [self clearExports];
    UIGraphicsPDFRendererFormat *format = [[UIGraphicsPDFRendererFormat alloc] init];
    UIGraphicsPDFRenderer *renderer = [[UIGraphicsPDFRenderer alloc]
        initWithBounds:CGRectMake(0, 0, kPageSize.width, kPageSize.height)
                format:format];
    CGFloat usable = kPageSize.height - 2 * kMargin;
    NSInteger perPage = (NSInteger)(usable / kLineHeight) - 1;
    if (perPage < 1) {
      perPage = 1;
    }
    NSInteger total = lines.count;
    NSInteger totalPages = MAX(1, (total + perPage - 1) / perPage);
    UIFont *font = [UIFont monospacedSystemFontOfSize:11.0 weight:UIFontWeightRegular];
    UIColor *ink = [UIColor colorWithWhite:0.12 alpha:1.0];
    NSDictionary *attrs = @{ NSFontAttributeName : font, NSForegroundColorAttributeName : ink };
    NSDictionary *pageAttrs = @{ NSFontAttributeName : [UIFont systemFontOfSize:8.0],
                                 NSForegroundColorAttributeName : ink };
    NSData *data = [renderer PDFDataWithActions:^(CGContextRef context) {
      NSInteger index = 0;
      for (NSInteger p = 0; p < totalPages; p++) {
        [renderer beginPage];
        CGFloat y = kMargin + 12.0;
        for (NSInteger i = 0; i < perPage && index < total; i++, index++) {
          NSString *raw = lines[index];
          NSString *line = raw.length > kMaxLineChars
              ? [NSString stringWithFormat:@"%@…", [raw substringToIndex:kMaxLineChars - 1]]
              : raw;
          [line drawAtPoint:CGPointMake(kMargin, y) withAttributes:attrs];
          y += kLineHeight;
        }
        NSString *number = [NSString stringWithFormat:@"%ld / %ld", (long)(p + 1), (long)totalPages];
        [number drawAtPoint:CGPointMake(kMargin, kPageSize.height - kMargin / 2.0)
              withAttributes:pageAttrs];
      }
    }];
    NSString *path = [[self exportDir] stringByAppendingPathComponent:[self sanitize:filename]];
    if (data.length == 0 ||
        ![data writeToFile:path options:NSDataWritingAtomic error:nil]) {
      reject(@"export_pdf", @"Could not write the PDF file", nil);
      return;
    }
    [self shareFile:path mimeType:@"application/pdf" resolver:resolve rejecter:reject];
  } @catch (NSException *exception) {
    reject(@"export_pdf", exception.reason ?: @"export failed", nil);
  }
}

@end
