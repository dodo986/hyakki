#import <React/RCTUIManager.h>
#import <React/RCTViewManager.h>

@interface HyakkiSourceTextManager : RCTViewManager
@end

@implementation HyakkiSourceTextManager

RCT_EXPORT_MODULE(HyakkiSourceText)

- (UIView *)view {
  return [[UIView alloc] init];
}

@end

@interface HyakkiSourceTextRunManager : RCTViewManager
@end

@implementation HyakkiSourceTextRunManager

RCT_EXPORT_MODULE(HyakkiSourceTextRun)

- (UIView *)view {
  return nil;
}

@end
