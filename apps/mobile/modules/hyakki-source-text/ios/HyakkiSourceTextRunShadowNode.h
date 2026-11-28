#pragma once

#include <react/renderer/components/HyakkiSourceTextSpec/EventEmitters.h>
#include <react/renderer/components/HyakkiSourceTextSpec/Props.h>
#include <react/renderer/components/HyakkiSourceTextSpec/States.h>
#include <react/renderer/components/view/ConcreteViewShadowNode.h>

namespace facebook::react {
extern const char HyakkiSourceTextRunComponentName[];

using HyakkiSourceTextRunShadowNode =
    ConcreteViewShadowNode<HyakkiSourceTextRunComponentName, HyakkiSourceTextRunProps,
                           HyakkiSourceTextRunEventEmitter, HyakkiSourceTextRunState>;
} // namespace facebook::react
