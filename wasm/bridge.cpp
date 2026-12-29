// One serial GLC instance per module worker. The entry point only accepts JSON.
#include "analysis.hpp"
#include "classical.hpp"
#include <emscripten.h>
#include <emscripten/heap.h>
#include <limits>
#include <string>

static_assert(std::numeric_limits<glc::Real>::digits == 113);
static_assert(sizeof(std::size_t) == 4);

EM_JS(void, report_progress, (unsigned size, unsigned count), {
    if (Module['progress']) Module['progress'](size, count);
});

namespace {
using glc::Json;
Json execute(const Json &request) {
    const auto op = request.at("op").get<std::string>();
    if (op == "capabilities")
        return {{"glc", GLC_VERSION}, {"glcCommit", GLC_COMMIT}, {"arithmetic", "quad"},
                {"has_exact", glc::has_exact()}, {"has_quad", glc::has_quad()},
                {"has_spglib", false}, {"has_openmp", false}, {"has_xdiag", false},
                {"wasmBytes", emscripten_get_heap_size()}};
    if (op == "run")
        return glc::run_json(request.at("input"), -1, [](std::size_t size, std::size_t count) {
            report_progress(size, count);
        });
    if (op == "classical_info")
        return glc::classical_json(request.at("input"), -1, {}, true);
    return analyze(request);
}

// The worker copies the UTF-8 response before the next synchronous call.
std::string response;
bool failed;
} // namespace

extern "C" EMSCRIPTEN_KEEPALIVE const char *glc_dispatch(const char *input) {
    failed = false;
    try {
        response = execute(Json::parse(input)).dump();
    } catch (const std::exception &error) {
        failed = true;
        response = error.what();
    }
    return response.c_str();
}

extern "C" EMSCRIPTEN_KEEPALIVE int glc_failed() {
    return failed;
}
