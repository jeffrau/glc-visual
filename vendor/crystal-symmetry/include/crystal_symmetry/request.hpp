#pragma once
#include <string>

namespace crystal_symmetry {
// Version 1 JSON request and response. Both strings are owned by the caller.
std::string request_json(const std::string &text);
}
