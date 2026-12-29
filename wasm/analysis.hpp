#pragma once
#include "glc/json_api.hpp"
#include "glc/pade.hpp"
#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <utility>
#include <vector>

namespace visual_analysis {
using glc::Json;

inline int order(const Json &value) {
    if (!value.is_number_integer() || value < 0 || value > std::numeric_limits<int>::max())
        throw std::invalid_argument("order must be a nonnegative integer");
    return value.get<int>();
}

inline double number(const Json &value) {
    if (!value.is_number() || !std::isfinite(value.get<double>()))
        throw std::invalid_argument("expected a finite number");
    return value.get<double>();
}

inline Json roots(const std::vector<glc::PoleValue> &values) {
    auto pairs = Json::array();
    for (auto z : values)
        pairs.push_back({z.real(), z.imag()});
    return pairs;
}

// Preserve the public Python pade_table row format, including fitted coefficients
// when it was the evaluation at a pole that failed.
inline Json table(const glc::Series &series, bool dlog, const Json &request) {
    const int degree = order(request.at("degree"));
    if (degree < 1 || degree > 64)
        throw std::invalid_argument("max_degree must be in 1..64");
    const bool evaluate = request.contains("at") && !request.at("at").is_null();
    const double at = evaluate ? number(request.at("at")) : 0;
    const auto lost = dlog ? glc::dlog_origin(series, 2 * degree) + 1 : 0;
    auto rows = Json::array();
    std::vector<double> eligible;
    for (int n = 1; n <= degree; ++n) {
        for (int m = std::max(0, n - 2); m <= std::min(degree, n + 2); ++m) {
            if (lost + m + n > series.order())
                continue;
            Json row = {{"m", m}, {"n", n}};
            try {
                const auto fit = (dlog ? glc::dlog_pade : glc::pade)(series, m, n);
                const double condition = static_cast<double>(fit.reciprocal_condition);
                row.update({{"status", "fit"},
                            {"numerator", fit.numerator}, {"denominator", fit.denominator},
                            {"poles", roots(fit.poles)}, {"zeros", roots(fit.zeros)},
                            {"reciprocal_condition", condition},
                            {"near_pole_zero_cancellations", fit.near_cancellations},
                            {"dlog", fit.is_dlog}, {"origin_power", fit.origin_power}});
                if (evaluate) {
                    const double value = static_cast<double>(fit.evaluate(at));
                    const bool blocked = std::any_of(fit.poles.begin(), fit.poles.end(), [at](auto z) {
                        return std::abs(z.imag()) <= 1e-9 * std::abs(z) && z.real() * at > 0 &&
                               std::abs(z.real()) <= std::abs(at);
                    });
                    const bool good = !blocked && !fit.near_cancellations &&
                                      condition > 1e-12 && std::isfinite(value);
                    row.update({{"value", value}, {"pole_between_origin_and_evaluation", blocked},
                                {"eligible", good}});
                    if (good)
                        eligible.push_back(value);
                }
            } catch (const std::exception &error) {
                row["status"] = "rejected";
                row["reason"] = error.what();
            }
            rows.push_back(std::move(row));
        }
    }
    Json result = {{"dlog", dlog}, {"approximants", std::move(rows)}};
    if (evaluate) {
        result["evaluation_point"] = at;
        result["eligible_fits"] = eligible.size();
        result["comparison_note"] = "Eligible fit spread is not a statistical uncertainty.";
        if (!eligible.empty()) {
            const auto [low, high] = std::minmax_element(eligible.begin(), eligible.end());
            result["eligible_value_range"] = {*low, *high};
        }
    }
    return result;
}

inline Json sample(const glc::Pade &fit, const Json &grid) {
    if (!grid.is_array())
        throw std::invalid_argument("expected an array of sample points");
    std::vector<double> poles;
    for (auto z : fit.poles)
        if (std::abs(z.imag()) < 1e-9 * (1 + std::abs(z.real())))
            poles.push_back(z.real());
    if (fit.is_dlog && fit.origin_power)
        poles.push_back(0);
    auto values = Json::array();
    double previous = 0;
    for (const auto &point : grid) {
        const double x = number(point);
        // Break the curve even when the grid skips over the singularity.
        const bool crosses = !values.empty() && std::any_of(poles.begin(), poles.end(),
            [x, previous](double pole) {
                return std::min(x, previous) < pole && pole < std::max(x, previous);
            });
        Json value = nullptr;
        if (!crosses) {
            try {
                const double y = static_cast<double>(fit.evaluate(x));
                if (std::isfinite(y))
                    value = y;
            } catch (const std::runtime_error &) {
                // GLC rejects samples at or numerically indistinguishable from a pole.
            }
        }
        values.push_back(value);
        previous = x;
    }
    return values;
}
} // namespace visual_analysis

inline glc::Json analyze(const glc::Json &request) {
    using namespace visual_analysis;
    const auto &op = request.at("op");
    if (op == "spectrum") {
        const int top = request.contains("order") && !request.at("order").is_null()
                            ? order(request.at("order")) : -1;
        const double at = request.contains("at") ? number(request.at("at")) : 1;
        return glc::spectrum_json(request.at("result"), request.at("momenta"), at, top);
    }
    if (op != "table" && op != "approximant")
        throw std::invalid_argument("unknown analysis operation");
    const auto &coefficients = request.at("coefficients");
    if (!coefficients.is_array() || coefficients.empty())
        throw std::invalid_argument("a series needs at least one coefficient");
    glc::Series series(coefficients.size() - 1);
    std::transform(coefficients.begin(), coefficients.end(), series.c.begin(), number);
    const bool dlog = request.value("dlog", false);
    if (op == "table")
        return table(series, dlog, request);
    const int m = order(request.at("m")), n = order(request.at("n"));
    const auto fit = (dlog ? glc::dlog_pade : glc::pade)(series, m, n);
    return sample(fit, request.at("x"));
}
