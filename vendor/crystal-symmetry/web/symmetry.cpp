#include <crystal_symmetry/request.hpp>
#include <emscripten/emscripten.h>

// Retain the version 1 export. JS copies each response synchronously.
extern "C" EMSCRIPTEN_KEEPALIVE const char *swim_request(const char *text) {
  static std::string output;
  output = crystal_symmetry::request_json(text);
  return output.c_str();
}
