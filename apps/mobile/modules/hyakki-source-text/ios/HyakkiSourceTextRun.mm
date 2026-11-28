#import "HyakkiSourceTextRun.h"
#import <React/RCTFabricComponentsPlugins.h>
#import "HyakkiSourceTextRunComponentDescriptor.h"
#import <react/renderer/components/HyakkiSourceTextSpec/Props.h>
#import <react/renderer/components/HyakkiSourceTextSpec/RCTComponentViewHelpers.h>

using namespace facebook::react;

@interface HyakkiSourceTextRun () <RCTHyakkiSourceTextRunViewProtocol>

@end

@implementation HyakkiSourceTextRun {
  NSString *_text;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider {
  return concreteComponentDescriptorProvider<
      HyakkiSourceTextRunComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame {
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps =
        std::make_shared<const HyakkiSourceTextRunProps>();
    _props = defaultProps;
  }
  return self;
}

- (void)updateProps:(Props::Shared const &)props
           oldProps:(Props::Shared const &)oldProps {
  const auto &oldViewProps =
      *std::static_pointer_cast<HyakkiSourceTextRunProps const>(_props);
  const auto &newViewProps =
      *std::static_pointer_cast<HyakkiSourceTextRunProps const>(props);

  if (newViewProps.text != oldViewProps.text) {
    NSString *text = [NSString stringWithUTF8String:newViewProps.text.c_str()];
    _text = text;
  }

  [super updateProps:props oldProps:oldProps];
}

+ (BOOL)shouldBeRecycled {
  return NO;
}

Class<RCTComponentViewProtocol> HyakkiSourceTextRunCls(void) {
  return HyakkiSourceTextRun.class;
}

@end
