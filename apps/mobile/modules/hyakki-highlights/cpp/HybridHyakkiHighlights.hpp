#pragma once

#include "HybridHyakkiHighlightsSpec.hpp"

namespace margelo::nitro::hyakkihighlights {

class HybridHyakkiHighlights : public HybridHyakkiHighlightsSpec {
public:
  HybridHyakkiHighlights() : HybridObject(TAG) {}

  std::optional<std::shared_ptr<ArrayBuffer>> tokenize(SourceText source,
                                                       double language) override;
};

} // namespace margelo::nitro::hyakkihighlights
